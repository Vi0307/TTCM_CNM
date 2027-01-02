<?php

// Kiểm tra API quản lý người dùng trên SQLite trong bộ nhớ.

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class AdminUserApiTest extends TestCase
{
    private const URL = '/api/admin/users';

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'database.default' => 'sqlite',
            'database.connections.sqlite.url' => null,
            'database.connections.sqlite.database' => ':memory:',
        ]);
        DB::purge('sqlite');
        $this->assertSame('sqlite', DB::connection()->getDriverName());
        $this->assertSame(':memory:', DB::connection()->getDatabaseName());
        (require database_path('migrations/2026_01_01_000001_create_users_and_auth_tables.php'))->up();
        (require database_path('migrations/2026_01_01_000003_create_commerce_and_content_tables.php'))->up();
        (require database_path('migrations/2026_01_01_000005_create_personal_access_tokens_table.php'))->up();
    }

    private function account(string $name, array $attributes = []): User
    {
        return User::forceCreate($attributes + [
            'name' => "TEST-$name",
            'email' => "TEST-$name@example.invalid",
            'role' => 'user',
        ]);
    }

    private function loginAdmin(): User
    {
        $admin = $this->account('admin', ['role' => 'admin']);
        $this->actingAs($admin, 'sanctum');

        return $admin;
    }

    public function test_only_an_active_admin_can_view_users(): void
    {
        $this->getJson(self::URL)->assertUnauthorized();
        $this->actingAs($this->account('customer'), 'sanctum')->getJson(self::URL)->assertForbidden();
        $locked = $this->account('locked', ['role' => 'admin', 'is_locked' => true]);
        $this->actingAs($locked, 'sanctum')->getJson(self::URL)->assertForbidden();
        $this->loginAdmin();
        $this->getJson(self::URL)->assertOk()->assertJsonPath('meta.total', 3);
    }

    public function test_list_exposes_only_display_fields_and_combines_login_methods(): void
    {
        $this->loginAdmin();
        $customer = $this->account('customer', [
            'phone' => '0900000000', 'is_locked' => true, 'email_verified_at' => now(),
            'password' => bcrypt(bin2hex(random_bytes(12))),
        ]);
        foreach (['google', 'facebook'] as $provider) {
            $customer->socialAccounts()->create(['provider' => $provider, 'provider_id' => 'TEST-link']);
        }
        $customer->socialAccounts()->create(['provider' => 'google', 'provider_id' => 'TEST-second']);

        $response = $this->getJson(self::URL.'?search=customer')->assertOk()->assertJsonCount(1, 'data');
        $this->assertSame([
            'id' => $customer->id, 'name' => $customer->name, 'email' => $customer->email,
            'phone' => '0900000000', 'role' => 'user', 'is_locked' => true,
            'email_verified' => true, 'login_methods' => ['email', 'facebook', 'google'], 'is_guest' => false,
            'created_at' => $customer->created_at->toDateTimeString(), 'orders_count' => 0,
        ], $response->json('data.0'));
    }

    public function test_ngay_dang_ky_va_so_don_cua_tung_nguoi_khong_truy_van_tung_dong(): void
    {
        $this->loginAdmin();
        $buyer = $this->account('buyer', ['created_at' => '2027-01-01 17:00:00']);
        $this->account('no-orders');
        foreach (['pending', 'cancelled'] as $status) {
            DB::table('orders')->insert([
                'user_id' => $buyer->id, 'receiver_name' => 'TEST-buyer',
                'phone' => '0900000000', 'address' => 'TEST-address',
                'payment_method' => 'cod', 'status' => $status, 'total' => 100000,
            ]);
        }

        DB::enableQueryLog();
        $this->getJson(self::URL.'?per_page=1')->assertOk()->assertJsonPath('data.0.orders_count', 0);
        $oneRow = count(DB::getQueryLog());
        DB::flushQueryLog();
        $this->getJson(self::URL)->assertOk()
            ->assertJsonPath('data.1.created_at', '2027-01-01 17:00:00')
            ->assertJsonPath('data.1.orders_count', 2)
            ->assertJsonPath('data.2.orders_count', 0);
        $this->assertCount($oneRow, DB::getQueryLog());
        DB::disableQueryLog();
    }

    public function test_social_only_account_and_email_only_account_are_distinct(): void
    {
        $this->loginAdmin();
        $this->account('email', ['password' => bcrypt(bin2hex(random_bytes(12)))]);
        $this->account('social')->socialAccounts()->create(['provider' => 'google', 'provider_id' => 'TEST-id']);
        $this->getJson(self::URL)->assertOk()
            ->assertJsonPath('data.0.login_methods', ['google'])
            ->assertJsonPath('data.0.email_verified', false)
            ->assertJsonPath('data.0.is_locked', false)
            ->assertJsonPath('data.1.login_methods', ['email']);
    }

    public function test_search_matches_name_or_email_and_treats_special_characters_literally(): void
    {
        $this->loginAdmin();
        $customer = $this->account('buyer', ['name' => 'TEST-Nguyễn An 100%_!']);
        $this->account('other', ['name' => 'TEST-100xyz!']);
        foreach (['  NGUYỄN an  ', 'BUYER@EXAMPLE', '%', '_', '!', '100%_!', '0'] as $term) {
            $response = $this->getJson(self::URL.'?search='.rawurlencode($term))->assertOk();
            $this->assertSame($term === '!' || $term === '0' ? 2 : 1, $response->json('meta.total'));
            $this->assertContains($customer->id, array_column($response->json('data'), 'id'));
        }
        $this->getJson(self::URL.'?search=missing')->assertOk()->assertJsonCount(0, 'data')
            ->assertJsonPath('meta.total', 0);
    }

    public function test_filtered_pages_are_stable_and_blank_search_returns_all_roles(): void
    {
        $admin = $this->loginAdmin();
        $first = $this->account('buyer1');
        $second = $this->account('buyer2');
        $third = $this->account('buyer3');
        $this->getJson(self::URL.'?search=%20%20')->assertOk()
            ->assertJsonPath('meta.per_page', 10)->assertJsonPath('meta.total', 4)
            ->assertJsonPath('data.3.id', $admin->id)->assertJsonPath('data.3.role', 'admin');
        $url = self::URL.'?search=buyer&per_page=2&page=';
        $this->getJson($url.'1')->assertOk()->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.id', $third->id)->assertJsonPath('data.1.id', $second->id);
        $this->getJson($url.'2')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $first->id)
            ->assertJsonPath('meta', [
                'current_page' => 2, 'last_page' => 2, 'per_page' => 2, 'total' => 3, 'from' => 3, 'to' => 3,
            ]);
        $this->getJson($url.'3')->assertOk()->assertJsonCount(0, 'data')->assertJsonPath('meta.from', null);
    }

    public static function invalidFilters(): array
    {
        return [
            ['search', ['x'], 'Từ khóa tìm kiếm phải là chuỗi ký tự.'],
            ['search', str_repeat('á', 256), 'Từ khóa tìm kiếm không được vượt quá 255 ký tự.'],
            ['page', 0, 'Số trang phải là số nguyên từ 1 đến 1.000.000.'],
            ['page', 1000001, 'Số trang phải là số nguyên từ 1 đến 1.000.000.'],
            ['per_page', -1, 'Số người dùng mỗi trang phải là số nguyên từ 1 đến 50.'],
            ['per_page', 51, 'Số người dùng mỗi trang phải là số nguyên từ 1 đến 50.'],
            ['per_page', '1.5', 'Số người dùng mỗi trang phải là số nguyên từ 1 đến 50.'],
        ];
    }

    #[DataProvider('invalidFilters')]
    public function test_bad_filters_return_vietnamese_errors(string $field, mixed $value, string $message): void
    {
        $this->loginAdmin();
        $this->getJson(self::URL.'?'.http_build_query([$field => $value]))
            ->assertUnprocessable()->assertJsonPath("errors.$field.0", $message);
    }

    public function test_lock_revokes_only_the_customers_sessions_and_unlock_requires_a_new_login(): void
    {
        $admin = $this->loginAdmin();
        $admin->createToken('TEST-admin');
        $other = $this->account('other');
        $other->createToken('TEST-other');
        $password = bin2hex(random_bytes(12));
        $customer = $this->account('buyer', ['password' => bcrypt($password)]);
        $oldToken = $customer->createToken('TEST-phone')->plainTextToken;
        $customer->createToken('TEST-desktop');
        $url = self::URL."/{$customer->id}/lock";
        $credentials = ['email' => $customer->email, 'password' => $password];

        // Gửi lặp cùng yêu cầu không được đảo ngược trạng thái.
        foreach ([true, true, false, false] as $locked) {
            $this->patchJson($url, ['is_locked' => $locked, 'role' => 'admin'])
                ->assertOk()->assertJsonPath('data.id', $customer->id)
                ->assertJsonPath('data.is_locked', $locked);
            $this->assertSame($locked, $customer->refresh()->is_locked);
            $this->assertSame('user', $customer->role);
            $this->assertSame(0, $customer->tokens()->count());
            if ($locked) {
                $this->postJson('/api/auth/login', $credentials)->assertForbidden();
            }
        }
        $this->assertSame(1, $admin->tokens()->count());
        $this->assertSame(1, $other->tokens()->count());

        // Bỏ phiên Admin đã giả lập để thử lại bằng token thật của khách.
        $this->app['auth']->forgetGuards();
        $this->withToken($oldToken)->getJson('/api/auth/me')->assertUnauthorized();
        $this->postJson('/api/auth/login', $credentials)->assertOk()->assertJsonPath('user.id', $customer->id);
    }

    public function test_only_active_admin_can_change_lock_status(): void
    {
        $customer = $this->account('buyer');
        $customer->createToken('TEST-session');
        $url = self::URL."/{$customer->id}/lock";
        $this->patchJson($url, ['is_locked' => true])->assertUnauthorized();
        $this->actingAs($this->account('other'), 'sanctum')->patchJson($url, ['is_locked' => true])->assertForbidden();
        $locked = $this->account('locked', ['role' => 'admin', 'is_locked' => true]);
        $this->actingAs($locked, 'sanctum')->patchJson($url, ['is_locked' => true])->assertForbidden();
        $this->assertFalse($customer->refresh()->is_locked);
        $this->assertSame(1, $customer->tokens()->count());
    }

    public function test_admin_cannot_lock_self_or_change_another_admin(): void
    {
        $admin = $this->loginAdmin();
        $admin->createToken('TEST-session');
        $other = $this->account('other', ['role' => 'admin']);
        $this->patchJson(self::URL."/{$admin->id}/lock", ['is_locked' => true])
            ->assertForbidden()->assertJsonPath('message', 'Bạn không thể tự khóa tài khoản của mình.');
        $this->patchJson(self::URL."/{$other->id}/lock", ['is_locked' => true])->assertForbidden();
        $this->assertFalse($admin->refresh()->is_locked);
        $this->assertFalse($other->refresh()->is_locked);
        $this->assertSame(1, $admin->tokens()->count());
    }

    public function test_shared_guest_is_identified_and_cannot_be_locked_directly(): void
    {
        $this->loginAdmin();
        $guest = $this->account('guest', ['email' => 'guest@velotech.local']);
        $this->patchJson(self::URL."/{$guest->id}/lock", ['is_locked' => true])
            ->assertForbidden()->assertJsonPath('message', 'Không thể thay đổi tài khoản khách vãng lai dùng chung.');
        $this->assertFalse($guest->refresh()->is_locked);
        $this->getJson(self::URL.'?search=guest')->assertOk()->assertJsonPath('data.0.is_guest', true);
    }

    public function test_invalid_lock_requests_do_not_change_accounts_or_sessions(): void
    {
        $this->loginAdmin();
        $user = $this->account('buyer');
        $user->createToken('TEST-session');
        $url = self::URL."/{$user->id}/lock";
        foreach ([[], ['is_locked' => null], ['is_locked' => 'false'], ['is_locked' => 2], ['is_locked' => [true]]] as $body) {
            $this->patchJson($url, $body)->assertUnprocessable()->assertJsonValidationErrors('is_locked');
        }
        foreach (['0', '99999', '99999999999999999999'] as $id) {
            $this->patchJson(self::URL."/$id/lock", ['is_locked' => true])
                ->assertNotFound()->assertJsonPath('message', 'Không tìm thấy người dùng.');
        }
        $this->assertFalse($user->refresh()->is_locked);
        $this->assertSame(1, $user->tokens()->count());
    }

    public function test_lock_and_token_revocation_roll_back_together_on_failure(): void
    {
        $this->loginAdmin();
        $user = $this->account('buyer');
        $user->createToken('TEST-session');
        DB::listen(function ($query) {
            if (str_starts_with($query->sql, 'delete from "personal_access_tokens"')) {
                throw new \RuntimeException('TEST-Lỗi thu hồi phiên');
            }
        });

        $this->patchJson(self::URL."/{$user->id}/lock", ['is_locked' => true])->assertServerError();
        $this->assertFalse($user->refresh()->is_locked);
        $this->assertSame(1, $user->tokens()->count());
    }
}
