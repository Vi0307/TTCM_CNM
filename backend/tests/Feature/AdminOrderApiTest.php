<?php

// Bộ test tự động cho API quản lý Đơn hàng của Admin (danh sách, chi tiết, đổi trạng thái, hủy đơn).
// Ép chạy hoàn toàn trên SQLite :memory: và giả lập Stripe nên không đụng PostgreSQL và không gọi Stripe thật.

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Brand;
use App\Models\Category;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\User;
use App\Services\OrderCancellationService;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class AdminOrderApiTest extends TestCase
{
    private User $admin;
    private User $customer;
    private int $productId;
    private int $variantId;

    protected function setUp(): void
    {
        parent::setUp();

        // Ép kết nối về SQLite :memory: để tuyệt đối không làm thay đổi database PostgreSQL cục bộ.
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

        $this->admin = User::forceCreate([
            'name' => 'Admin Test',
            'email' => 'admin-order@test.local',
            'password' => bcrypt('password'),
            'role' => UserRole::Admin->value,
        ]);

        $this->customer = User::forceCreate([
            'name' => 'Nguyễn Văn An',
            'email' => 'customer-order@test.local',
            'password' => bcrypt('password'),
            'role' => UserRole::User->value,
        ]);

        $category = Category::create([
            'name' => 'Xe đạp đua',
            'slug' => 'xe-dap-dua',
            'type' => Category::TYPE_BICYCLE,
            'is_active' => true,
        ]);

        $brand = Brand::create([
            'name' => 'Chevaux',
            'slug' => 'chevaux',
        ]);

        $product = Product::create([
            'category_id' => $category->id,
            'brand_id' => $brand->id,
            'name' => 'Xe đạp đua Chevaux Toko',
            'slug' => 'xe-dap-dua-chevaux-toko',
            'price' => 12500000,
            'is_active' => true,
        ]);
        $this->productId = $product->id;

        ProductImage::create([
            'product_id' => $product->id,
            'url' => '/images/products/chevaux-toko-1.jpg',
            'sort_order' => 1,
        ]);

        $now = now();
        $this->variantId = (int) DB::table('product_variants')->insertGetId([
            'product_id' => $product->id,
            'size' => 'M',
            'color' => 'Bạc',
            'stock' => 6,
            'is_active' => true,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    public function test_admin_bi_khoa_khong_duoc_xem_hay_thay_doi_don_du_dang_dang_nhap(): void
    {
        $id = $this->createOrder();
        $this->actingAs($this->admin, 'sanctum')->getJson('/api/admin/orders')->assertOk();
        $this->admin->update(['is_locked' => true]);

        $this->getJson('/api/admin/orders')->assertForbidden();
        $this->getJson("/api/admin/orders/$id")->assertForbidden();
        $this->patchJson("/api/admin/orders/$id/status", ['status' => 'confirmed'])->assertForbidden();
        $this->postJson("/api/admin/orders/$id/cancel")->assertForbidden();
        $this->assertDatabaseHas('orders', ['id' => $id, 'status' => 'pending']);
        $this->assertDatabaseHas('product_variants', ['id' => $this->variantId, 'stock' => 6]);
    }

    public function test_yeu_cau_hoan_hang_giu_nguyen_thanh_toan_va_khong_ghi_trung(): void
    {
        foreach (['cod', 'stripe'] as $method) {
            $id = $this->createOrder([
                'status' => 'completed',
                'note' => 'Giao buổi sáng',
                'payment_method' => $method,
                'payments' => [['status' => 'paid', 'paid' => true]],
            ]);
            $payments = DB::table('payments')->where('order_id', $id);
            $before = $payments->get()->all();
            $this->actingAs($this->customer, 'sanctum');
            $this->postJson("/api/orders/$id/return", ['reason' => 'Sai cỡ'])->assertOk();
            $this->postJson("/api/orders/$id/return", ['reason' => 'Gửi lại'])->assertStatus(422);
            $this->getJson('/api/orders')->assertOk()
                ->assertJsonPath('data.0.id', $id)
                ->assertJsonPath('data.0.return_requested', true)
                ->assertJsonPath('data.0.payment.status', 'paid');

            $this->actingAs($this->admin, 'sanctum')->getJson("/api/admin/orders/$id")
                ->assertOk()
                ->assertJsonPath('data.status', 'completed')
                ->assertJsonPath('data.payment_status', 'paid')
                ->assertJsonPath('data.return_requested', true)
                ->assertJsonPath('data.note', "Giao buổi sáng\n[Yêu cầu hoàn hàng]: Sai cỡ");
            $this->assertEquals($before, $payments->get()->all());
            $this->assertDatabaseHas('product_variants', ['id' => $this->variantId, 'stock' => 6]);
        }
    }

    public function test_tu_choi_yeu_cau_hoan_hang_khong_hop_le(): void
    {
        $id = $this->createOrder(['status' => 'shipping']);
        $other = $this->createOrder(['status' => 'completed', 'user_id' => $this->admin->id]);
        $this->actingAs($this->customer, 'sanctum');
        $this->postJson("/api/orders/$id/return", ['reason' => 'Sai cỡ'])->assertStatus(422);
        $this->postJson("/api/orders/$other/return", ['reason' => 'Sai cỡ'])->assertNotFound();
        $this->postJson("/api/orders/$id/return", ['reason' => ''])->assertJsonValidationErrors('reason');
        $this->assertSame(0, DB::table('orders')->whereNotNull('note')->count());
    }

    public function test_chua_dang_nhap_tra_401_va_khach_thuong_tra_403(): void
    {
        $orderId = $this->createOrder();

        // Chưa đăng nhập -> 401
        $this->getJson('/api/admin/orders')->assertStatus(401);
        $this->getJson("/api/admin/orders/{$orderId}")->assertStatus(401);
        $this->patchJson("/api/admin/orders/{$orderId}/status", ['status' => 'confirmed'])->assertStatus(401);
        $this->postJson("/api/admin/orders/{$orderId}/cancel")->assertStatus(401);

        // Tài khoản khách hàng thường -> 403
        $this->actingAs($this->customer, 'sanctum')
            ->getJson('/api/admin/orders')
            ->assertStatus(403);
        $this->actingAs($this->customer, 'sanctum')
            ->getJson("/api/admin/orders/{$orderId}")
            ->assertStatus(403);
        $this->actingAs($this->customer, 'sanctum')
            ->patchJson("/api/admin/orders/{$orderId}/status", ['status' => 'confirmed'])
            ->assertStatus(403);
        $this->actingAs($this->customer, 'sanctum')
            ->postJson("/api/admin/orders/{$orderId}/cancel")
            ->assertStatus(403);
    }

    public function test_danh_sach_don_tim_theo_ma_don_sdt_loc_trang_thai_va_phan_trang(): void
    {
        $this->createOrder([
            'id' => 12,
            'receiver_name' => 'Trần Minh Quân',
            'phone' => '0987654321',
            'payment_method' => 'cod',
            'status' => 'pending',
            'total' => 12500000,
            'payments' => [['status' => 'pending']],
        ]);

        $this->createOrder([
            'id' => 15,
            'receiver_name' => 'Lê Anh Khoa',
            'phone' => '0933445566',
            'payment_method' => 'stripe',
            'status' => 'confirmed',
            'total' => 25000000,
            'payments' => [['status' => 'paid', 'paid' => true]],
        ]);

        $this->createOrder([
            'id' => 18,
            'receiver_name' => 'Nguyễn Văn An',
            'phone' => '0977889900',
            'payment_method' => 'cod',
            'status' => 'completed',
            'total' => 8500000,
            'payments' => [['status' => 'paid', 'paid' => true]],
        ]);

        // Kiểm tra cấu trúc danh sách, phân trang và meta.status_counts.
        $listResponse = $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/orders?per_page=2&page=1');

        $listResponse->assertStatus(200)
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('meta.total', 3)
            ->assertJsonPath('meta.last_page', 2)
            ->assertJsonPath('meta.status_counts.all', 3)
            ->assertJsonPath('meta.status_counts.pending', 1)
            ->assertJsonPath('meta.status_counts.confirmed', 1)
            ->assertJsonPath('meta.status_counts.completed', 1)
            ->assertJsonPath('meta.status_counts.shipping', 0)
            ->assertJsonPath('meta.status_counts.cancelled', 0)
            ->assertJsonStructure([
                'data' => [
                    ['id', 'receiver_name', 'phone', 'payment_method', 'payment_status', 'status', 'total', 'created_at'],
                ],
            ]);

        // Tìm theo mã đơn dạng "12" và "#12".
        $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/orders?search=12')
            ->assertStatus(200)
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', 12);

        $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/orders?search=%2312')
            ->assertStatus(200)
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', 12);

        // Tìm theo số điện thoại đầy đủ và một phần số điện thoại.
        $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/orders?search=0933445566')
            ->assertStatus(200)
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', 15);

        $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/orders?search=4455')
            ->assertStatus(200)
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', 15);

        // Lọc theo trạng thái "confirmed" nhưng status_counts vẫn phản ánh tổng toàn bộ đơn.
        $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/orders?status=confirmed')
            ->assertStatus(200)
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', 15)
            ->assertJsonPath('meta.status_counts.all', 3);
    }

    public function test_loc_theo_ngay_dat_gio_viet_nam_va_dem_tab_truoc_khi_loc_trang_thai(): void
    {
        $this->actingAs($this->admin, 'sanctum');
        $this->createOrder(['created_at' => '2027-01-01 16:59:59']);
        $first = $this->createOrder(['created_at' => '2027-01-01 17:00:00']);
        $this->createOrder(['created_at' => '2027-01-02 16:59:59', 'status' => 'cancelled']);
        $this->createOrder(['created_at' => '2027-01-02 17:00:00']);

        $url = '/api/admin/orders?from=2027-01-02&to=2027-01-02';
        $this->getJson($url.'&per_page=1&page=2')->assertOk()
            ->assertJsonPath('meta.total', 2)->assertJsonPath('data.0.id', $first);
        $this->getJson($url.'&status=pending&search=%23'.$first)->assertOk()
            ->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.id', $first)
            ->assertJsonPath('meta.status_counts.all', 2)
            ->assertJsonPath('meta.status_counts.pending', 1)
            ->assertJsonPath('meta.status_counts.cancelled', 1);
        $this->getJson('/api/admin/orders')->assertOk()->assertJsonPath('meta.status_counts.all', 4);
    }

    public function test_loc_ngay_dat_phai_du_cap_ngay_hop_le_va_dung_thu_tu(): void
    {
        $this->actingAs($this->admin, 'sanctum');
        foreach ([
            'from=2027-01-02', 'to=2027-01-02', 'from=&to=',
            'from=2027-02-30&to=2027-03-01', 'from=2027-01-02&to=2027-01-01',
            'from[]=2027-01-01&to=2027-01-02',
        ] as $query) {
            $this->getJson('/api/admin/orders?'.$query)->assertUnprocessable();
        }
    }

    public function test_chi_tiet_don_co_san_pham_anh_payments_moi_nhat_truoc_va_co_thao_tac(): void
    {
        $now = now();
        $shippingOrderId = $this->createOrder([
            'receiver_name' => 'Nguyễn Văn An',
            'phone' => '0912345678',
            'address' => '125 Lê Duẩn, Thanh Khê, Đà Nẵng',
            'note' => "Giao giờ hành chính\n[Yêu cầu hoàn hàng]: Muốn đổi size",
            'payment_method' => 'stripe',
            'status' => 'shipping',
            'payments' => [
                [
                    'status' => 'failed',
                    'stripe_session_id' => 'cs_test_old_fail',
                    'created_at' => $now->copy()->subHours(2),
                ],
                [
                    'status' => 'paid',
                    'stripe_session_id' => 'cs_test_new_paid',
                    'payment_intent_id' => 'pi_test_new_paid',
                    'paid' => true,
                    'created_at' => $now->copy()->subHour(),
                ],
            ],
        ]);

        $response = $this->actingAs($this->admin, 'sanctum')
            ->getJson("/api/admin/orders/{$shippingOrderId}");

        $response->assertStatus(200)
            ->assertJsonPath('data.id', $shippingOrderId)
            ->assertJsonPath('data.receiver_name', 'Nguyễn Văn An')
            ->assertJsonPath('data.address', '125 Lê Duẩn, Thanh Khê, Đà Nẵng')
            ->assertJsonPath('data.return_requested', true)
            ->assertJsonPath('data.items.0.size', 'M')
            ->assertJsonPath('data.items.0.color', 'Bạc')
            ->assertJsonPath('data.items.0.image_url', '/images/products/chevaux-toko-1.jpg')
            ->assertJsonCount(2, 'data.payments')
            ->assertJsonPath('data.payments.0.status', 'paid')
            ->assertJsonPath('data.payments.0.stripe_session_id', 'cs_test_new_paid')
            ->assertJsonPath('data.payments.1.status', 'failed')
            ->assertJsonPath('data.next_status', 'completed')
            ->assertJsonPath('data.can_advance', true)
            ->assertJsonPath('data.advance_disabled_reason', null)
            ->assertJsonPath('data.can_cancel', false);

        $this->assertNotEmpty($response->json('data.cancel_disabled_reason'));

        // Đơn Stripe pending nhưng chưa thanh toán -> khóa nút tiến bước, cho phép hủy.
        $unpaidStripeOrderId = $this->createOrder([
            'payment_method' => 'stripe',
            'status' => 'pending',
            'payments' => [
                ['status' => 'cancelled', 'stripe_session_id' => 'cs_test_expired_demo'],
            ],
        ]);

        $unpaidResponse = $this->actingAs($this->admin, 'sanctum')
            ->getJson("/api/admin/orders/{$unpaidStripeOrderId}");

        $unpaidResponse->assertStatus(200)
            ->assertJsonPath('data.return_requested', false)
            ->assertJsonPath('data.next_status', 'confirmed')
            ->assertJsonPath('data.can_advance', false)
            ->assertJsonPath('data.can_cancel', true)
            ->assertJsonPath('data.cancel_disabled_reason', null);

        $this->assertNotEmpty($unpaidResponse->json('data.advance_disabled_reason'));

        // Đơn không tồn tại -> 404.
        $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/orders/999999')
            ->assertStatus(404);
    }

    public function test_chuyen_trang_thai_dung_thu_tu_va_cod_sang_completed_tu_dong_paid(): void
    {
        $orderId = $this->createOrder([
            'payment_method' => 'cod',
            'status' => 'pending',
            'payments' => [['status' => 'pending', 'paid' => false]],
        ]);

        // Bước 1: pending -> confirmed
        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$orderId}/status", ['status' => 'confirmed'])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'confirmed')
            ->assertJsonPath('data.next_status', 'shipping')
            ->assertJsonPath('data.payment_status', 'pending');

        // Bước 2: confirmed -> shipping
        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$orderId}/status", ['status' => 'shipping'])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'shipping')
            ->assertJsonPath('data.next_status', 'completed')
            ->assertJsonPath('data.payment_status', 'pending');

        // Bước 3: shipping -> completed (đơn COD phải tự cập nhật payment thành paid và ghi paid_at)
        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$orderId}/status", ['status' => 'completed'])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'completed')
            ->assertJsonPath('data.next_status', null)
            ->assertJsonPath('data.payment_status', 'paid');

        $payment = DB::table('payments')->where('order_id', $orderId)->first();
        $this->assertSame('paid', $payment->status);
        $this->assertNotNull($payment->paid_at);
    }

    public function test_chan_chuyen_trang_thai_sai_thu_tu_va_don_stripe_chua_thanh_toan(): void
    {
        $codOrderId = $this->createOrder([
            'payment_method' => 'cod',
            'status' => 'pending',
            'payments' => [['status' => 'pending']],
        ]);

        // Nhảy cóc pending -> shipping bị 422.
        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$codOrderId}/status", ['status' => 'shipping'])
            ->assertStatus(422);

        // Dùng PATCH status để đổi sang cancelled bị 422.
        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$codOrderId}/status", ['status' => 'cancelled'])
            ->assertStatus(422);

        // Chuyển lên confirmed rồi thử lùi về pending bị 422.
        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$codOrderId}/status", ['status' => 'confirmed'])
            ->assertStatus(200);

        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$codOrderId}/status", ['status' => 'pending'])
            ->assertStatus(422);

        // Đơn Stripe chưa có payment paid bị chặn 422 khi chuyển trạng thái.
        $unpaidStripeOrderId = $this->createOrder([
            'payment_method' => 'stripe',
            'status' => 'pending',
            'payments' => [['status' => 'pending', 'stripe_session_id' => 'cs_test_unpaid_001']],
        ]);

        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$unpaidStripeOrderId}/status", ['status' => 'confirmed'])
            ->assertStatus(422);

        $this->assertDatabaseHas('orders', ['id' => $unpaidStripeOrderId, 'status' => 'pending']);
    }

    public function test_admin_huy_don_cong_kho_dung_1_lan_va_chan_don_stripe_da_tra_tien(): void
    {
        // 1. Admin hủy đơn COD đang confirmed -> thành công, cộng kho đúng 1 lần; hủy lại lần 2 bị 422.
        $codConfirmedId = $this->createOrder([
            'payment_method' => 'cod',
            'status' => 'confirmed',
            'quantity' => 2,
            'payments' => [['status' => 'pending']],
        ]);

        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/orders/{$codConfirmedId}/cancel")
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'cancelled')
            ->assertJsonPath('data.payment_status', 'cancelled');

        $this->assertSame(8, (int) DB::table('product_variants')->where('id', $this->variantId)->value('stock'));

        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/orders/{$codConfirmedId}/cancel")
            ->assertStatus(422);

        $this->assertSame(8, (int) DB::table('product_variants')->where('id', $this->variantId)->value('stock'));

        // 2. Đơn Stripe đã paid -> bị chặn 422, trạng thái & tồn kho giữ nguyên.
        $paidStripeId = $this->createOrder([
            'payment_method' => 'stripe',
            'status' => 'confirmed',
            'quantity' => 1,
            'payments' => [['status' => 'paid', 'paid' => true, 'stripe_session_id' => 'cs_test_paid_block']],
        ]);

        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/orders/{$paidStripeId}/cancel")
            ->assertStatus(422);

        $this->assertDatabaseHas('orders', ['id' => $paidStripeId, 'status' => 'confirmed']);
        $this->assertSame(8, (int) DB::table('product_variants')->where('id', $this->variantId)->value('stock'));

        // 3. Đơn Stripe chưa paid có phiên còn mở -> giả lập Stripe để xác nhận gọi qua OrderCancellationService.
        $openStripeId = $this->createOrder([
            'payment_method' => 'stripe',
            'status' => 'pending',
            'quantity' => 1,
            'payments' => [['status' => 'pending', 'stripe_session_id' => 'cs_test_admin_open']],
        ]);

        $expiredSessions = [];
        $this->app->instance(
            OrderCancellationService::class,
            new class($expiredSessions) extends OrderCancellationService {
                /** @var string[] */
                public array $expired;

                public function __construct(array &$expired)
                {
                    $this->expired = &$expired;
                }

                protected function retrieveStripeSession(string $secret, string $sessionId): object
                {
                    return (object) [
                        'id' => $sessionId,
                        'status' => 'open',
                        'payment_status' => 'unpaid',
                    ];
                }

                protected function expireStripeSession(string $secret, string $sessionId): void
                {
                    $this->expired[] = $sessionId;
                }
            }
        );

        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/admin/orders/{$openStripeId}/cancel")
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'cancelled');

        $this->assertSame(['cs_test_admin_open'], $expiredSessions);
        $this->assertSame(9, (int) DB::table('product_variants')->where('id', $this->variantId)->value('stock'));
    }

    public function test_cod_co_2_payment_pending_khi_completed_chi_cap_nhat_dung_1_giao_dich_moi_nhat(): void
    {
        $now = now();
        $orderId = $this->createOrder([
            'payment_method' => 'cod',
            'status' => 'shipping',
            'payments' => [
                ['status' => 'pending', 'created_at' => $now->copy()->subHours(2)],
                ['status' => 'pending', 'created_at' => $now->copy()->subHour()],
            ],
        ]);

        $paymentIds = DB::table('payments')
            ->where('order_id', $orderId)
            ->orderBy('created_at')
            ->orderBy('id')
            ->pluck('id')
            ->all();

        $olderPaymentId = (int) $paymentIds[0];
        $latestPaymentId = (int) $paymentIds[1];

        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$orderId}/status", ['status' => 'completed'])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'completed')
            ->assertJsonPath('data.payment_status', 'paid');

        // Chỉ có đúng 1 giao dịch paid và là giao dịch mới nhất; giao dịch cũ giữ nguyên không bị sửa.
        $this->assertSame(1, DB::table('payments')->where('order_id', $orderId)->where('status', 'paid')->count());
        $latestPayment = DB::table('payments')->where('id', $latestPaymentId)->first();
        $olderPayment = DB::table('payments')->where('id', $olderPaymentId)->first();

        $this->assertSame('paid', $latestPayment->status);
        $this->assertNotNull($latestPayment->paid_at);
        $this->assertSame('pending', $olderPayment->status);
        $this->assertNull($olderPayment->paid_at);
    }

    public function test_cod_da_co_paid_khong_tao_them_va_cod_khong_co_payment_tao_dung_1_paid(): void
    {
        // 1. Đơn COD đã có sẵn 1 payment paid -> khi completed không tạo thêm và không đổi các giao dịch khác.
        $paidAtBefore = now()->subDay()->startOfSecond();
        $codAlreadyPaidId = $this->createOrder([
            'payment_method' => 'cod',
            'status' => 'shipping',
            'payments' => [
                ['status' => 'pending', 'created_at' => $paidAtBefore->copy()->subHour()],
                ['status' => 'paid', 'paid' => true, 'created_at' => $paidAtBefore],
            ],
        ]);

        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$codAlreadyPaidId}/status", ['status' => 'completed'])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'completed')
            ->assertJsonPath('data.payment_status', 'paid');

        $this->assertSame(2, DB::table('payments')->where('order_id', $codAlreadyPaidId)->count());
        $this->assertSame(1, DB::table('payments')->where('order_id', $codAlreadyPaidId)->where('status', 'paid')->count());
        $this->assertSame(1, DB::table('payments')->where('order_id', $codAlreadyPaidId)->where('status', 'pending')->count());

        // Xác nhận paid_at ban đầu của giao dịch paid không bị ghi đè và giao dịch pending cũ giữ nguyên.
        $existingPaidPayment = DB::table('payments')
            ->where('order_id', $codAlreadyPaidId)
            ->where('status', 'paid')
            ->first();
        $existingPendingPayment = DB::table('payments')
            ->where('order_id', $codAlreadyPaidId)
            ->where('status', 'pending')
            ->first();

        $this->assertSame($paidAtBefore->toDateTimeString(), $existingPaidPayment->paid_at);
        $this->assertNull($existingPendingPayment->paid_at);

        // 2. Đơn COD chưa có dòng payment nào -> khi completed tự tạo đúng 1 payment paid có paid_at.
        $codWithoutPaymentId = $this->createOrder([
            'payment_method' => 'cod',
            'status' => 'shipping',
            'total' => 12500000,
            'payments' => [],
        ]);

        $this->assertSame(0, DB::table('payments')->where('order_id', $codWithoutPaymentId)->count());

        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$codWithoutPaymentId}/status", ['status' => 'completed'])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'completed')
            ->assertJsonPath('data.payment_status', 'paid');

        $createdPayments = DB::table('payments')->where('order_id', $codWithoutPaymentId)->get();
        $this->assertCount(1, $createdPayments);
        $this->assertSame('paid', $createdPayments[0]->status);
        $this->assertNotNull($createdPayments[0]->paid_at);
        $this->assertSame(12500000.0, (float) $createdPayments[0]->amount);
    }

    public function test_stripe_da_paid_chuyen_trang_thai_hop_le_va_don_ket_thuc_hoac_khong_ton_tai(): void
    {
        // 1. Đơn Stripe đã paid chuyển lần lượt pending -> confirmed -> shipping -> completed thành công.
        $paidStripeId = $this->createOrder([
            'payment_method' => 'stripe',
            'status' => 'pending',
            'payments' => [
                ['status' => 'paid', 'paid' => true, 'stripe_session_id' => 'cs_test_paid_advance'],
            ],
        ]);

        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$paidStripeId}/status", ['status' => 'confirmed'])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'confirmed');

        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$paidStripeId}/status", ['status' => 'shipping'])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'shipping');

        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$paidStripeId}/status", ['status' => 'completed'])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'completed');

        // 2. Đơn đã completed không thể chuyển tiếp -> trả 422.
        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$paidStripeId}/status", ['status' => 'completed'])
            ->assertStatus(422);

        // 3. Đơn đã cancelled không thể chuyển tiếp -> trả 422.
        $cancelledOrderId = $this->createOrder([
            'payment_method' => 'cod',
            'status' => 'cancelled',
            'payments' => [['status' => 'cancelled']],
        ]);

        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$cancelledOrderId}/status", ['status' => 'confirmed'])
            ->assertStatus(422);

        // 4. PATCH status và POST cancel với ID không tồn tại -> trả 404.
        $this->actingAs($this->admin, 'sanctum')
            ->patchJson('/api/admin/orders/999999/status', ['status' => 'confirmed'])
            ->assertStatus(404);

        $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/orders/999999/cancel')
            ->assertStatus(404);
    }

    public function test_validation_tham_so_danh_sach_don_hang_va_chong_wildcard_sql(): void
    {
        $this->createOrder([
            'receiver_name' => 'Trần Minh Quân',
            'phone' => '0987654321',
            'status' => 'pending',
        ]);
        $this->createOrder([
            'receiver_name' => 'Lê Anh Khoa',
            'phone' => '0933445566',
            'status' => 'confirmed',
        ]);

        // search dạng mảng hoặc vượt quá 100 ký tự -> 422.
        $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/orders?search[]=12')
            ->assertStatus(422)
            ->assertJsonValidationErrors(['search']);

        $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/orders?search=' . str_repeat('a', 101))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['search']);

        // status không hợp lệ hoặc dạng mảng -> 422.
        $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/orders?status=unknown')
            ->assertStatus(422)
            ->assertJsonValidationErrors(['status']);

        $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/orders?status[]=pending')
            ->assertStatus(422)
            ->assertJsonValidationErrors(['status']);

        // page = 0, số âm hoặc chuỗi không phải số nguyên -> 422.
        foreach (['0', '-2', 'abc'] as $invalidPage) {
            $this->actingAs($this->admin, 'sanctum')
                ->getJson("/api/admin/orders?page={$invalidPage}")
                ->assertStatus(422)
                ->assertJsonValidationErrors(['page']);
        }

        // per_page = 0, 51 hoặc chuỗi không hợp lệ -> 422.
        foreach (['0', '51', 'abc'] as $invalidPerPage) {
            $this->actingAs($this->admin, 'sanctum')
                ->getJson("/api/admin/orders?per_page={$invalidPerPage}")
                ->assertStatus(422)
                ->assertJsonValidationErrors(['per_page']);
        }

        // search rỗng, status rỗng và status=all vẫn trả về đầy đủ danh sách.
        $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/orders?search=&status=')
            ->assertStatus(200)
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('meta.status_counts.all', 2);

        $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/orders?status=all')
            ->assertStatus(200)
            ->assertJsonCount(2, 'data');

        // Ký tự đại diện LIKE (% và _) không được vô tình khớp toàn bộ đơn hàng.
        $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/orders?search=%25')
            ->assertStatus(200)
            ->assertJsonCount(0, 'data');

        $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/orders?search=_')
            ->assertStatus(200)
            ->assertJsonCount(0, 'data');
    }

    public function test_cod_chon_dung_giao_dich_pending_moi_nhat_khi_cung_created_at_va_khi_nguoc_id(): void
    {
        // Trường hợp 1: 2 payment pending có cùng created_at -> chỉ cập nhật payment có ID lớn hơn.
        $sameTime = now()->subHour()->startOfSecond();
        $sameTimeOrderId = $this->createOrder([
            'payment_method' => 'cod',
            'status' => 'shipping',
            'payments' => [
                ['status' => 'pending', 'created_at' => $sameTime],
                ['status' => 'pending', 'created_at' => $sameTime],
            ],
        ]);

        $sameTimeIds = DB::table('payments')
            ->where('order_id', $sameTimeOrderId)
            ->orderBy('id')
            ->pluck('id')
            ->all();

        $smallerId = (int) $sameTimeIds[0];
        $largerId = (int) $sameTimeIds[1];

        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$sameTimeOrderId}/status", ['status' => 'completed'])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'completed')
            ->assertJsonPath('data.payment_status', 'paid');

        $this->assertSame(1, DB::table('payments')->where('order_id', $sameTimeOrderId)->where('status', 'paid')->count());
        $largerPayment = DB::table('payments')->where('id', $largerId)->first();
        $smallerPayment = DB::table('payments')->where('id', $smallerId)->first();

        $this->assertSame('paid', $largerPayment->status);
        $this->assertNotNull($largerPayment->paid_at);
        $this->assertSame('pending', $smallerPayment->status);
        $this->assertNull($smallerPayment->paid_at);

        // Trường hợp 2: ID nhỏ hơn lại có created_at mới hơn -> chỉ cập nhật payment có created_at mới hơn.
        $newerTime = now()->subMinutes(10)->startOfSecond();
        $olderTime = now()->subHours(3)->startOfSecond();
        $reversedOrderId = $this->createOrder([
            'payment_method' => 'cod',
            'status' => 'shipping',
            'payments' => [
                ['status' => 'pending', 'created_at' => $newerTime], // ID nhỏ hơn, thời gian mới hơn
                ['status' => 'pending', 'created_at' => $olderTime], // ID lớn hơn, thời gian cũ hơn
            ],
        ]);

        $reversedIds = DB::table('payments')
            ->where('order_id', $reversedOrderId)
            ->orderBy('id')
            ->pluck('id')
            ->all();

        $smallerIdNewerTime = (int) $reversedIds[0];
        $largerIdOlderTime = (int) $reversedIds[1];

        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$reversedOrderId}/status", ['status' => 'completed'])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'completed')
            ->assertJsonPath('data.payment_status', 'paid');

        $this->assertSame(1, DB::table('payments')->where('order_id', $reversedOrderId)->where('status', 'paid')->count());
        $newerCreatedPayment = DB::table('payments')->where('id', $smallerIdNewerTime)->first();
        $olderCreatedPayment = DB::table('payments')->where('id', $largerIdOlderTime)->first();

        $this->assertSame('paid', $newerCreatedPayment->status);
        $this->assertNotNull($newerCreatedPayment->paid_at);
        $this->assertSame('pending', $olderCreatedPayment->status);
        $this->assertNull($olderCreatedPayment->paid_at);
    }

    public function test_validation_cap_nhat_trang_thai_thieu_hoac_sai_kieu_khong_lam_doi_du_lieu(): void
    {
        $orderId = $this->createOrder([
            'payment_method' => 'cod',
            'status' => 'pending',
            'payments' => [['status' => 'pending']],
        ]);

        // Thiếu status -> 422 với lỗi validation tiếng Việt.
        $missingResponse = $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$orderId}/status", []);

        $missingResponse->assertStatus(422)
            ->assertJsonValidationErrors(['status']);
        $this->assertStringContainsString('Vui lòng chọn trạng thái', (string) $missingResponse->json('errors.status.0'));

        // status không hợp lệ -> 422.
        $invalidResponse = $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$orderId}/status", ['status' => 'unknown']);

        $invalidResponse->assertStatus(422)
            ->assertJsonValidationErrors(['status']);
        $this->assertStringContainsString('không hợp lệ', (string) $invalidResponse->json('errors.status.0'));

        // status sai kiểu (mảng) -> 422 với thông báo tiếng Việt, không trả tiếng Anh mặc định.
        $arrayResponse = $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/orders/{$orderId}/status", ['status' => ['confirmed']]);

        $arrayResponse->assertStatus(422)
            ->assertJsonValidationErrors(['status']);
        $this->assertStringContainsString('chuỗi hợp lệ', (string) $arrayResponse->json('errors.status.0'));

        // Sau tất cả các request bị từ chối, đơn và payment giữ nguyên không thay đổi.
        $this->assertDatabaseHas('orders', ['id' => $orderId, 'status' => 'pending']);
        $payment = DB::table('payments')->where('order_id', $orderId)->first();
        $this->assertSame('pending', $payment->status);
        $this->assertNull($payment->paid_at);
    }

    /**
     * Hàm phụ tạo đơn hàng + 1 dòng sản phẩm + lịch sử thanh toán trong SQLite :memory:.
     *
     * @param  array<string, mixed>  $overrides
     */
    private function createOrder(array $overrides = []): int
    {
        $now = now();
        $quantity = (int) ($overrides['quantity'] ?? 1);
        $total = (float) ($overrides['total'] ?? (12500000 * $quantity));

        $orderPayload = [
            'user_id' => $overrides['user_id'] ?? $this->customer->id,
            'receiver_name' => $overrides['receiver_name'] ?? 'Nguyễn Văn An',
            'phone' => $overrides['phone'] ?? '0912345678',
            'address' => $overrides['address'] ?? '125 Lê Duẩn, Đà Nẵng',
            'note' => $overrides['note'] ?? null,
            'payment_method' => $overrides['payment_method'] ?? 'cod',
            'status' => $overrides['status'] ?? 'pending',
            'total' => $total,
            'created_at' => $overrides['created_at'] ?? $now,
            'updated_at' => $now,
        ];

        if (isset($overrides['id'])) {
            $orderPayload['id'] = (int) $overrides['id'];
            DB::table('orders')->insert($orderPayload);
            $orderId = (int) $overrides['id'];
        } else {
            $orderId = (int) DB::table('orders')->insertGetId($orderPayload);
        }

        DB::table('order_items')->insert([
            'order_id' => $orderId,
            'product_variant_id' => $this->variantId,
            'product_name' => 'Xe đạp đua Chevaux Toko',
            'size' => 'M',
            'color' => 'Bạc',
            'price' => 12500000,
            'quantity' => $quantity,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        $payments = $overrides['payments'] ?? [
            ['status' => 'pending'],
        ];

        foreach ($payments as $payment) {
            $createdAt = $payment['created_at'] ?? $now;
            DB::table('payments')->insert([
                'order_id' => $orderId,
                'stripe_session_id' => $payment['stripe_session_id'] ?? null,
                'payment_intent_id' => $payment['payment_intent_id'] ?? null,
                'amount' => $payment['amount'] ?? $total,
                'status' => $payment['status'] ?? 'pending',
                'paid_at' => !empty($payment['paid']) ? $createdAt : null,
                'created_at' => $createdAt,
                'updated_at' => $createdAt,
            ]);
        }

        return $orderId;
    }
}
