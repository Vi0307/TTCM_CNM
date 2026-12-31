<?php

// Dữ liệu riêng trong bộ nhớ, không truy cập kho hay thanh toán thật.
namespace Tests\Feature;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class AdminReportTest extends TestCase
{
    private User $admin;
    private string $url = '/api/admin/reports?from=2026-12-30&to=2026-12-30';

    protected function setUp(): void
    {
        parent::setUp();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:',
            'database.connections.sqlite.url' => null]);
        DB::purge('sqlite');
        DB::setDefaultConnection('sqlite');
        $this->assertSame(':memory:', DB::connection()->getDatabaseName());
        foreach (['000001_create_users_and_auth_tables', '000002_create_catalog_tables',
            '000003_create_commerce_and_content_tables'] as $file) {
            $this->artisan('migrate', ['--path' => "database/migrations/2026_01_01_$file.php"]);
        }
        $this->admin = User::forceCreate(['name' => 'Admin', 'email' => 'reports@example.test',
            'password' => bcrypt('test'), 'role' => 'admin']);
    }

    private function order(string $method, string $status, int $total): int
    {
        return DB::table('orders')->insertGetId(['user_id' => $this->admin->id,
            'receiver_name' => 'Khách thử', 'phone' => '0900000000', 'address' => 'Đà Nẵng',
            'payment_method' => $method, 'status' => $status, 'total' => $total,
            'created_at' => '2026-12-29 10:00:00']);
    }

    private function payment(int $order, string $status, ?string $time): void
    {
        DB::table('payments')->insert(['order_id' => $order, 'amount' => DB::table('orders')->find($order)->total,
            'status' => $status, 'paid_at' => $time, 'created_at' => '2026-12-30 01:00:00']);
    }

    public function test_quyen_va_ngay_khong_hop_le(): void
    {
        $this->getJson($this->url)->assertUnauthorized();
        $this->admin->update(['role' => 'user']);
        $this->actingAs($this->admin, 'sanctum')->getJson($this->url)->assertForbidden();
        $this->admin->update(['role' => 'admin', 'is_locked' => true]);
        $this->getJson($this->url)->assertForbidden();
        $this->admin->update(['is_locked' => false]);
        $this->getJson('/api/admin/reports?from=2026-12-30&to=2026-12-29')->assertJsonValidationErrors('to');
        $this->getJson($this->url.'&tab=payments&status=completed')->assertJsonValidationErrors('status');
        $this->getJson($this->url)->assertOk()->assertJsonPath('summary.amount', 0);
    }

    public function test_bo_loc_sai_tra_loi_tieng_viet_ke_ca_khi_xuat_csv(): void
    {
        $this->actingAs($this->admin, 'sanctum');
        foreach ([
            ['tab=abc', 'tab', 'Loại báo cáo không hợp lệ.'],
            ['tab=payments&status=completed', 'status', 'Trạng thái không hợp lệ.'],
            ['method=abc', 'method', 'Phương thức thanh toán không hợp lệ.'],
            ['tab=stock&type=abc', 'type', 'Loại sản phẩm không hợp lệ.'],
            ['tab=stock&brand_id=-1', 'brand_id', 'Hãng không hợp lệ.'],
            ['tab=stock&category_id=abc', 'category_id', 'Danh mục không hợp lệ.'],
            ['format=xls', 'format', 'Định dạng xuất không hợp lệ.'],
            ['page=abc', 'page', 'Số trang phải là số nguyên từ 1 đến 1000000.'],
            ['page=0', 'page', 'Số trang phải là số nguyên từ 1 đến 1000000.'],
            ['page=1000001', 'page', 'Số trang phải là số nguyên từ 1 đến 1000000.'],
            ['search[]=abc', 'search', 'Từ khóa phải là chuỗi ký tự.'],
            ['search='.str_repeat('a', 101), 'search', 'Từ khóa không được quá 100 ký tự.'],
        ] as [$query, $field, $message]) {
            $this->getJson($this->url.'&'.$query)->assertUnprocessable()
                ->assertJsonPath("errors.$field.0", $message);
        }

        $this->getJson('/api/admin/reports?from=2026-02-30&to=abc&format=csv')
            ->assertUnprocessable()->assertJsonPath('message', 'Ngày bắt đầu không hợp lệ.')
            ->assertJsonPath('errors.to.0', 'Ngày kết thúc không hợp lệ.');
    }

    public function test_bon_file_csv_tach_dung_cot_va_giu_tieng_viet_trong_excel(): void
    {
        $this->actingAs($this->admin, 'sanctum');
        $name = 'TEST-Nguyễn, "Thảo"; Đà Nẵng';
        $id = $this->order('cod', 'completed', 123000);
        DB::table('orders')->where('id', $id)->update(['receiver_name' => $name]);
        $this->payment($id, 'paid', '2026-12-30 01:30:00');
        DB::table('categories')->insert(['name' => 'TEST-Xe', 'slug' => 'test-xe', 'type' => 'bicycle']);
        DB::table('brands')->insert(['name' => 'TEST-Hãng', 'slug' => 'test-hang']);
        DB::table('products')->insert(['name' => $name, 'slug' => 'test-xe', 'category_id' => 1,
            'brand_id' => 1, 'price' => 123000]);
        DB::table('product_variants')->insert(['product_id' => 1, 'size' => '16', 'color' => ' =1+1', 'stock' => 2]);

        foreach (['revenue' => 6, 'orders' => 6, 'payments' => 8, 'stock' => 9] as $tab => $columns) {
            $csv = $this->get("/api/admin/reports?tab=$tab&from=2026-12-29&to=2026-12-30&format=csv")
                ->assertOk()->streamedContent();
            $this->assertStringStartsWith("\xEF\xBB\xBF", $csv);
            [$header, $line] = explode("\n", substr($csv, 3));
            $this->assertCount($columns, str_getcsv($header, ';', '"', ''), $tab);
            $values = str_getcsv($line, ';', '"', '');
            $this->assertCount($columns, $values, $tab);
            $this->assertSame($name, $values[$tab === 'payments' ? 2 : 1]);
            if ($tab === 'stock') {
                $this->assertSame("' =1+1", $values[6]);
            }
        }
    }

    public function test_tien_thu_theo_gio_viet_nam_khong_trung_don_va_loc_giao_dich(): void
    {
        $this->actingAs($this->admin, 'sanctum');
        $stripe = $this->order('stripe', 'shipping', 120000);
        $this->payment($stripe, 'failed', null);
        $this->payment($stripe, 'paid', '2026-12-29 17:00:00');
        $this->payment($stripe, 'paid', '2026-12-30 03:00:00');
        $this->payment($stripe, 'paid', '2026-12-31 01:00:00');
        $this->payment($this->order('cod', 'completed', 50000), 'paid', '2026-12-30 16:59:59');
        $this->payment($this->order('cod', 'completed', 90000), 'paid', '2026-12-30 17:00:00');
        $this->payment($this->order('cod', 'pending', 100), 'pending', null);
        $this->payment($this->order('stripe', 'cancelled', 300), 'paid', '2026-12-30 12:00:00');
        $refund = $this->order('stripe', 'completed', 400);
        $this->payment($refund, 'paid', '2026-12-30 10:00:00');
        $this->payment($refund, 'refunded', null);
        $this->getJson($this->url)->assertOk()->assertJsonPath('meta.total', 2)
            ->assertJsonPath('summary.amount', 170000)->assertJsonPath('series.0.day', '2026-12-30')
            ->assertJsonPath('summary.cod', 50000)->assertJsonPath('summary.stripe', 120000);
        $this->getJson($this->url.'&method=cod')->assertJsonPath('summary.amount', 50000);
        $this->getJson($this->url.'&tab=orders')->assertJsonPath('meta.total', 0);
        $this->getJson($this->url.'&tab=payments&method=stripe&status=failed&search=%23'.$stripe)
            ->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.status', 'failed');
        $this->getJson('/api/admin/reports?from=2026-12-31&to=2026-12-31')
            ->assertJsonPath('summary.amount', 90000);
    }

    public function test_phan_trang_va_loc_ton_kho_theo_bien_the(): void
    {
        $this->actingAs($this->admin, 'sanctum');
        DB::table('categories')->insert(['name' => 'Xe', 'slug' => 'xe', 'type' => 'bicycle']);
        DB::table('brands')->insert(['name' => 'Test', 'slug' => 'test']);
        DB::table('products')->insert(['name' => 'Xe Test', 'slug' => 'test', 'category_id' => 1,
            'brand_id' => 1, 'price' => 1000]);
        foreach (range(0, 10) as $stock) {
            DB::table('product_variants')->insert(['product_id' => 1, 'size' => "M$stock", 'stock' => $stock]);
            $this->order('cod', 'confirmed', 1000);
        }
        $this->getJson('/api/admin/reports?tab=stock&page=2')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('summary.units', 55);
        $this->getJson('/api/admin/reports?tab=stock&status=low&search=Test')->assertJsonPath('meta.total', 5);
        $this->getJson('/api/admin/reports?tab=stock&status=out')->assertJsonPath('meta.total', 1);
        $this->getJson('/api/admin/reports?tab=orders&from=2026-12-29&to=2026-12-30&status=confirmed&page=2')
            ->assertJsonCount(1, 'data')->assertJsonPath('meta.total', 11)
            ->assertJsonPath('summary.counts.confirmed', 11);
        $orders = $this->get('/api/admin/reports?tab=orders&from=2026-12-29&to=2026-12-30&page=2&format=csv');
        $this->assertSame(12, substr_count($orders->assertOk()->streamedContent(), "\n"));
        $stock = '/api/admin/reports?tab=stock&brand_id=1&category_id=1&type=bicycle&status=low';
        $this->getJson($stock)->assertOk()->assertJsonPath('meta.total', 5)
            ->assertJsonPath('options.brands.0.name', 'Test')->assertJsonPath('options.categories.0.type', 'bicycle')
            ->assertJsonPath('data.0.brand', 'Test')->assertJsonPath('summary.units', 15);
        $this->getJson('/api/admin/reports?tab=stock&type=accessory')->assertJsonPath('meta.total', 0);
        $this->getJson('/api/admin/reports?tab=stock&brand_id=2')->assertJsonPath('meta.total', 0);
        $this->getJson('/api/admin/reports?tab=stock&category_id=2')->assertJsonPath('meta.total', 0);
        $this->assertSame(6, substr_count($this->get($stock.'&format=csv')->assertOk()->streamedContent(), "\n"));
    }

    public function test_xuat_csv_dung_bo_loc_khong_gioi_han_trang_va_chan_cong_thuc(): void
    {
        $this->getJson($this->url.'&format=csv')->assertUnauthorized();
        $this->actingAs($this->admin, 'sanctum');
        $id = $this->order('stripe', 'shipping', 123000);
        DB::table('orders')->where('id', $id)->update(['receiver_name' => '=1+1']);
        $this->payment($id, 'failed', null);
        $this->payment($id, 'paid', '2026-12-29 17:01:00');
        $this->payment($id, 'paid', '2026-12-30 01:30:00');
        $report = $this->get($this->url.'&format=csv')->assertOk()->assertDownload('bao-cao-revenue.csv');
        $csv = $report->streamedContent();
        $this->assertStringStartsWith("\xEF\xBB\xBF", $csv);
        $this->assertStringContainsString("'=1+1", $csv);
        $this->assertStringContainsString('30/12/2026 00:01', $csv);
        $this->assertSame(2, substr_count($csv, "\n"));
        $payments = $this->get($this->url.'&tab=payments&status=failed&format=csv')->assertOk()->streamedContent();
        $this->assertStringContainsString('Thanh toán thất bại', $payments);
        $this->assertSame(2, substr_count($payments, "\n"));
        $this->getJson($this->url.'&tab=stock&type=invalid')->assertJsonValidationErrors('type');
    }
}
