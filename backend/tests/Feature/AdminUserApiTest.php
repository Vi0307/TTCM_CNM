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
            'email_verified' => true, 'login_methods' => ['email', 'facebook', 'google'],
        ], $response->json('data.0'));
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
}
