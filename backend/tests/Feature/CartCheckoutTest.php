<?php

// Thử giỏ hàng và đặt hàng trên SQLite trong bộ nhớ. Không kết nối Stripe thật.
namespace Tests\Feature;

use App\Http\Controllers\Api\User\StripePaymentController;
use App\Models\User;
use Illuminate\Database\Events\TransactionBeginning;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class CartCheckoutTest extends TestCase
{
    private int $cart;
    private int $valid;
    private int $variant;
    private int $product;
    private array $checkout = [
        'receiver_name' => 'TEST-Khách', 'phone' => '0900000000',
        'address' => 'TEST-Đà Nẵng', 'payment_method' => 'cod',
    ];

    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:']);
        DB::purge('pgsql');
        DB::purge('sqlite');
        $this->assertSame('sqlite', DB::getDefaultConnection());
        $this->assertSame(':memory:', DB::connection()->getDatabaseName());
        foreach (['000001_create_users_and_auth_tables', '000002_create_catalog_tables',
            '000003_create_commerce_and_content_tables'] as $file) {
            $this->artisan('migrate', ['--path' => "database/migrations/2026_01_01_$file.php"])->assertSuccessful();
        }
        $customer = User::forceCreate([
            'name' => 'TEST-Khách', 'email' => 'TEST-cart@example.invalid',
            'password' => bcrypt(bin2hex(random_bytes(12))), 'role' => 'user',
        ]);
        $this->actingAs($customer, 'sanctum');
        $this->cart = DB::table('carts')->insertGetId(['user_id' => $customer->id]);
        $category = DB::table('categories')->insertGetId(['name' => 'TEST-Xe', 'slug' => 'test-xe']);
        $brand = DB::table('brands')->insertGetId(['name' => 'TEST-Hãng', 'slug' => 'test-hang']);
        foreach (['A', 'B'] as $name) {
            $id = DB::table('products')->insertGetId([
                'category_id' => $category, 'brand_id' => $brand, 'name' => "TEST-Xe $name",
                'slug' => "test-xe-$name", 'price' => 100000, 'sale_price' => 80000,
            ]);
            $variant = DB::table('product_variants')->insertGetId([
                'product_id' => $id, 'stock' => 3, 'size' => '16', 'color' => 'Đen',
                'min_height' => 150, 'max_height' => 165,
            ]);
            if ($name === 'A') {
                $this->valid = $variant;
            } else {
                $this->product = $id;
                $this->variant = $variant;
            }
        }
    }

    private function putInCart(int $variant, int $quantity = 1): int
    {
        return DB::table('cart_items')->insertGetId([
            'cart_id' => $this->cart, 'product_variant_id' => $variant, 'quantity' => $quantity,
        ]);
    }

    public static function unavailable(): array
    {
        return [
            'ẩn sản phẩm' => ['hidden'], 'xóa mềm' => ['deleted'],
            'ẩn phân loại' => ['variant'], 'hết hàng' => ['sold-out'],
        ];
    }

    private function makeUnavailable(string $reason): void
    {
        if ($reason === 'hidden' || $reason === 'deleted') {
            DB::table('products')->where('id', $this->product)
                ->update($reason === 'hidden' ? ['is_active' => false] : ['deleted_at' => now()]);
        } else {
            DB::table('product_variants')->where('id', $this->variant)
                ->update($reason === 'variant' ? ['is_active' => false] : ['stock' => 0]);
        }
    }

    #[DataProvider('unavailable')]
    public function test_unavailable_item_cannot_be_added_by_product_or_variant(string $reason): void
    {
        $this->makeUnavailable($reason);
        foreach ([['product_id' => $this->product], ['product_variant_id' => $this->variant]] as $body) {
            $this->postJson('/api/cart/items', $body)->assertUnprocessable();
        }
        $this->assertDatabaseCount('cart_items', 0);
    }

    #[DataProvider('unavailable')]
    public function test_unavailable_item_stays_visible_for_removal_but_quantity_cannot_change(string $reason): void
    {
        $id = $this->putInCart($this->variant);
        $this->makeUnavailable($reason);
        $this->patchJson("/api/cart/items/$id", ['quantity' => 2])->assertUnprocessable();
        $item = $this->getJson('/api/cart')->assertOk()->assertJsonCount(1, 'data.items')->json('data.items.0');
        $this->assertNotEmpty($item['unavailable_reason']);
        $this->assertSame(1, $item['quantity']);
        $this->deleteJson("/api/cart/items/$id")->assertOk()->assertJsonCount(0, 'data.items');
    }

    #[DataProvider('unavailable')]
    public function test_one_unavailable_item_blocks_entire_order_and_preserves_cart(string $reason): void
    {
        $this->putInCart($this->valid);
        $this->putInCart($this->variant, 2);
        $this->makeUnavailable($reason);
        $this->mock(StripePaymentController::class)->shouldNotReceive('createCheckoutSession');
        foreach (['cod', 'stripe'] as $method) {
            $response = $this->postJson('/api/orders', ['payment_method' => $method] + $this->checkout);
            $response->assertUnprocessable();
            $this->assertStringContainsString('TEST-Xe B', $response->json('message'));
        }
        $this->assertDatabaseCount('orders', 0);
        $this->assertDatabaseCount('order_items', 0);
        $this->assertDatabaseCount('payments', 0);
        $this->assertDatabaseCount('cart_items', 2);
        $this->assertDatabaseHas('cart_items', ['product_variant_id' => $this->variant, 'quantity' => 2]);
        $this->assertDatabaseHas('product_variants', ['id' => $this->valid, 'stock' => 3]);
    }

    public function test_cart_does_not_report_success_for_more_than_available_stock(): void
    {
        $id = $this->putInCart($this->variant, 2);
        $this->postJson('/api/cart/items', ['product_variant_id' => $this->variant, 'quantity' => 2])
            ->assertUnprocessable();
        $this->patchJson("/api/cart/items/$id", ['quantity' => 4])->assertUnprocessable();
        $this->assertDatabaseHas('cart_items', ['id' => $id, 'quantity' => 2]);
    }

    public function test_last_item_is_rechecked_inside_transaction(): void
    {
        $this->putInCart($this->variant);
        // Mô phỏng kho vừa hết khi bắt đầu giao dịch. Khóa thật được thử riêng bằng PostgreSQL.
        Event::listen(TransactionBeginning::class, function () {
            DB::table('product_variants')->where('id', $this->variant)->update(['stock' => 0]);
        });
        $response = $this->postJson('/api/orders', $this->checkout)->assertUnprocessable();
        $this->assertStringContainsString('TEST-Xe B', $response->json('message'));
        $this->assertDatabaseCount('orders', 0);
        $this->assertDatabaseCount('cart_items', 1);
    }

    public function test_customer_can_lower_quantity_after_stock_drops(): void
    {
        $id = $this->putInCart($this->variant, 3);
        DB::table('product_variants')->where('id', $this->variant)->update(['stock' => 1]);
        $this->getJson('/api/cart')->assertOk()->assertJsonPath('data.items.0.can_change_quantity', true);
        $this->postJson('/api/orders', $this->checkout)->assertUnprocessable();
        $this->patchJson("/api/cart/items/$id", ['quantity' => 1])
            ->assertOk()->assertJsonPath('data.items.0.unavailable_reason', null);
        $this->postJson('/api/orders', $this->checkout)->assertCreated();
        $this->assertDatabaseHas('product_variants', ['id' => $this->variant, 'stock' => 0]);
    }

    public function test_stripe_failure_after_stock_deduction_restores_stock_and_cart(): void
    {
        $this->putInCart($this->variant, 2);
        $this->mock(StripePaymentController::class)->shouldReceive('createCheckoutSession')
            ->once()->andThrow(new \RuntimeException('TEST-Không tạo được phiên thanh toán'));
        $this->postJson('/api/orders', ['payment_method' => 'stripe'] + $this->checkout)
            ->assertUnprocessable()->assertJsonPath('message', 'TEST-Không tạo được phiên thanh toán');
        $this->assertDatabaseCount('orders', 0);
        $this->assertDatabaseCount('order_items', 0);
        $this->assertDatabaseCount('payments', 0);
        $this->assertDatabaseHas('cart_items', ['product_variant_id' => $this->variant, 'quantity' => 2]);
        $this->assertDatabaseHas('product_variants', ['id' => $this->variant, 'stock' => 3]);
    }

    public function test_valid_cart_can_checkout_once_and_uses_latest_prices(): void
    {
        $this->postJson('/api/cart/items', ['product_id' => $this->product])->assertCreated();
        $id = DB::table('cart_items')->value('id');
        $this->patchJson("/api/cart/items/$id", ['quantity' => 2])->assertOk();
        $this->putInCart($this->valid);
        DB::table('products')->where('id', $this->product)->update(['sale_price' => 70000]);
        $this->postJson('/api/orders', $this->checkout)->assertCreated()->assertJsonPath('data.total', 220000);
        $this->postJson('/api/orders', $this->checkout)->assertUnprocessable();
        $this->assertDatabaseCount('orders', 1);
        $this->assertDatabaseCount('payments', 1);
        $this->assertDatabaseCount('order_items', 2);
        $this->assertDatabaseCount('cart_items', 0);
        $this->assertDatabaseHas('product_variants', ['id' => $this->variant, 'stock' => 1]);
        $this->assertDatabaseHas('product_variants', ['id' => $this->valid, 'stock' => 2]);
    }
}
