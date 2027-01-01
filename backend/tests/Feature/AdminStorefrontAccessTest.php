<?php

// Kiểm tra quyền mua hàng và cách xử lý phiên đăng nhập trên SQLite trong bộ nhớ.

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class AdminStorefrontAccessTest extends TestCase
{
    private const CHECKOUT = [
        'receiver_name' => 'TEST-Khách', 'phone' => '0900000000',
        'address' => 'TEST-Đà Nẵng', 'payment_method' => 'cod',
    ];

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
        foreach ([
            '000001_create_users_and_auth_tables',
            '000002_create_catalog_tables',
            '000003_create_commerce_and_content_tables',
            '000005_create_personal_access_tokens_table',
        ] as $file) {
            (require database_path("migrations/2026_01_01_$file.php"))->up();
        }
    }

    private function loginAs(string $role): User
    {
        $user = User::forceCreate([
            'name' => "TEST-$role", 'email' => "TEST-$role@example.invalid",
            'password' => bcrypt(bin2hex(random_bytes(12))), 'role' => $role,
        ]);
        $this->withToken($user->createToken('TEST-storefront')->plainTextToken);

        return $user;
    }

    public static function customerRoutes(): array
    {
        return [
            ['GET', '/api/cart'],
            ['POST', '/api/cart/items'],
            ['PATCH', '/api/cart/items/1'],
            ['DELETE', '/api/cart/items/1'],
            ['DELETE', '/api/cart'],
            ['POST', '/api/cart/seed-demo'],
            ['GET', '/api/orders'],
            ['POST', '/api/orders'],
            ['POST', '/api/orders/1/cancel'],
            ['POST', '/api/orders/1/return'],
            ['POST', '/api/orders/1/items/1/review'],
            ['PUT', '/api/profile'],
            ['PUT', '/api/profile/password'],
        ];
    }

    #[DataProvider('customerRoutes')]
    public function test_admin_token_is_rejected_before_customer_actions(string $method, string $url): void
    {
        $this->loginAs('admin');
        $this->json($method, $url)->assertForbidden()
            ->assertJsonPath('message', 'Tài khoản quản trị chỉ được xem trang bán hàng.');
        $this->assertDatabaseCount('carts', 0);
        $this->assertDatabaseCount('orders', 0);
    }

    public function test_admin_can_browse_products_and_manage_orders(): void
    {
        $this->loginAs('admin');
        $this->getJson('/api/products')->assertOk();
        $this->getJson('/api/admin/orders')->assertOk();
    }

    public function test_guest_can_still_view_cart_but_cannot_edit_profile(): void
    {
        $this->getJson('/api/cart')->assertOk();
        $this->putJson('/api/profile')->assertUnauthorized();
    }

    private function guest(): User
    {
        return User::forceCreate([
            'name' => 'TEST-Khách vãng lai', 'email' => 'guest@velotech.local', 'role' => 'user',
        ]);
    }

    private function createVariant(): int
    {
        $category = DB::table('categories')->insertGetId(['name' => 'TEST-Xe', 'slug' => 'test-xe']);
        $brand = DB::table('brands')->insertGetId(['name' => 'TEST-Hãng', 'slug' => 'test-hang']);
        $product = DB::table('products')->insertGetId([
            'category_id' => $category, 'brand_id' => $brand, 'name' => 'TEST-Xe',
            'slug' => 'test-xe', 'price' => 100000,
        ]);
        return DB::table('product_variants')->insertGetId([
            'product_id' => $product, 'size' => '16', 'color' => 'Đỏ', 'stock' => 2,
            'min_height' => 150, 'max_height' => 165,
        ]);
    }

    public function test_customer_can_still_add_to_cart_and_order(): void
    {
        $this->assertCanOrder($this->loginAs('user'));
    }

    public function test_guest_without_token_can_still_add_to_cart_and_order(): void
    {
        $this->assertCanOrder($this->guest());
    }

    private function assertCanOrder(User $customer): void
    {
        DB::table('carts')->insert(['user_id' => $customer->id]);
        $variant = $this->createVariant();
        $this->postJson('/api/cart/items', ['product_variant_id' => $variant, 'quantity' => 1])
            ->assertCreated();
        $this->postJson('/api/orders', self::CHECKOUT)->assertCreated();
        $this->assertDatabaseHas('orders', ['user_id' => $customer->id]);
        $this->assertDatabaseHas('product_variants', ['id' => $variant, 'stock' => 1]);
    }

    public static function shoppingRequests(): array
    {
        return [
            ['GET', '/api/cart'],
            ['DELETE', '/api/cart'],
            ['GET', '/api/orders'],
            ['POST', '/api/orders'],
        ];
    }

    #[DataProvider('shoppingRequests')]
    public function test_revoked_token_never_uses_the_guest_cart_or_creates_an_order(string $method, string $url): void
    {
        // Giỏ khách có sẵn hàng để phát hiện cả trường hợp đặt đơn nhầm cho khách.
        $cart = DB::table('carts')->insertGetId(['user_id' => $this->guest()->id]);
        $variant = $this->createVariant();
        DB::table('cart_items')->insert(['cart_id' => $cart, 'product_variant_id' => $variant, 'quantity' => 1]);

        $buyer = $this->loginAs('user');
        $token = $buyer->createToken('TEST-phone')->plainTextToken;
        $this->withToken($token)->getJson('/api/auth/me')->assertOk()->assertJsonPath('user.id', $buyer->id);

        // Mỗi lần đổi tài khoản cần bỏ người dùng mà Sanctum đã nhớ từ request trước.
        $this->app['auth']->forgetGuards();
        $this->loginAs('admin');
        $this->patchJson("/api/admin/users/{$buyer->id}/lock", ['is_locked' => true])->assertOk();
        $this->assertSame(0, $buyer->tokens()->count());
        $this->app['auth']->forgetGuards();

        $this->withToken($token)->json($method, $url, $method === 'POST' ? self::CHECKOUT : [])
            ->assertUnauthorized()->assertJsonStructure(['message']);
        $this->assertDatabaseCount('orders', 0);
        $this->assertDatabaseCount('payments', 0);
        $this->assertDatabaseHas('cart_items', ['cart_id' => $cart, 'product_variant_id' => $variant, 'quantity' => 1]);
        $this->assertDatabaseHas('product_variants', ['id' => $variant, 'stock' => 2]);
    }

    public function test_expired_or_invalid_bearer_does_not_start_a_guest_session(): void
    {
        $user = $this->loginAs('user');
        $expired = $user->createToken('TEST-expired', ['*'], now()->subMinute())->plainTextToken;
        foreach ([$expired, 'TEST-invalid', '0'] as $token) {
            $this->withToken($token)->getJson('/api/cart')->assertUnauthorized();
        }
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('carts', 0);
    }

    #[DataProvider('shoppingRequests')]
    public function test_locked_user_with_a_remaining_token_gets_account_locked(string $method, string $url): void
    {
        $user = $this->loginAs('user');
        $user->forceFill(['is_locked' => true])->save();
        $this->json($method, $url, $method === 'POST' ? self::CHECKOUT : [])
            ->assertForbidden()->assertJsonPath('code', 'account_locked');
        $this->assertDatabaseCount('carts', 0);
        $this->assertDatabaseCount('orders', 0);
    }
}
