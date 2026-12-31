<?php

// Kiểm tra sản phẩm trên trang khách khi ẩn và hiện lại danh mục. Chỉ dùng SQLite trong RAM.
namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class ProductCategoryVisibilityTest extends TestCase
{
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
        foreach (['000001_create_users_and_auth_tables', '000002_create_catalog_tables',
            '000003_create_commerce_and_content_tables'] as $file) {
            (require database_path("migrations/2026_01_01_$file.php"))->up();
        }

        $brand = DB::table('brands')->insertGetId(['name' => 'TEST-Hãng', 'slug' => 'test-hang']);
        foreach (['an' => false, 'hien' => true] as $slug => $active) {
            $category = DB::table('categories')->insertGetId([
                'name' => "TEST-$slug", 'slug' => "test-$slug", 'is_active' => $active,
            ]);
            DB::table('products')->insert([
                'name' => "TEST-Xe $slug", 'slug' => "test-xe-$slug", 'price' => 100000,
                'brand_id' => $brand, 'category_id' => $category, 'is_active' => true,
            ]);
        }
    }

    public function test_danh_muc_an_chan_ca_duong_dan_truc_tiep(): void
    {
        $this->getJson('/api/products/test-xe-an')->assertNotFound()
            ->assertJsonMissingPath('data.product');

        DB::table('categories')->where('slug', 'test-an')->update(['is_active' => true]);
        $this->getJson('/api/products/test-xe-an')->assertOk()
            ->assertJsonPath('data.product.name', 'TEST-Xe an');
    }

    public function test_san_pham_lien_quan_chi_hien_khi_danh_muc_dang_hien(): void
    {
        $this->getJson('/api/products/test-xe-hien')->assertOk()
            ->assertJsonPath('data.related_products', []);

        DB::table('categories')->where('slug', 'test-an')->update(['is_active' => true]);
        $this->getJson('/api/products/test-xe-hien')->assertOk()
            ->assertJsonPath('data.related_products.0.slug', 'test-xe-an');
    }
}
