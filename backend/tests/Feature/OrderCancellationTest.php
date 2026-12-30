<?php

// Bộ test tự động cho dịch vụ hủy đơn dùng chung (OrderCancellationService) và API hủy đơn của khách hàng.
// Chạy hoàn toàn trên SQLite :memory: và giả lập Stripe nên không đụng PostgreSQL và không gọi Stripe thật.

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Brand;
use App\Models\Category;
use App\Models\Product;
use App\Models\User;
use App\Services\OrderCancellationService;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Stripe\Exception\ApiConnectionException;
use Stripe\Exception\InvalidRequestException;
use Tests\TestCase;

class OrderCancellationTest extends TestCase
{
    private User $customer;
    private User $otherCustomer;
    private int $variantIdA;
    private int $variantIdB;

    protected function setUp(): void
    {
        parent::setUp();

        // Ép dùng SQLite :memory: để tuyệt đối không làm thay đổi database PostgreSQL cục bộ.
        config([
            'database.default' => 'sqlite',
            'database.connections.sqlite.database' => ':memory:',
            'database.connections.sqlite.foreign_key_constraints' => true,
            'services.stripe.secret' => 'sk_test_fake_key_for_phpunit',
        ]);
        DB::purge('pgsql');
        DB::purge('sqlite');
        DB::setDefaultConnection('sqlite');

        $this->assertSame('sqlite', DB::getDefaultConnection());
        $this->assertSame(':memory:', config('database.connections.sqlite.database'));

        $this->artisan('migrate', [
            '--path' => 'database/migrations/2026_01_01_000001_create_users_and_auth_tables.php',
        ]);
        $this->artisan('migrate', [
            '--path' => 'database/migrations/2026_01_01_000002_create_catalog_tables.php',
        ]);
        $this->artisan('migrate', [
            '--path' => 'database/migrations/2026_01_01_000003_create_commerce_and_content_tables.php',
        ]);

        $this->customer = User::forceCreate([
            'name' => 'Khách Hàng A',
            'email' => 'customer-a@test.local',
            'password' => bcrypt('password'),
            'role' => UserRole::User->value,
        ]);

        $this->otherCustomer = User::forceCreate([
            'name' => 'Khách Hàng B',
            'email' => 'customer-b@test.local',
            'password' => bcrypt('password'),
            'role' => UserRole::User->value,
        ]);

        $category = Category::create([
            'name' => 'Xe đạp địa hình',
            'slug' => 'xe-dap-dia-hinh',
            'type' => Category::TYPE_BICYCLE,
            'is_active' => true,
        ]);

        $brand = Brand::create([
            'name' => 'Merida',
            'slug' => 'merida',
        ]);

        $product = Product::create([
            'category_id' => $category->id,
            'brand_id' => $brand->id,
            'name' => 'Merida Warrior 500',
            'slug' => 'merida-warrior-500',
            'price' => 8500000,
            'is_active' => true,
        ]);

        $now = now();
        $this->variantIdA = (int) DB::table('product_variants')->insertGetId([
            'product_id' => $product->id,
            'size' => 'M',
            'color' => 'Đen',
            'stock' => 5,
            'is_active' => true,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        $this->variantIdB = (int) DB::table('product_variants')->insertGetId([
            'product_id' => $product->id,
            'size' => 'L',
            'color' => 'Xanh',
            'stock' => 3,
            'is_active' => true,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    public function test_khach_huy_don_cod_cong_kho_dung_1_lan_va_huy_lan_2_bi_422_kho_khong_doi(): void
    {
        $orderId = $this->createOrder([
            'user_id' => $this->customer->id,
            'payment_method' => 'cod',
            'status' => 'pending',
            'payment_status' => 'pending',
            'items' => [
                ['variant_id' => $this->variantIdA, 'quantity' => 2],
                ['variant_id' => $this->variantIdB, 'quantity' => 1],
            ],
        ]);

        // Lần 1: hủy thành công và cộng tồn kho đúng 1 lần.
        $firstResponse = $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/orders/{$orderId}/cancel");

        $firstResponse->assertStatus(200)
            ->assertExactJson(['message' => 'Đã hủy đơn hàng thành công.']);

        $this->assertDatabaseHas('orders', ['id' => $orderId, 'status' => 'cancelled']);
        $this->assertDatabaseHas('payments', ['order_id' => $orderId, 'status' => 'cancelled']);
        $this->assertSame(7, (int) DB::table('product_variants')->where('id', $this->variantIdA)->value('stock'));
        $this->assertSame(4, (int) DB::table('product_variants')->where('id', $this->variantIdB)->value('stock'));

        // Lần 2: hủy lại cùng đơn phải bị 422 và tồn kho giữ nguyên không cộng thêm.
        $secondResponse = $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/orders/{$orderId}/cancel");

        $secondResponse->assertStatus(422)
            ->assertExactJson(['message' => 'Chỉ có thể hủy đơn hàng đang ở trạng thái Chờ xác nhận.']);

        $this->assertSame(7, (int) DB::table('product_variants')->where('id', $this->variantIdA)->value('stock'));
        $this->assertSame(4, (int) DB::table('product_variants')->where('id', $this->variantIdB)->value('stock'));
    }

    public function test_khach_khong_the_huy_don_cua_nguoi_khac(): void
    {
        $orderId = $this->createOrder([
            'user_id' => $this->customer->id,
            'payment_method' => 'cod',
            'status' => 'pending',
            'payment_status' => 'pending',
        ]);

        $response = $this->actingAs($this->otherCustomer, 'sanctum')
            ->postJson("/api/orders/{$orderId}/cancel");

        $response->assertStatus(404)
            ->assertExactJson(['message' => 'Không tìm thấy đơn hàng.']);

        $this->assertDatabaseHas('orders', ['id' => $orderId, 'status' => 'pending']);
        $this->assertSame(5, (int) DB::table('product_variants')->where('id', $this->variantIdA)->value('stock'));
    }

    public function test_tu_choi_huy_khi_sai_trang_thai_cho_khach_va_admin(): void
    {
        $confirmedOrderId = $this->createOrder([
            'user_id' => $this->customer->id,
            'payment_method' => 'cod',
            'status' => 'confirmed',
            'payment_status' => 'pending',
        ]);

        // Khách chỉ được hủy đơn pending -> đơn confirmed bị 422.
        $userResponse = $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/orders/{$confirmedOrderId}/cancel");

        $userResponse->assertStatus(422)
            ->assertExactJson(['message' => 'Chỉ có thể hủy đơn hàng đang ở trạng thái Chờ xác nhận.']);

        $this->assertSame(5, (int) DB::table('product_variants')->where('id', $this->variantIdA)->value('stock'));

        // Admin được phép hủy đơn confirmed qua service dùng chung -> thành công và cộng kho 1 lần.
        $adminResult = app(OrderCancellationService::class)->cancel($confirmedOrderId, ['pending', 'confirmed']);
        $this->assertTrue($adminResult['ok']);
        $this->assertSame(200, $adminResult['status_code']);
        $this->assertDatabaseHas('orders', ['id' => $confirmedOrderId, 'status' => 'cancelled']);
        $this->assertSame(7, (int) DB::table('product_variants')->where('id', $this->variantIdA)->value('stock'));

        // Admin hủy đơn đang giao (shipping) -> bị từ chối 422 và không cộng kho.
        $shippingOrderId = $this->createOrder([
            'user_id' => $this->customer->id,
            'payment_method' => 'cod',
            'status' => 'shipping',
            'payment_status' => 'pending',
        ]);

        $shippingResult = app(OrderCancellationService::class)->cancel($shippingOrderId, ['pending', 'confirmed']);
        $this->assertFalse($shippingResult['ok']);
        $this->assertSame(422, $shippingResult['status_code']);
        $this->assertDatabaseHas('orders', ['id' => $shippingOrderId, 'status' => 'shipping']);
        $this->assertSame(7, (int) DB::table('product_variants')->where('id', $this->variantIdA)->value('stock'));
    }

    public function test_tu_choi_huy_khi_don_da_co_payment_paid(): void
    {
        $paidOrderId = $this->createOrder([
            'user_id' => $this->customer->id,
            'payment_method' => 'stripe',
            'status' => 'pending',
            'payment_status' => 'paid',
            'stripe_session_id' => 'cs_test_paid_001',
        ]);

        $response = $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/orders/{$paidOrderId}/cancel");

        $response->assertStatus(422);
        $this->assertDatabaseHas('orders', ['id' => $paidOrderId, 'status' => 'pending']);
        $this->assertDatabaseHas('payments', ['order_id' => $paidOrderId, 'status' => 'paid']);
        $this->assertSame(5, (int) DB::table('product_variants')->where('id', $this->variantIdA)->value('stock'));
    }

    public function test_stripe_phien_con_mo_duoc_expire_truoc_khi_huy_va_cong_kho(): void
    {
        $orderId = $this->createOrder([
            'user_id' => $this->customer->id,
            'payment_method' => 'stripe',
            'status' => 'pending',
            'payment_status' => 'pending',
            'stripe_session_id' => 'cs_test_open_001',
        ]);

        $expiredSessions = [];
        $fakeService = $this->makeFakeStripeService(
            onRetrieve: fn (string $sessionId) => (object) [
                'id' => $sessionId,
                'status' => 'open',
                'payment_status' => 'unpaid',
            ],
            onExpire: function (string $sessionId) use (&$expiredSessions): void {
                $expiredSessions[] = $sessionId;
            }
        );
        $this->app->instance(OrderCancellationService::class, $fakeService);

        $response = $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/orders/{$orderId}/cancel");

        $response->assertStatus(200)
            ->assertExactJson(['message' => 'Đã hủy đơn hàng thành công.']);

        $this->assertSame(['cs_test_open_001'], $expiredSessions);
        $this->assertDatabaseHas('orders', ['id' => $orderId, 'status' => 'cancelled']);
        $this->assertDatabaseHas('payments', ['order_id' => $orderId, 'status' => 'cancelled']);
        $this->assertSame(7, (int) DB::table('product_variants')->where('id', $this->variantIdA)->value('stock'));
    }

    public function test_stripe_da_thanh_toan_tren_stripe_thi_tu_choi_huy(): void
    {
        $orderId = $this->createOrder([
            'user_id' => $this->customer->id,
            'payment_method' => 'stripe',
            'status' => 'pending',
            'payment_status' => 'pending',
            'stripe_session_id' => 'cs_test_paid_remote_001',
        ]);

        $expireCalled = false;
        $fakeService = $this->makeFakeStripeService(
            onRetrieve: fn (string $sessionId) => (object) [
                'id' => $sessionId,
                'status' => 'complete',
                'payment_status' => 'paid',
            ],
            onExpire: function () use (&$expireCalled): void {
                $expireCalled = true;
            }
        );
        $this->app->instance(OrderCancellationService::class, $fakeService);

        $response = $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/orders/{$orderId}/cancel");

        $response->assertStatus(422);
        $this->assertFalse($expireCalled);
        $this->assertDatabaseHas('orders', ['id' => $orderId, 'status' => 'pending']);
        $this->assertDatabaseHas('payments', ['order_id' => $orderId, 'status' => 'pending']);
        $this->assertSame(5, (int) DB::table('product_variants')->where('id', $this->variantIdA)->value('stock'));
    }

    public function test_stripe_phien_da_het_han_hoac_khong_ton_tai_van_cho_huy_tiep(): void
    {
        // Trường hợp 1: phiên đã expired trên Stripe.
        $expiredOrderId = $this->createOrder([
            'user_id' => $this->customer->id,
            'payment_method' => 'stripe',
            'status' => 'pending',
            'payment_status' => 'pending',
            'stripe_session_id' => 'cs_test_expired_001',
        ]);

        $expireCalled = false;
        $this->app->instance(
            OrderCancellationService::class,
            $this->makeFakeStripeService(
                onRetrieve: fn (string $sessionId) => (object) [
                    'id' => $sessionId,
                    'status' => 'expired',
                    'payment_status' => 'unpaid',
                ],
                onExpire: function () use (&$expireCalled): void {
                    $expireCalled = true;
                }
            )
        );

        $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/orders/{$expiredOrderId}/cancel")
            ->assertStatus(200);

        $this->assertFalse($expireCalled);
        $this->assertDatabaseHas('orders', ['id' => $expiredOrderId, 'status' => 'cancelled']);
        $this->assertSame(7, (int) DB::table('product_variants')->where('id', $this->variantIdA)->value('stock'));

        // Trường hợp 2: phiên không tồn tại trên Stripe (như dữ liệu mẫu DemoDataSeeder).
        $demoOrderId = $this->createOrder([
            'user_id' => $this->customer->id,
            'payment_method' => 'stripe',
            'status' => 'pending',
            'payment_status' => 'pending',
            'stripe_session_id' => 'cs_test_demo_not_found',
        ]);

        $this->app->instance(
            OrderCancellationService::class,
            $this->makeFakeStripeService(
                onRetrieve: function (string $sessionId): object {
                    throw InvalidRequestException::factory(
                        "No such checkout.session: '{$sessionId}'",
                        404,
                        null,
                        null,
                        null,
                        'resource_missing'
                    );
                }
            )
        );

        $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/orders/{$demoOrderId}/cancel")
            ->assertStatus(200);

        $this->assertDatabaseHas('orders', ['id' => $demoOrderId, 'status' => 'cancelled']);
        $this->assertSame(9, (int) DB::table('product_variants')->where('id', $this->variantIdA)->value('stock'));
    }

    public function test_stripe_chua_cau_hinh_key_hoac_loi_ket_noi_tra_thong_bao_ro_khong_tra_500(): void
    {
        $orderId = $this->createOrder([
            'user_id' => $this->customer->id,
            'payment_method' => 'stripe',
            'status' => 'pending',
            'payment_status' => 'pending',
            'stripe_session_id' => 'cs_test_error_001',
        ]);

        // Trường hợp 1: chưa cấu hình STRIPE_SECRET thật -> từ chối 422, không trả 500.
        config(['services.stripe.secret' => 'sk_test_your_secret_here']);

        $missingKeyResponse = $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/orders/{$orderId}/cancel");

        $missingKeyResponse->assertStatus(422)
            ->assertJsonStructure(['message']);
        $this->assertNotEmpty($missingKeyResponse->json('message'));
        $this->assertDatabaseHas('orders', ['id' => $orderId, 'status' => 'pending']);

        // Trường hợp 2: có key nhưng Stripe lỗi kết nối -> từ chối 502 (không trả 500), kho không đổi.
        config(['services.stripe.secret' => 'sk_test_fake_key_for_phpunit']);

        $this->app->instance(
            OrderCancellationService::class,
            $this->makeFakeStripeService(
                onRetrieve: function (): object {
                    throw new ApiConnectionException('Network error communicating with Stripe');
                }
            )
        );

        $connectionErrorResponse = $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/orders/{$orderId}/cancel");

        $connectionErrorResponse->assertStatus(502)
            ->assertJsonStructure(['message']);
        $this->assertNotEmpty($connectionErrorResponse->json('message'));
        $this->assertDatabaseHas('orders', ['id' => $orderId, 'status' => 'pending']);
        $this->assertSame(5, (int) DB::table('product_variants')->where('id', $this->variantIdA)->value('stock'));
    }

    /**
     * Tạo bản sao OrderCancellationService có giả lập lời gọi Stripe để test không chạm mạng.
     */
    private function makeFakeStripeService(callable $onRetrieve, ?callable $onExpire = null): OrderCancellationService
    {
        return new class($onRetrieve, $onExpire) extends OrderCancellationService {
            /** @var callable */
            private $onRetrieve;

            /** @var callable|null */
            private $onExpire;

            public function __construct(callable $onRetrieve, ?callable $onExpire = null)
            {
                $this->onRetrieve = $onRetrieve;
                $this->onExpire = $onExpire;
            }

            protected function retrieveStripeSession(string $secret, string $sessionId): object
            {
                return ($this->onRetrieve)($sessionId, $secret);
            }

            protected function expireStripeSession(string $secret, string $sessionId): void
            {
                if ($this->onExpire === null) {
                    throw new RuntimeException('Không mong đợi gọi expireStripeSession trong test này.');
                }

                ($this->onExpire)($sessionId, $secret);
            }
        };
    }

    /**
     * Hàm phụ tạo nhanh đơn hàng + dòng sản phẩm + giao dịch thanh toán trong SQLite :memory:.
     *
     * @param  array<string, mixed>  $overrides
     */
    private function createOrder(array $overrides = []): int
    {
        $now = now();
        $items = $overrides['items'] ?? [
            ['variant_id' => $this->variantIdA, 'quantity' => 2],
        ];

        $orderId = (int) DB::table('orders')->insertGetId([
            'user_id' => $overrides['user_id'] ?? $this->customer->id,
            'receiver_name' => 'Nguyễn Văn A',
            'phone' => '0912345678',
            'address' => '125 Lê Duẩn, Đà Nẵng',
            'note' => null,
            'payment_method' => $overrides['payment_method'] ?? 'cod',
            'status' => $overrides['status'] ?? 'pending',
            'total' => 17000000,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        foreach ($items as $item) {
            DB::table('order_items')->insert([
                'order_id' => $orderId,
                'product_variant_id' => $item['variant_id'],
                'product_name' => 'Merida Warrior 500',
                'size' => 'M',
                'color' => 'Đen',
                'price' => 8500000,
                'quantity' => $item['quantity'],
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }

        DB::table('payments')->insert([
            'order_id' => $orderId,
            'stripe_session_id' => $overrides['stripe_session_id'] ?? null,
            'payment_intent_id' => null,
            'amount' => 17000000,
            'status' => $overrides['payment_status'] ?? 'pending',
            'paid_at' => ($overrides['payment_status'] ?? 'pending') === 'paid' ? $now : null,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        return $orderId;
    }
}
