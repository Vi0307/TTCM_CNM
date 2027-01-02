<?php

// Kiểm thử API trang Tổng quan trên SQLite :memory:, không đụng cơ sở dữ liệu thật.

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class AdminDashboardTest extends TestCase
{
    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'database.default' => 'sqlite',
            'database.connections.sqlite.database' => ':memory:',
            'database.connections.sqlite.url' => null,
        ]);
        DB::purge('sqlite');
        DB::setDefaultConnection('sqlite');
        $this->assertSame(':memory:', DB::connection()->getDatabaseName());

        foreach ([
            '000001_create_users_and_auth_tables',
            '000002_create_catalog_tables',
            '000003_create_commerce_and_content_tables',
        ] as $file) {
            $this->artisan('migrate', ['--path' => "database/migrations/2026_01_01_$file.php"]);
        }

        $this->admin = User::forceCreate([
            'name' => 'Admin Tổng quan',
            'email' => 'dashboard-admin@example.test',
            'password' => bcrypt('secret123'),
            'role' => 'admin',
        ]);
    }

    private function createOrder(
        int $userId,
        string $method,
        string $status,
        int $total,
        string $createdAtUtc,
        string $receiver = 'Khách thử'
    ): int {
        return DB::table('orders')->insertGetId([
            'user_id' => $userId,
            'receiver_name' => $receiver,
            'phone' => '0901234567',
            'address' => 'Đà Nẵng',
            'payment_method' => $method,
            'status' => $status,
            'total' => $total,
            'created_at' => $createdAtUtc,
            'updated_at' => $createdAtUtc,
        ]);
    }

    private function createPayment(int $orderId, string $status, ?string $paidAtUtc, string $createdAtUtc = '2026-12-30 01:00:00'): void
    {
        $total = DB::table('orders')->where('id', $orderId)->value('total');
        DB::table('payments')->insert([
            'order_id' => $orderId,
            'amount' => $total,
            'status' => $status,
            'paid_at' => $paidAtUtc,
            'created_at' => $createdAtUtc,
            'updated_at' => $createdAtUtc,
        ]);
    }

    public function test_quyen_admin_va_kiem_tra_khoang_ngay_toi_da_92_ngay(): void
    {
        $url = '/api/admin/dashboard?from=2026-12-27&to=2027-01-02';

        // Chưa đăng nhập -> 401
        $this->getJson($url)->assertUnauthorized();

        // Người dùng thường -> 403
        $customer = User::forceCreate([
            'name' => 'Khách thường',
            'email' => 'customer@example.test',
            'password' => bcrypt('secret123'),
            'role' => 'user',
        ]);
        $this->actingAs($customer, 'sanctum')->getJson($url)->assertForbidden();

        // Admin bị khóa -> 403
        $this->admin->update(['is_locked' => true]);
        $this->actingAs($this->admin, 'sanctum')->getJson($url)->assertForbidden();
        $this->admin->update(['is_locked' => false]);

        // Sai thứ tự ngày / thiếu một đầu / sai định dạng -> 422 tiếng Việt
        $this->actingAs($this->admin, 'sanctum');
        $this->getJson('/api/admin/dashboard?from=2026-12-30&to=2026-12-29')
            ->assertUnprocessable()
            ->assertJsonPath('errors.to.0', 'Ngày kết thúc phải từ ngày bắt đầu trở đi.');

        $this->getJson('/api/admin/dashboard?from=2026-12-30')
            ->assertUnprocessable()
            ->assertJsonPath('errors.to.0', 'Vui lòng chọn đủ ngày bắt đầu và ngày kết thúc.');

        $this->getJson('/api/admin/dashboard?from=2026-02-30&to=2026-03-01')
            ->assertUnprocessable()
            ->assertJsonPath('errors.from.0', 'Ngày bắt đầu không hợp lệ.');

        // Đúng 92 ngày (2026-10-01 -> 2026-12-31 = 31 + 30 + 31 = 92 ngày) -> 200 OK
        $this->getJson('/api/admin/dashboard?from=2026-10-01&to=2026-12-31')
            ->assertOk()
            ->assertJsonCount(92, 'orders_series')
            ->assertJsonCount(92, 'revenue_series');

        // 93 ngày (2026-10-01 -> 2027-01-01) -> 422 chặn và gợi ý sang trang Báo cáo
        $this->getJson('/api/admin/dashboard?from=2026-10-01&to=2027-01-01')
            ->assertUnprocessable()
            ->assertJsonPath(
                'message',
                'Khoảng thời gian tối đa là 92 ngày. Vui lòng xem khoảng dài hơn tại trang Báo cáo.'
            )
            ->assertJsonPath(
                'errors.to.0',
                'Khoảng thời gian tối đa là 92 ngày. Vui lòng xem khoảng dài hơn tại trang Báo cáo.'
            );
    }

    public function test_doi_chieu_so_lieu_voi_trang_bao_cao_va_mui_gio_utc_cong_7(): void
    {
        $this->actingAs($this->admin, 'sanctum');

        // Danh mục, hãng, sản phẩm, ảnh và biến thể (gồm hết hàng, sắp hết, còn nhiều, và sản phẩm xóa mềm)
        $catId = DB::table('categories')->insertGetId(['name' => 'Xe đạp địa hình', 'slug' => 'mtb', 'type' => 'bicycle']);
        $brandId = DB::table('brands')->insertGetId(['name' => 'Giant', 'slug' => 'giant']);

        $prodA = DB::table('products')->insertGetId([
            'category_id' => $catId,
            'brand_id' => $brandId,
            'name' => 'Giant Talon 2',
            'slug' => 'giant-talon-2',
            'price' => 12000000,
            'is_active' => true,
        ]);
        $prodB = DB::table('products')->insertGetId([
            'category_id' => $catId,
            'brand_id' => $brandId,
            'name' => 'Giant Escape 3',
            'slug' => 'giant-escape-3',
            'price' => 8000000,
            'is_active' => true,
        ]);
        $prodDeleted = DB::table('products')->insertGetId([
            'category_id' => $catId,
            'brand_id' => $brandId,
            'name' => 'Xe đã xóa mềm',
            'slug' => 'xe-da-xoa',
            'price' => 5000000,
            'is_active' => false,
            'deleted_at' => '2026-12-30 05:00:00',
        ]);

        DB::table('product_images')->insert([
            ['product_id' => $prodA, 'url' => '/storage/products/talon-2-second.jpg', 'sort_order' => 2],
            ['product_id' => $prodA, 'url' => '/storage/products/talon-2-first.jpg', 'sort_order' => 1],
        ]);

        $varA1 = DB::table('product_variants')->insertGetId([
            'product_id' => $prodA, 'size' => 'M', 'color' => 'Đen', 'stock' => 0, 'is_active' => true,
        ]);
        $varA2 = DB::table('product_variants')->insertGetId([
            'product_id' => $prodA, 'size' => 'L', 'color' => 'Xanh', 'stock' => 3, 'is_active' => true,
        ]);
        $varB1 = DB::table('product_variants')->insertGetId([
            'product_id' => $prodB, 'size' => 'S', 'color' => 'Trắng', 'stock' => 5, 'is_active' => true,
        ]);
        DB::table('product_variants')->insert([
            ['product_id' => $prodB, 'size' => 'XL', 'color' => 'Xám', 'stock' => 12, 'is_active' => true],
            // Biến thể của sản phẩm đã xóa mềm không được tính vào tồn kho cảnh báo (khớp ReportController)
            ['product_id' => $prodDeleted, 'size' => 'M', 'color' => 'Đỏ', 'stock' => 0, 'is_active' => true],
        ]);

        // Người dùng: 1 admin (setUp), 1 khách vãng lai (loại), 1 khách cũ trước kỳ, 2 khách mới trong kỳ (UTC+7)
        DB::table('users')->insert([
            [
                'name' => 'Khách vãng lai',
                'email' => 'guest@velotech.local',
                'role' => 'user',
                'created_at' => '2026-12-30 02:00:00',
            ],
            [
                'name' => 'Khách cũ',
                'email' => 'old-customer@example.test',
                'role' => 'user',
                // 2026-12-28 16:59:59 UTC = 2026-12-28 23:59:59 VN -> trước kỳ 2026-12-29..2026-12-31
                'created_at' => '2026-12-28 16:59:59',
            ],
            [
                'name' => 'Khách mới 1',
                'email' => 'new1@example.test',
                'role' => 'user',
                // 2026-12-28 17:00:00 UTC = 2026-12-29 00:00:00 VN -> đúng đầu kỳ
                'created_at' => '2026-12-28 17:00:00',
            ],
            [
                'name' => 'Khách mới 2',
                'email' => 'new2@example.test',
                'role' => 'user',
                // 2026-12-31 16:59:59 UTC = 2026-12-31 23:59:59 VN -> đúng cuối kỳ
                'created_at' => '2026-12-31 16:59:59',
            ],
        ]);
        $custId = (int) DB::table('users')->where('email', 'new1@example.test')->value('id');

        // Kỳ kiểm thử: 2026-12-29 đến 2026-12-31 (3 ngày, ngày 2026-12-30 cố tình = 0đ doanh thu)
        // Đơn 1: Stripe, tạo trong kỳ (29/12 VN), có 2 lần paid (lần đầu 29/12 00:00 VN = 28/12 17:00 UTC, lần sau 31/12) -> chỉ tính 1 lần vào 29/12
        $o1 = $this->createOrder($custId, 'stripe', 'shipping', 24000000, '2026-12-28 17:05:00', 'Nguyễn A');
        $this->createPayment($o1, 'failed', null, '2026-12-28 17:05:00');
        $this->createPayment($o1, 'paid', '2026-12-28 17:06:00', '2026-12-28 17:06:00');
        $this->createPayment($o1, 'paid', '2026-12-31 02:00:00', '2026-12-31 02:00:00');
        DB::table('order_items')->insert([
            'order_id' => $o1, 'product_variant_id' => $varA1, 'product_name' => 'Giant Talon 2',
            'size' => 'M', 'color' => 'Đen', 'price' => 12000000, 'quantity' => 2,
        ]);

        // Đơn 2: COD hoàn thành, tạo trước kỳ nhưng thu tiền đúng 31/12 23:59:59 VN (= 31/12 16:59:59 UTC) -> tính doanh thu 31/12, KHÔNG tính vào số đơn đặt trong kỳ
        $o2 = $this->createOrder($custId, 'cod', 'completed', 8000000, '2026-12-20 03:00:00', 'Trần B');
        $this->createPayment($o2, 'paid', '2026-12-31 16:59:59', '2026-12-31 16:59:59');

        // Đơn 3: COD hoàn thành, thu tiền 01/01 00:00:00 VN (= 31/12 17:00:00 UTC) -> ngoài kỳ doanh thu
        $o3 = $this->createOrder($custId, 'cod', 'completed', 9000000, '2026-12-31 10:00:00', 'Lê C');
        $this->createPayment($o3, 'paid', '2026-12-31 17:00:00', '2026-12-31 17:00:00');
        DB::table('order_items')->insert([
            'order_id' => $o3, 'product_variant_id' => $varB1, 'product_name' => 'Giant Escape 3',
            'size' => 'S', 'color' => 'Trắng', 'price' => 8000000, 'quantity' => 3,
        ]);

        // Đơn 4: Đã hủy nhưng từng paid -> loại khỏi doanh thu và loại khỏi bán chạy, vẫn tính vào đơn theo trạng thái (cancelled)
        $o4 = $this->createOrder($custId, 'stripe', 'cancelled', 12000000, '2026-12-30 05:00:00', 'Phạm D');
        $this->createPayment($o4, 'paid', '2026-12-30 05:05:00', '2026-12-30 05:05:00');
        DB::table('order_items')->insert([
            'order_id' => $o4, 'product_variant_id' => $varA2, 'product_name' => 'Giant Talon 2',
            'size' => 'L', 'color' => 'Xanh', 'price' => 12000000, 'quantity' => 10,
        ]);

        // Đơn 5: Đã hoàn tiền (refunded) -> loại khỏi doanh thu
        $o5 = $this->createOrder($custId, 'stripe', 'completed', 15000000, '2026-12-30 06:00:00', 'Hoàng E');
        $this->createPayment($o5, 'paid', '2026-12-30 06:05:00', '2026-12-30 06:05:00');
        $this->createPayment($o5, 'refunded', null, '2026-12-30 07:00:00');

        // 6 đơn chờ xác nhận (1 đơn ngoài kỳ, 5 đơn trong kỳ) để kiểm tra pending_orders_current = 6 và latest_pending_orders = 5 mới nhất
        $this->createOrder($custId, 'cod', 'pending', 1000000, '2026-12-10 01:00:00', 'Chờ cũ');
        for ($i = 1; $i <= 5; $i++) {
            $pid = $this->createOrder($custId, 'cod', 'pending', 1000000 * $i, "2026-12-30 0{$i}:00:00", "Chờ {$i}");
            $this->createPayment($pid, 'pending', null, "2026-12-30 0{$i}:00:00");
        }

        $from = '2026-12-29';
        $to = '2026-12-31';

        $dash = $this->getJson("/api/admin/dashboard?from=$from&to=$to")->assertOk()->json();
        $repRevenue = $this->getJson("/api/admin/reports?tab=revenue&from=$from&to=$to")->assertOk()->json();
        $repOrders = $this->getJson("/api/admin/reports?tab=orders&from=$from&to=$to")->assertOk()->json();
        $repStockLow = $this->getJson('/api/admin/reports?tab=stock&status=low')->assertOk()->json();
        $repStockOut = $this->getJson('/api/admin/reports?tab=stock&status=out')->assertOk()->json();

        // Đối chiếu 100% doanh thu & COD/Stripe với ReportController
        $this->assertEquals((float) $repRevenue['summary']['amount'], (float) $dash['kpis']['revenue']['total']);
        $this->assertSame((int) $repRevenue['meta']['total'], (int) $dash['kpis']['revenue']['paid_orders_count']);
        $this->assertEquals((float) $repRevenue['summary']['cod'], (float) $dash['revenue_by_method']['cod']['amount']);
        $this->assertEquals((float) $repRevenue['summary']['stripe'], (float) $dash['revenue_by_method']['stripe']['amount']);
        $this->assertEquals(32000000.0, (float) $dash['kpis']['revenue']['total']);
        $this->assertSame(2, $dash['kpis']['revenue']['paid_orders_count']);

        // Chuỗi ngày phải bù đủ cả ngày 2026-12-30 có doanh thu 0
        $this->assertCount(3, $dash['revenue_series']);
        $this->assertSame('2026-12-29', $dash['revenue_series'][0]['day']);
        $this->assertEquals(24000000.0, (float) $dash['revenue_series'][0]['amount']);
        $this->assertSame('2026-12-30', $dash['revenue_series'][1]['day']);
        $this->assertEquals(0.0, (float) $dash['revenue_series'][1]['amount']);
        $this->assertSame('2026-12-31', $dash['revenue_series'][2]['day']);
        $this->assertEquals(8000000.0, (float) $dash['revenue_series'][2]['amount']);

        // Đối chiếu số đơn và từng trạng thái với ReportController tab=orders
        $this->assertSame((int) $repOrders['meta']['total'], (int) $dash['kpis']['orders_in_period']);
        foreach (['pending', 'confirmed', 'shipping', 'completed', 'cancelled'] as $st) {
            $this->assertSame((int) ($repOrders['summary']['counts'][$st] ?? 0), (int) $dash['orders_by_status'][$st]);
        }

        // Đơn chờ hiện tại toàn hệ thống = 6, danh sách mới nhất = 5 và đơn mới nhất đứng đầu ("Chờ 5")
        $this->assertSame(6, $dash['kpis']['pending_orders_current']);
        $this->assertCount(5, $dash['latest_pending_orders']);
        $this->assertSame('Chờ 5', $dash['latest_pending_orders'][0]['receiver_name']);

        // Khách hàng loại admin và guest@velotech.local: tổng 3 (old + new1 + new2), mới trong kỳ 2
        $this->assertSame(3, $dash['kpis']['customers']['total']);
        $this->assertSame(2, $dash['kpis']['customers']['new_in_period']);

        // Đối chiếu tồn kho với ReportController tab=stock
        $this->assertSame((int) $repStockLow['meta']['total'], (int) $dash['kpis']['stock_alerts_current']['low_stock_count']);
        $this->assertSame((int) $repStockOut['meta']['total'], (int) $dash['kpis']['stock_alerts_current']['out_of_stock_count']);
        $this->assertSame(2, $dash['kpis']['stock_alerts_current']['low_stock_count']);
        $this->assertSame(1, $dash['kpis']['stock_alerts_current']['out_of_stock_count']);
        $this->assertSame(0, $dash['low_stock_variants'][0]['stock']);

        // Top bán chạy: Giant Escape 3 (SL 3) đứng trước Giant Talon 2 (SL 2 vì đơn hủy SL 10 đã bị loại)
        $this->assertCount(2, $dash['top_products']);
        $this->assertSame('Giant Escape 3', $dash['top_products'][0]['product_name']);
        $this->assertSame(3, $dash['top_products'][0]['quantity_sold']);
        $this->assertSame('Giant Talon 2', $dash['top_products'][1]['product_name']);
        $this->assertSame(2, $dash['top_products'][1]['quantity_sold']);
        $this->assertSame('/storage/products/talon-2-first.jpg', $dash['top_products'][1]['image_url']);
        $this->assertSame(5, $dash['sales_by_category'][0]['quantity_sold']);
    }

    public function test_khong_tu_doi_ngay_trong_thanh_ky_mac_dinh(): void
    {
        $this->actingAs($this->admin, 'sanctum');
        $this->getJson('/api/admin/dashboard')->assertOk()->assertJsonCount(7, 'revenue_series');
        foreach (['from=', 'to=', 'from=&to=', 'to=2027-01-02'] as $query) {
            $this->getJson('/api/admin/dashboard?'.$query)->assertUnprocessable();
        }
    }

    public function test_moc_nua_dem_va_lan_thu_tien_dau_tien_nam_ngoai_ky(): void
    {
        $this->actingAs($this->admin, 'sanctum');
        $start = '2027-01-01 17:00:00';
        $before = '2027-01-01 16:59:59';
        $end = '2027-01-02 17:00:00';
        $cod = $this->createOrder($this->admin->id, 'cod', 'completed', 120000, $start);
        $this->createPayment($cod, 'paid', $start);
        $stripe = $this->createOrder($this->admin->id, 'stripe', 'shipping', 230000, $before);
        $this->createPayment($stripe, 'paid', $before);
        $this->createPayment($stripe, 'paid', $start);
        $next = $this->createOrder($this->admin->id, 'cod', 'completed', 450000, $end);
        $this->createPayment($next, 'paid', $end);
        $this->getJson('/api/admin/dashboard?from=2027-01-02&to=2027-01-02')->assertOk()
            ->assertJsonPath('kpis.orders_in_period', 1)
            ->assertJsonPath('kpis.revenue.total', 120000)
            ->assertJsonPath('revenue_series.0.orders_count', 1)
            ->assertJsonPath('revenue_by_method.cod.orders_count', 1)
            ->assertJsonPath('revenue_by_method.stripe.orders_count', 0);
    }

    public function test_cot_don_theo_ngay_va_so_sanh_hai_ky_lien_tiep_theo_gio_viet_nam(): void
    {
        $this->actingAs($this->admin, 'sanctum');
        $order = fn (string $date, string $status = 'completed', int $total = 100000) =>
            $this->createOrder($this->admin->id, 'cod', $status, $total, $date);

        // Kỳ trước 29–31/12, kỳ đang xem 01–03/01. Các mốc lưu trong database là UTC.
        $old = $order('2026-12-28 16:59:59');
        $this->createPayment($old, 'paid', '2026-12-28 16:59:59');
        $previous = $order('2026-12-28 17:00:00');
        $this->createPayment($previous, 'paid', '2026-12-31 16:59:59');
        $this->createPayment($previous, 'paid', '2026-12-31 17:00:00');
        $refund = $order('2026-12-31 16:59:59');
        $this->createPayment($refund, 'paid', '2026-12-31 16:59:59');
        $this->createPayment($refund, 'refunded', null);
        $first = $order('2026-12-31 17:00:00', 'completed', 75645);
        $this->createPayment($first, 'paid', '2026-12-31 17:00:00');
        $cancelled = $order('2027-01-01 10:00:00', 'cancelled');
        $this->createPayment($cancelled, 'paid', '2027-01-01 10:00:00');
        $order('2027-01-03 16:59:59', 'pending');
        $order('2027-01-03 17:00:00');

        $dash = $this->getJson('/api/admin/dashboard?from=2027-01-01&to=2027-01-03')->assertOk()
            ->assertJsonPath('previous_period.from', '2026-12-29')
            ->assertJsonPath('previous_period.to', '2026-12-31')
            ->assertJsonPath('previous_period.orders', 2)
            ->assertJsonPath('previous_period.revenue', 100000)
            ->assertJsonPath('previous_period.orders_change_pct', 50)
            ->assertJsonPath('previous_period.revenue_change_pct', -24.4)
            ->assertJsonPath('kpis.orders_in_period', 3)->json();
        $this->assertSame([
            ['day' => '2027-01-01', 'active' => 1, 'cancelled' => 1],
            ['day' => '2027-01-02', 'active' => 0, 'cancelled' => 0],
            ['day' => '2027-01-03', 'active' => 1, 'cancelled' => 0],
        ], $dash['orders_series']);
        $this->assertSame($dash['kpis']['orders_in_period'],
            array_sum(array_column($dash['orders_series'], 'active')) +
            array_sum(array_column($dash['orders_series'], 'cancelled')));

        $this->getJson('/api/admin/dashboard?from=2026-12-28&to=2026-12-28')->assertOk()
            ->assertJsonStructure(['previous_period' => ['orders_change_pct', 'revenue_change_pct']])
            ->assertJsonPath('previous_period.orders_change_pct', null)
            ->assertJsonPath('previous_period.revenue_change_pct', null);
    }

    public function test_top_nam_gop_phan_loai_giu_lich_su_hang_da_xoa_va_loc_ton_kho(): void
    {
        $this->actingAs($this->admin, 'sanctum');
        $brand = DB::table('brands')->insertGetId(['name' => 'TEST-Hãng', 'slug' => 'test-hang']);
        $order = $this->createOrder($this->admin->id, 'cod', 'confirmed', 500000, '2027-01-02 01:00:00');
        $products = [];
        foreach ([4, 7, 6, 5, 4, 4, 1] as $i => $qty) {
            $cat = DB::table('categories')->insertGetId(['name' => "TEST-Nhóm $i", 'slug' => "test-nhom-$i"]);
            $products[$i] = DB::table('products')->insertGetId([
                'name' => "TEST-Xe $i", 'slug' => "test-$i", 'price' => 10000,
                'category_id' => $cat, 'brand_id' => $brand,
                'deleted_at' => $i === 1 ? now() : null,
            ]);
            foreach ($i === 0 ? ['16', '17'] : ['16'] as $size) {
                $variant = DB::table('product_variants')->insertGetId([
                    'product_id' => $products[$i], 'stock' => $i === 1 ? 0 : 5,
                    'size' => $size, 'color' => 'Đỏ', 'is_active' => $size !== '17',
                ]);
                DB::table('order_items')->insert([
                    'order_id' => $order, 'product_variant_id' => $variant, 'quantity' => $qty,
                    'price' => $i === 5 ? 20000 : 10000, 'product_name' => "TEST-Cũ $i",
                ]);
            }
        }
        // Dòng của đơn hủy và đơn ngoài kỳ không được cộng vào nhóm bán chạy.
        foreach (['cancelled' => '2027-01-02 03:00:00', 'pending' => '2027-01-02 17:00:00'] as $status => $at) {
            DB::table('order_items')->insert([
                'order_id' => $this->createOrder($this->admin->id, 'cod', $status, 990000, $at),
                'product_variant_id' => $variant, 'quantity' => 99, 'price' => 10000, 'product_name' => 'TEST-Loại',
            ]);
        }
        $response = $this->getJson('/api/admin/dashboard?from=2027-01-02&to=2027-01-02')->assertOk()
            ->assertJsonPath('top_products.0.quantity_sold', 8)
            ->assertJsonPath('top_products.1.is_deleted', true)
            ->assertJsonPath('kpis.stock_alerts_current.out_of_stock_count', 0)
            ->assertJsonPath('kpis.stock_alerts_current.low_stock_count', 7)
            ->assertJsonCount(5, 'low_stock_variants')
            ->assertJsonPath('low_stock_variants.1.is_active', false);
        $groups = $response->json('sales_by_category');
        $this->assertSame([8, 7, 6, 5, 4, 5], array_column($groups, 'quantity_sold'));
        $this->assertSame('TEST-Nhóm 1', $groups[1]['name']);
        $this->assertSame('Khác', $groups[5]['name']);
        $this->assertSame(35, array_sum(array_column($groups, 'quantity_sold')));
        $this->assertSame(
            [$products[0], $products[1], $products[2], $products[3], $products[5]],
            array_column($response->json('top_products'), 'product_id')
        );
    }

    public function test_ky_rong_van_tra_du_khung_du_lieu_va_giu_so_hien_tai(): void
    {
        $this->actingAs($this->admin, 'sanctum');

        User::forceCreate([
            'name' => 'Khách hiện hữu',
            'email' => 'existing@example.test',
            'password' => bcrypt('secret123'),
            'role' => 'user',
            'created_at' => '2026-12-01 00:00:00',
        ]);

        $response = $this->getJson('/api/admin/dashboard?from=2026-11-01&to=2026-11-05')
            ->assertOk()
            ->assertJsonPath('kpis.revenue.total', 0)
            ->assertJsonPath('kpis.revenue.paid_orders_count', 0)
            ->assertJsonPath('kpis.orders_in_period', 0)
            ->assertJsonPath('kpis.pending_orders_current', 0)
            ->assertJsonPath('kpis.customers.total', 1)
            ->assertJsonPath('kpis.customers.new_in_period', 0)
            ->assertJsonPath('revenue_by_method.cod.amount', 0)
            ->assertJsonPath('revenue_by_method.stripe.amount', 0)
            ->assertJsonPath('orders_by_status.pending', 0)
            ->assertJsonPath('orders_by_status.completed', 0)
            ->assertJsonCount(5, 'revenue_series')
            ->assertJsonCount(0, 'sales_by_category')
            ->assertJsonCount(5, 'orders_series')
            ->assertJsonCount(0, 'top_products')
            ->assertJsonCount(0, 'low_stock_variants')
            ->assertJsonCount(0, 'latest_pending_orders');

        foreach ($response->json('revenue_series') as $dayRow) {
            $this->assertEquals(0.0, (float) $dayRow['amount']);
            $this->assertSame(0, $dayRow['orders_count']);
        }
    }
}
