<?php

// Bộ test tự động cho API quản lý Sản phẩm, Biến thể và Ảnh của Admin.
// Ép chạy 100% trên SQLite :memory: nên tuyệt đối KHÔNG đụng tới dữ liệu PostgreSQL đang dùng.

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Brand;
use App\Models\Category;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class AdminProductApiTest extends TestCase
{
    private User $admin;
    private User $normalUser;
    private Category $bikeCategory;
    private Category $accessoryCategory;
    private Brand $brandMerida;
    private Brand $brandCalli;

    protected function setUp(): void
    {
        parent::setUp();

        // Ép kết nối DB về SQLite trong bộ nhớ (tránh biến môi trường Docker DB_CONNECTION=pgsql đè phpunit.xml).
        config([
            'database.default' => 'sqlite',
            'database.connections.sqlite.database' => ':memory:',
            'database.connections.sqlite.foreign_key_constraints' => true,
        ]);
        DB::purge('pgsql');
        DB::purge('sqlite');
        DB::setDefaultConnection('sqlite');

        $this->assertSame('sqlite', DB::getDefaultConnection());
        $this->assertSame(':memory:', config('database.connections.sqlite.database'));

        // Chạy 2 migration chuẩn tương thích SQLite; bảng carts/cart_items/orders/order_items tạo riêng bên dưới
        // vì migration commerce có câu ALTER TABLE ADD CONSTRAINT CHECK không hỗ trợ trên SQLite.
        $this->artisan('migrate', [
            '--path' => 'database/migrations/2026_01_01_000001_create_users_and_auth_tables.php',
        ]);
        $this->artisan('migrate', [
            '--path' => 'database/migrations/2026_01_01_000002_create_catalog_tables.php',
        ]);

        $this->createMinimalOrderAndCartTables();

        $this->admin = User::forceCreate([
            'name' => 'Admin Test',
            'email' => 'admin-product@test.local',
            'password' => bcrypt('password'),
            'role' => UserRole::Admin->value,
        ]);

        $this->normalUser = User::forceCreate([
            'name' => 'Khach Test',
            'email' => 'user-product@test.local',
            'password' => bcrypt('password'),
            'role' => UserRole::User->value,
        ]);

        $this->bikeCategory = Category::create([
            'name' => 'TEST-Xe tùy chọn',
            'slug' => 'test-xe-tuy-chon',
            'type' => Category::TYPE_BICYCLE,
            'is_active' => true,
        ]);

        $this->accessoryCategory = Category::create([
            'name' => 'Mũ bảo hiểm',
            'slug' => 'mu-bao-hiem',
            'type' => Category::TYPE_ACCESSORY,
            'is_active' => true,
        ]);

        $this->brandMerida = Brand::create(['name' => 'Merida', 'slug' => 'merida']);
        $this->brandCalli = Brand::create(['name' => 'Calli', 'slug' => 'calli']);
    }

    public function test_unauthenticated_and_non_admin_requests_are_blocked(): void
    {
        $this->getJson('/api/admin/products')->assertStatus(401);

        $this->actingAs($this->normalUser, 'sanctum')
            ->getJson('/api/admin/products')
            ->assertStatus(403);
    }

    public function test_product_filters_reject_bad_values_and_keep_zero_as_hidden(): void
    {
        $this->actingAs($this->admin, 'sanctum');
        $url = '/api/admin/products?';
        $this->getJson($url.'category_id=abc&brand_id=-1&is_active=abc&is_featured=2&page=-1&per_page=51')
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['category_id', 'brand_id', 'is_active', 'is_featured', 'page', 'per_page'])
            ->assertJsonPath('errors.category_id.0', 'Mã danh mục phải là số nguyên dương.')
            ->assertJsonPath('errors.per_page.0', 'Số sản phẩm mỗi trang phải là số nguyên từ 1 đến 50.');
        $this->getJson($url.'category_id[]=1&brand_id=0&page=1000001&per_page=0')
            ->assertUnprocessable()->assertJsonValidationErrors(['category_id', 'brand_id', 'page', 'per_page']);

        foreach ([0, 1] as $active) {
            DB::table('products')->insert([
                'name' => "TEST-$active", 'slug' => "test-$active", 'price' => 100000,
                'category_id' => $this->bikeCategory->id, 'brand_id' => $this->brandMerida->id,
                'is_active' => $active, 'is_featured' => !$active,
            ]);
        }
        $this->getJson($url.'is_active=0&is_featured=true')
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'TEST-0');
        $this->getJson($url.'is_active=&is_featured=')->assertOk()->assertJsonCount(2, 'data');
    }

    public function test_admin_can_create_bicycle_with_two_sizes_and_accessory_without_size_then_filter_and_paginate(): void
    {
        // 1. Tạo xe đạp có 2 size
        $bikeResponse = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/products', [
                'category_id' => $this->bikeCategory->id,
                'brand_id' => $this->brandMerida->id,
                'name' => 'Xe Đạp Đua Merida Scultura',
                'price' => 15000000,
                'sale_price' => 13500000,
                'description' => 'Xe đua khung nhôm nhẹ.',
                'terrain' => 'Đường trường',
                'specifications' => ['Khung' => 'Nhôm 6061', 'Phanh' => 'Đĩa cơ'],
                'is_featured' => true,
                'is_active' => true,
                'variants' => [
                    ['size' => 'S', 'color' => 'Đen', 'stock' => 4, 'min_height' => 155, 'max_height' => 165],
                    ['size' => 'M', 'color' => 'Đen', 'stock' => 6, 'min_height' => 165, 'max_height' => 175],
                ],
            ]);

        $bikeResponse
            ->assertStatus(201)
            ->assertJsonPath('data.slug', 'xe-dap-dua-merida-scultura')
            ->assertJsonPath('data.total_stock', 10)
            ->assertJsonPath('data.variants_count', 2)
            ->assertJsonPath('data.specifications.Khung', 'Nhôm 6061');

        // 2. Tạo phụ kiện không size, không màu -> phải lưu chuỗi rỗng "", không lưu null
        $accessoryResponse = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/products', [
                'category_id' => $this->accessoryCategory->id,
                'brand_id' => $this->brandCalli->id,
                'name' => 'Mũ Bảo Hiểm Thể Thao',
                'price' => 450000,
                'variants' => [
                    ['size' => null, 'color' => null, 'stock' => 12],
                ],
            ]);

        $accessoryResponse
            ->assertStatus(201)
            ->assertJsonPath('data.slug', 'mu-bao-hiem-the-thao')
            ->assertJsonPath('data.variants.0.size', '')
            ->assertJsonPath('data.variants.0.color', '')
            ->assertJsonPath('data.total_stock', 12);

        $accessoryId = $accessoryResponse->json('data.id');

        // 3. Danh sách: tìm theo tên, lọc danh mục & hãng, phân trang
        $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/products?per_page=1&page=1')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('meta.total', 2)
            ->assertJsonPath('meta.last_page', 2);

        $this->actingAs($this->admin, 'sanctum')
            ->getJson("/api/admin/products?category_id={$this->accessoryCategory->id}&brand_id={$this->brandCalli->id}&search=mũ")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $accessoryId);

        // 4. Chi tiết sản phẩm
        $this->actingAs($this->admin, 'sanctum')
            ->getJson("/api/admin/products/{$accessoryId}")
            ->assertOk()
            ->assertJsonPath('data.name', 'Mũ Bảo Hiểm Thể Thao')
            ->assertJsonPath('data.category.type', 'accessory');
    }

    public function test_validation_rules_for_prices_stock_variants_and_soft_deleted_slug(): void
    {
        // Thiếu biến thể (0 biến thể) -> 422
        $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/products', [
                'category_id' => $this->bikeCategory->id,
                'brand_id' => $this->brandMerida->id,
                'name' => 'Xe Không Biến Thể',
                'price' => 5000000,
                'variants' => [],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['variants']);

        // Giá âm, tồn kho âm -> 422
        $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/products', [
                'category_id' => $this->bikeCategory->id,
                'brand_id' => $this->brandMerida->id,
                'name' => 'Xe Giá Âm',
                'price' => -100,
                'variants' => [['size' => 'M', 'color' => 'Đen', 'stock' => -5]],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['price', 'variants.0.stock']);

        // Giá giảm >= giá gốc -> 422
        $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/products', [
                'category_id' => $this->bikeCategory->id,
                'brand_id' => $this->brandMerida->id,
                'name' => 'Xe Sai Giá Giảm',
                'price' => 5000000,
                'sale_price' => 5000000,
                'variants' => [['size' => 'M', 'color' => 'Đen', 'stock' => 2]],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['sale_price']);

        // Trùng cặp size + màu trong cùng 1 lần gửi -> 422
        $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/products', [
                'category_id' => $this->bikeCategory->id,
                'brand_id' => $this->brandMerida->id,
                'name' => 'Xe Trùng Biến Thể',
                'price' => 5000000,
                'variants' => [
                    ['size' => 'M', 'color' => 'Đen', 'stock' => 2],
                    ['size' => 'M', 'color' => 'Đen', 'stock' => 5],
                ],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['variants.1']);

        // Xóa mềm sản phẩm rồi tạo lại trùng slug -> phải chặn 422 (vì DB unique toàn bảng)
        $created = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/products', [
                'category_id' => $this->bikeCategory->id,
                'brand_id' => $this->brandMerida->id,
                'name' => 'Xe Xóa Mềm',
                'price' => 6000000,
                'variants' => [['size' => 'M', 'color' => 'Đen', 'stock' => 3, 'min_height' => 150, 'max_height' => 165]],
            ])
            ->assertStatus(201);

        $productId = $created->json('data.id');

        $this->actingAs($this->admin, 'sanctum')
            ->deleteJson("/api/admin/products/{$productId}")
            ->assertOk();

        $this->assertSoftDeleted('products', ['id' => $productId]);

        $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/products', [
                'category_id' => $this->bikeCategory->id,
                'brand_id' => $this->brandMerida->id,
                'name' => 'Xe Xóa Mềm',
                'price' => 6000000,
                'variants' => [['size' => 'M', 'color' => 'Đen', 'stock' => 3, 'min_height' => 150, 'max_height' => 165]],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['slug']);
    }

    public static function sizeCases(): array
    {
        // Gồm các size trong CatalogSeeder, hai đầu khoảng cho phép và ví dụ sai.
        return [
            ['xe-dap-dia-hinh', 'bicycle', ['13', '16', '17', '22'], ['', 'S', '12', '23', '16.5']],
            ['xe-dap-duong-pho', 'bicycle', ['40', '45', '46', '47', '48', '62'], ['39', '63', 'XXS']],
            ['xe-dap-dua', 'bicycle', ['40', '46', '48', '49', '51', '62', 'XXS', '3XS'], ['S', '39', '63']],
            ['xe-dap-gap', 'bicycle', ['14 inch', '16 inch', '20 inch'], ['', '16', '18 inch']],
            ['bo-khung', 'accessory', ['XS', 'S', 'M', 'L', 'XL'], ['', 'XXL', '42']],
            ['bo-phanh', 'accessory', [''], ['S']],
            ['bo-truyen-dong', 'accessory', [''], ['42']],
            ['ghi-dong', 'accessory', ['42cm', '44cm', '78cm', '380x100mm', '400x100mm', '400x110mm'], ['', '42', '0cm', '380x0mm']],
            ['test-xe-moi', 'bicycle', ['M', '15'], ['']],
            ['test-phu-kien-moi', 'accessory', ['', 'XL'], [str_repeat('X', 51)]],
        ];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('sizeCases')]
    public function test_sizes_follow_category_slug(string $slug, string $type, array $valid, array $invalid): void
    {
        $this->actingAs($this->admin, 'sanctum');
        $category = Category::create(['name' => 'TEST-Đổi tên', 'slug' => $slug, 'type' => $type]);
        $body = ['category_id' => $category->id, 'brand_id' => $this->brandMerida->id,
            'name' => 'TEST-Size', 'price' => 100000];
        $row = fn ($size) => ['size' => $size, 'color' => 'Đen', 'stock' => 1]
            + ($type === 'bicycle' ? ['min_height' => 150, 'max_height' => 170] : []);
        foreach ($invalid as $size) {
            $this->postJson('/api/admin/products', $body + ['variants' => [$row($size)]])
                ->assertUnprocessable()->assertJsonValidationErrors('variants.0.size');
        }
        $this->postJson('/api/admin/products', $body + ['variants' => array_map($row, $valid)])
            ->assertCreated()->assertJsonCount(count($valid), 'data.variants');
    }

    public function test_category_change_rechecks_sizes_even_when_variants_are_omitted(): void
    {
        $product = $this->createVersionedProduct();
        $category = Category::create(['name' => 'TEST-Gấp', 'slug' => 'xe-dap-gap', 'type' => 'bicycle']);
        $url = '/api/admin/products/'.$product['id'];
        $body = ['category_id' => $category->id, 'version' => $product['version']];
        $this->putJson($url, $body)->assertUnprocessable()->assertJsonValidationErrors('variants.0.size');
        $this->putJson($url, $body + ['variants' => $product['variants']])
            ->assertUnprocessable()->assertJsonValidationErrors('variants.0.size');
        $this->assertDatabaseHas('products', ['id' => $product['id'], 'category_id' => $this->bikeCategory->id]);
        $product['variants'][0]['size'] = '16 inch';
        $this->putJson($url, $body + ['variants' => $product['variants']])->assertOk();
    }

    public function test_invalid_existing_size_must_be_corrected_before_saving(): void
    {
        $product = $this->createVersionedProduct();
        $this->bikeCategory->update(['slug' => 'xe-dap-dia-hinh']);
        $url = '/api/admin/products/'.$product['id'];
        $form = $this->getJson($url)->json('data');
        $row = $form['variants'][0];
        $changes = ['description' => 'TEST-Mô tả', 'version' => $form['version']];
        $this->putJson($url, $changes + ['variants' => [$row]])
            ->assertUnprocessable()->assertJsonValidationErrors('variants.0.size');
        $this->putJson($url, $changes)->assertUnprocessable()->assertJsonValidationErrors('variants.0.size');
        $this->assertDatabaseHas('products', ['id' => $product['id'], 'description' => null]);
        $row['size'] = '17';
        $this->putJson($url, $changes + ['variants' => [$row]])->assertOk();
        $this->assertDatabaseHas('product_variants', ['id' => $row['id'], 'size' => '17', 'stock' => 10]);
    }

    public static function invalidSpecifications(): array
    {
        return [
            'thiếu tên' => [['  ' => 'Nhôm'], 'specifications.0.label'],
            'thiếu giá trị' => [['Khung' => null], 'specifications.0.value'],
            'chỉ có khoảng trắng' => [['Khung' => '   '], 'specifications.0.value'],
            'giá trị lồng nhau' => [['Phanh' => ['loại' => 'Đĩa']], 'specifications.0.value'],
            'giá trị đúng sai' => [['Khung' => true], 'specifications.0.value'],
            'danh sách không có tên' => [['Nhôm', 'Đĩa'], 'specifications.0.label'],
            'hai dòng giống hệt tên' => [[
                ['label' => 'Phanh', 'value' => 'Đĩa'], ['label' => 'Phanh', 'value' => 'Cơ'],
            ], 'specifications.1.label'],
            'dòng thiếu giá trị' => [[['label' => 'Khung']], 'specifications.0.value'],
            'dòng thiếu tên' => [[['value' => 'Thép']], 'specifications.0.label'],
            'tên chỉ có số' => [[['label' => '0', 'value' => 'Thép']], 'specifications.0.label'],
            'trùng khóa cũ khi thay gạch dưới bằng dấu cách' => [
                ['chat_lieu_khung' => 'Nhôm', 'Chat lieu khung' => 'Thép'], 'specifications.1.label',
            ],
            'trùng tên' => [['Chất liệu' => 'Nhôm', ' chất   LIỆU ' => 'Thép'], 'specifications.1.label'],
            'trùng tên hiển thị cũ' => [['chat_lieu_khung' => 'Nhôm', 'Chất liệu khung' => 'Thép'], 'specifications.1.label'],
            'trùng tên có chú thích' => [['reach' => '40', 'Độ vươn (Reach)' => '50'], 'specifications.1.label'],
        ];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('invalidSpecifications')]
    public function test_invalid_specifications_cannot_be_created_or_overwrite_a_product(array $specs, string $field): void
    {
        $product = $this->createVersionedProduct();
        $this->putJson('/api/admin/products/'.$product['id'], [
            'version' => $product['version'], 'specifications' => $specs, 'description' => 'TEST-Không được lưu',
        ])->assertUnprocessable()->assertJsonValidationErrors($field);
        $this->assertDatabaseHas('products', ['id' => $product['id'], 'description' => null]);
        $this->postJson('/api/admin/products', [
            'category_id' => $this->accessoryCategory->id, 'brand_id' => $this->brandMerida->id,
            'name' => 'TEST-Thông số', 'price' => 100000, 'variants' => [['stock' => 5]],
            'specifications' => $specs,
        ])->assertUnprocessable()->assertJsonValidationErrors($field);
        $this->assertDatabaseCount('products', 1);
    }

    public function test_specifications_keep_original_keys_and_zero_and_can_be_removed(): void
    {
        $product = $this->createVersionedProduct();
        $url = '/api/admin/products/'.$product['id'];
        $specs = [['label' => 'chat_lieu_khung', 'value' => 'Nhôm'], ['label' => ' Số   lần ', 'value' => '0']];
        $expected = ['chat_lieu_khung' => 'Nhôm', 'Số lần' => '0'];
        $this->putJson($url, ['version' => $product['version'], 'specifications' => $specs])
            ->assertOk()->assertJsonPath('data.specifications', $expected);
        $form = $this->getJson($url)->assertOk()
            ->assertJsonPath('data.specification_labels.chat_lieu_khung', 'Chất liệu khung')->json('data');
        $saved = $this->putJson($url, ['version' => $form['version'], 'is_featured' => true])
            ->assertOk()->assertJsonPath('data.specifications', $expected)->json('data');
        $this->putJson($url, ['version' => $saved['version'], 'specifications' => null])
            ->assertOk()->assertJsonPath('data.specifications', null);
    }

    public static function invalidAmounts(): array
    {
        return [
            'thiếu giá' => ['price', null],
            'giá bằng 0' => ['price', 0],
            'giá âm' => ['price', -1],
            'giá sai kiểu' => ['price', true],
            'giá vượt giới hạn' => ['price', '10000000000000'],
            'giá lẻ quá hai chữ số' => ['price', '12000.001'],
            'giá dạng số mũ' => ['price', '1e5'],
            'giá giảm bằng 0' => ['sale_price', '0.00'],
            'giá giảm âm' => ['sale_price', -10],
            'giá giảm quá lớn' => ['sale_price', '10000000000000'],
            'giá giảm lẻ quá hai chữ số' => ['sale_price', 0.009],
            'giá giảm bằng giá gốc' => ['sale_price', 10000],
            'giá giảm cao hơn giá gốc' => ['sale_price', 10001],
            'tồn kho trống' => ['stock', null],
            'tồn kho âm' => ['stock', -1],
            'tồn kho lẻ' => ['stock', 1.5],
            'tồn kho sai kiểu' => ['stock', true],
            'tồn kho vượt giới hạn' => ['stock', 2147483648],
        ];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('invalidAmounts')]
    public function test_invalid_amounts_are_blocked_on_create_and_update(string $field, mixed $value): void
    {
        $product = $this->createVersionedProduct();
        $body = [
            'category_id' => $this->bikeCategory->id, 'brand_id' => $this->brandMerida->id,
            'name' => 'TEST-Giá và kho', 'price' => 10000, 'variants' => $product['variants'],
        ];
        if ($field === 'stock') {
            $body['variants'][0]['stock'] = $value;
            $field = 'variants.0.stock';
        } else {
            $body[$field] = $value;
        }
        $this->putJson('/api/admin/products/'.$product['id'], ['version' => $product['version']] + $body)
            ->assertUnprocessable()->assertJsonValidationErrors($field);
        unset($body['variants'][0]['id']);
        $this->postJson('/api/admin/products', $body)->assertUnprocessable()->assertJsonValidationErrors($field);
        $this->assertDatabaseCount('products', 1);
        $this->assertDatabaseHas('product_variants', ['id' => $product['variants'][0]['id'], 'stock' => 10]);
    }

    public function test_amount_limits_and_partial_price_updates(): void
    {
        $product = $this->createVersionedProduct();
        $url = '/api/admin/products/'.$product['id'];
        $row = $product['variants'][0];
        $row['stock'] = 2147483647;
        $saved = $this->putJson($url, [
            'version' => $product['version'], 'price' => '9999999999999.99',
            'sale_price' => '9999999999999.98', 'variants' => [$row],
        ])->assertOk()->assertJsonPath('data.variants.0.stock', 2147483647)
            ->assertJsonPath('data.price', 9999999999999.99)
            ->assertJsonPath('data.sale_price', 9999999999999.98)->json('data');

        $this->putJson($url, ['version' => $saved['version'], 'price' => 100])
            ->assertUnprocessable()->assertJsonValidationErrors('sale_price');
        $row['stock'] = 0;
        $this->putJson($url, [
            'version' => $saved['version'], 'price' => '0.01', 'sale_price' => null, 'variants' => [$row],
        ])->assertOk()->assertJsonPath('data.price', 0.01)->assertJsonPath('data.sale_price', null)
            ->assertJsonPath('data.variants.0.stock', 0);
    }

    public function test_json_numbers_at_the_price_limit_keep_both_decimal_digits(): void
    {
        $product = $this->createVersionedProduct();
        $this->putJson('/api/admin/products/'.$product['id'], [
            'version' => $product['version'], 'price' => 9999999999999.99, 'sale_price' => 9999999999999.98,
        ])->assertOk()->assertJsonPath('data.price', 9999999999999.99)
            ->assertJsonPath('data.sale_price', 9999999999999.98);
    }

    public static function invalidBikeRows(): array
    {
        return [
            'size trống' => [['size' => ' '], 'size'],
            'màu trống' => [['color' => '  '], 'color'],
            'màu sai kiểu' => [['color' => ['Đen']], 'color'],
            'màu quá dài' => [['color' => str_repeat('Đ', 51)], 'color'],
            'ẩn vẫn phải có màu' => [['color' => null, 'is_active' => false], 'color'],
            'thiếu cả hai chiều cao' => [['min_height' => null, 'max_height' => null], 'min_height'],
            'thiếu từ' => [['min_height' => null], 'min_height'],
            'thiếu đến' => [['max_height' => null], 'max_height'],
            'dưới 100' => [['min_height' => 99], 'min_height'],
            'số âm' => [['min_height' => -1], 'min_height'],
            'trên 230' => [['max_height' => 231], 'max_height'],
            'số rất lớn' => [['max_height' => 9999999999], 'max_height'],
            'bằng nhau' => [['max_height' => 150], 'max_height'],
            'ngược' => [['max_height' => 149], 'max_height'],
            'số lẻ' => [['min_height' => 150.5], 'min_height'],
        ];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('invalidBikeRows')]
    public function test_bike_variant_constraints_on_create_and_update(array $changes, string $field): void
    {
        $product = $this->createVersionedProduct();
        $row = $changes + $product['variants'][0];
        $this->putJson('/api/admin/products/'.$product['id'], [
            'version' => $product['version'], 'variants' => [$row],
        ])->assertUnprocessable()->assertJsonValidationErrors("variants.0.$field");
        unset($row['id']);
        $this->postJson('/api/admin/products', [
            'category_id' => $this->bikeCategory->id, 'brand_id' => $this->brandMerida->id,
            'name' => 'TEST-Xe thiếu dữ liệu', 'price' => 10000, 'variants' => [$row],
        ])->assertUnprocessable()->assertJsonValidationErrors("variants.0.$field");
    }

    public function test_variant_pair_ignores_case_and_extra_spaces(): void
    {
        $product = $this->createVersionedProduct();
        $row = ['size' => 'S', 'color' => 'Đen đỏ', 'stock' => 1, 'min_height' => 100, 'max_height' => 230];
        foreach ([['size' => 's', 'color' => 'đen ĐỎ'], ['color' => ' Đen   đỏ ']] as $changes) {
            $this->putJson('/api/admin/products/'.$product['id'], [
                'version' => $product['version'], 'variants' => [$row, $changes + $row],
            ])->assertUnprocessable()->assertJsonValidationErrors('variants.1');
        }
    }

    public function test_bike_height_matches_across_colors_for_one_size(): void
    {
        $product = $this->createVersionedProduct();
        $row = ['size' => 'S', 'color' => 'Đen', 'stock' => 1, 'min_height' => 100, 'max_height' => 230];
        $second = ['size' => 's', 'color' => 'Đỏ'] + $row;
        $url = '/api/admin/products/'.$product['id'];
        foreach (['min_height', 'max_height'] as $field) {
            $this->putJson($url, ['version' => $product['version'], 'variants' => [$row, [$field => 160] + $second]])
                ->assertUnprocessable()->assertJsonValidationErrors("variants.1.$field");
        }
        $this->putJson($url, ['version' => $product['version'], 'variants' => [$row, $second]])->assertOk();
    }

    public function test_accessory_rejects_heights_even_on_category_only_update(): void
    {
        $product = $this->createVersionedProduct();
        $body = ['version' => $product['version'], 'category_id' => $this->accessoryCategory->id];
        $url = '/api/admin/products/'.$product['id'];
        $this->putJson($url, $body)->assertUnprocessable()->assertJsonValidationErrors('variants.0.min_height');
        $this->putJson($url, $body + ['variants' => [['stock' => 0, 'max_height' => 165]]])
            ->assertUnprocessable()->assertJsonValidationErrors('variants.0.max_height');
        $this->putJson($url, $body + ['variants' => [['stock' => 0]]])->assertOk();
    }

    public function test_variant_colors_are_distinct_nonempty_and_exclude_deleted_products(): void
    {
        $product = $this->createVersionedProduct();
        $this->postJson('/api/admin/products', [
            'category_id' => $this->accessoryCategory->id, 'brand_id' => $this->brandMerida->id,
            'name' => 'TEST-Màu phụ kiện', 'price' => 10000,
            'variants' => [['stock' => 1], ['stock' => 1, 'color' => ' Xám   đậm '],
                ['size' => 'M', 'stock' => 1, 'color' => 'xám đậm']],
        ])->assertCreated()->assertJsonPath('data.variants.1.color', 'Xám đậm');
        $this->getJson('/api/admin/products/colors')->assertOk()->assertJsonCount(2, 'data');
        $this->deleteJson('/api/admin/products/'.$product['id'])->assertOk();
        $this->getJson('/api/admin/products/colors')->assertOk()->assertExactJson(['data' => ['Xám đậm']]);
    }

    private function createVersionedProduct(): array
    {
        return $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/products', [
                'category_id' => $this->bikeCategory->id,
                'brand_id' => $this->brandMerida->id,
                'name' => 'TEST-Xe hai tab',
                'price' => 100000,
                'variants' => [
                    ['size' => '49', 'color' => 'Đen', 'stock' => 10, 'min_height' => 150, 'max_height' => 165],
                ],
            ])->assertCreated()->json('data');
    }

    public function test_stale_form_cannot_restore_stock_after_checkout(): void
    {
        $product = $this->createVersionedProduct();
        $url = '/api/admin/products/'.$product['id'];
        $form = $this->getJson($url)->assertOk()->json('data');
        $id = $form['variants'][0]['id'];
        // Chỉ trừ kho như khi khách mua hàng, giữ nguyên updated_at của cả hai bảng.
        DB::table('product_variants')->where('id', $id)->decrement('stock');

        $this->putJson($url, [
            'version' => $form['version'] ?? null,
            'description' => 'TEST-Không lưu',
            'variants' => $form['variants'],
        ])->assertStatus(409)->assertJsonStructure(['message']);
        $this->assertDatabaseHas('product_variants', ['id' => $id, 'stock' => 9]);
        $this->assertDatabaseHas('products', ['id' => $product['id'], 'description' => null]);
    }

    public function test_second_tab_must_reload_before_saving_over_a_new_price(): void
    {
        $product = $this->createVersionedProduct();
        $url = '/api/admin/products/'.$product['id'];
        $old = $this->getJson($url)->json('data.version');
        $new = $this->putJson($url, ['version' => $old, 'price' => 120000])
            ->assertOk()->json('data.version');

        $this->putJson($url, ['version' => $old, 'price' => 100000, 'description' => 'TEST-B'])
            ->assertStatus(409);
        $this->assertNotSame($old, $new);
        $this->getJson($url)->assertJsonPath('data.version', $new);
        $this->putJson($url, ['version' => $new, 'description' => 'TEST-B'])
            ->assertOk()->assertJsonPath('data.price', 120000)->assertJsonPath('data.description', 'TEST-B');
    }

    public function test_version_is_required_and_list_toggles_use_the_latest_version(): void
    {
        $product = $this->createVersionedProduct();
        $url = '/api/admin/products/'.$product['id'];
        $this->putJson($url, ['price' => 1])->assertUnprocessable()->assertJsonValidationErrors('version');
        $list = $this->getJson('/api/admin/products')->assertOk()->json('data.0');
        $this->assertSame($product['version'], $list['version']);
        $this->assertArrayNotHasKey('variants', $list);
        $new = $this->putJson($url, ['version' => $list['version'], 'is_featured' => true])
            ->assertOk()->json('data.version');
        $this->putJson($url, ['version' => $list['version'], 'is_active' => false])->assertStatus(409);
        $this->putJson($url, ['version' => $new, 'is_active' => false])
            ->assertOk()->assertJsonPath('data.is_featured', true)->assertJsonPath('data.is_active', false);
    }

    public function test_duplicate_variant_id_cannot_overwrite_a_row_twice(): void
    {
        $product = $this->createVersionedProduct();
        $url = '/api/admin/products/'.$product['id'];
        $variant = $product['variants'][0];
        $other = array_replace($variant, ['size' => '51', 'stock' => 1]);
        $this->putJson($url, ['version' => $product['version'] ?? null, 'variants' => [$variant, $other]])
            ->assertUnprocessable()->assertJsonValidationErrors('variants.1.id');
        $this->assertDatabaseHas('product_variants', ['id' => $variant['id'], 'size' => '49', 'stock' => 10]);
    }

    public function test_new_row_can_reuse_old_size_without_taking_the_edited_rows_id(): void
    {
        $product = $this->createVersionedProduct();
        $url = '/api/admin/products/'.$product['id'];
        $variant = $product['variants'][0];
        $other = array_replace($variant, ['size' => '51', 'stock' => 1]);
        unset($variant['id']);
        $this->putJson($url, ['version' => $product['version'], 'variants' => [$variant, $other]])
            ->assertOk()->assertJsonCount(2, 'data.variants');
        $this->assertDatabaseHas('product_variants', ['id' => $other['id'], 'size' => '51', 'stock' => 1]);
        $this->assertDatabaseHas('product_variants', ['product_id' => $product['id'], 'size' => '49', 'stock' => 10]);
    }

    public function test_changing_only_variant_color_invalidates_the_old_form(): void
    {
        $product = $this->createVersionedProduct();
        $url = '/api/admin/products/'.$product['id'];
        $variant = $product['variants'][0];
        DB::table('product_variants')->where('id', $variant['id'])->update(['color' => 'Đỏ']);
        $this->putJson($url, ['version' => $product['version'], 'variants' => [$variant]])
            ->assertStatus(409);
        $this->assertDatabaseHas('product_variants', ['id' => $variant['id'], 'color' => 'Đỏ', 'stock' => 10]);
    }

    public function test_variant_in_order_or_cart_is_hidden_not_deleted_and_reactivated_when_readded(): void
    {
        $createRes = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/products', [
                'category_id' => $this->bikeCategory->id,
                'brand_id' => $this->brandMerida->id,
                'name' => 'Xe Đua Test Biến Thể',
                'price' => 9000000,
                'variants' => [
                    ['size' => 'S', 'color' => 'Đen', 'stock' => 5, 'min_height' => 150, 'max_height' => 165],
                    ['size' => 'M', 'color' => 'Đỏ', 'stock' => 4, 'min_height' => 150, 'max_height' => 165],
                    ['size' => 'L', 'color' => 'Xanh', 'stock' => 3, 'min_height' => 150, 'max_height' => 165],
                ],
            ])
            ->assertStatus(201);

        $productId = $createRes->json('data.id');
        $variantS = $createRes->json('data.variants.0.id');
        $variantM = $createRes->json('data.variants.1.id');
        $variantL = $createRes->json('data.variants.2.id');

        // Gắn biến thể S vào đơn hàng (order_items) và biến thể M vào giỏ hàng (cart_items)
        $orderId = DB::table('orders')->insertGetId([
            'user_id' => $this->normalUser->id,
            'receiver_name' => 'Khách A',
            'phone' => '0901234567',
            'address' => 'Đà Nẵng',
            'payment_method' => 'cod',
            'status' => 'pending',
            'total' => 9000000,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        DB::table('order_items')->insert([
            'order_id' => $orderId,
            'product_variant_id' => $variantS,
            'product_name' => 'Xe Đua Test Biến Thể',
            'size' => 'S',
            'color' => 'Đen',
            'price' => 9000000,
            'quantity' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $cartId = DB::table('carts')->insertGetId([
            'user_id' => $this->normalUser->id,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        DB::table('cart_items')->insert([
            'cart_id' => $cartId,
            'product_variant_id' => $variantM,
            'quantity' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        // Gửi PUT bỏ hết S, M, L và chỉ giữ lại biến thể mới XL:
        // -> S (trong đơn) & M (trong giỏ) phải chuyển is_active = false, KHÔNG xóa;
        // -> L (chưa dùng ở đâu) bị xóa hẳn.
        // Size S đã có trong đơn nên sẽ chỉ bị ẩn. Màu mới vẫn phải khớp chiều cao của dòng đó.
        $this->putJson("/api/admin/products/{$productId}", [
            'version' => $createRes->json('data.version'),
            'variants' => [['size' => 'S', 'color' => 'Đỏ', 'stock' => 2, 'min_height' => 160, 'max_height' => 175]],
        ])->assertUnprocessable()->assertJsonValidationErrors('variants');

        $updateRes = $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/admin/products/{$productId}", [
                'version' => $createRes->json('data.version'),
                'variants' => [
                    ['size' => 'XL', 'color' => 'Trắng', 'stock' => 7, 'min_height' => 150, 'max_height' => 165],
                ],
            ]);

        $updateRes
            ->assertOk()
            ->assertJsonPath('data.total_stock', 7)
            ->assertJsonPath('data.variants_count', 1);

        $this->assertDatabaseHas('product_variants', ['id' => $variantS, 'is_active' => false]);
        $this->assertDatabaseHas('product_variants', ['id' => $variantM, 'is_active' => false]);
        $this->assertDatabaseHas('cart_items', ['product_variant_id' => $variantM]);
        $this->assertDatabaseMissing('product_variants', ['id' => $variantL]);

        // Thêm lại size S + màu Đen (không truyền id) -> phải bật lại chính biến thể S cũ (is_active = true), không tạo bản trùng
        $reactivateRes = $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/admin/products/{$productId}", [
                'version' => $updateRes->json('data.version'),
                'variants' => [
                    ['size' => 'XL', 'color' => 'Trắng', 'stock' => 7, 'min_height' => 150, 'max_height' => 165],
                    ['size' => 'S', 'color' => 'Đen', 'stock' => 9, 'min_height' => 150, 'max_height' => 165],
                ],
            ]);

        $reactivateRes
            ->assertOk()
            ->assertJsonPath('data.total_stock', 16)
            ->assertJsonPath('meta.reactivated_variant_ids.0', $variantS);

        $this->assertDatabaseHas('product_variants', [
            'id' => $variantS,
            'stock' => 9,
            'is_active' => true,
        ]);

        // Bật/tắt nhanh nổi bật và ẩn/hiện không gửi variants -> vẫn giữ nguyên biến thể
        $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/admin/products/{$productId}", [
                'version' => $reactivateRes->json('data.version'),
                'is_featured' => true,
                'is_active' => false,
            ])
            ->assertOk()
            ->assertJsonPath('data.is_featured', true)
            ->assertJsonPath('data.is_active', false)
            ->assertJsonPath('data.total_stock', 16);
    }

    public function test_image_color_uploads_follow_each_color_and_keep_common_images(): void
    {
        Storage::fake('public');
        $product = $this->createVersionedProduct();
        $id = $product['id'];
        DB::table('product_variants')->where('product_id', $id)->update(['color' => 'Xám đậm']);
        $response = $this->post("/api/admin/products/$id/images", [
            'images' => [$this->makeFakePngFile('TEST-a.png'), $this->makeFakePngFile('TEST-b.png')],
            'colors' => [' XÁM   đậm ', null],
        ], ['Accept' => 'application/json'])->assertCreated()->assertJsonCount(2, 'data');
        $urls = array_column($response->json('data'), 'url');
        $this->assertMatchesRegularExpression("~^/storage/products/$id/[a-zA-Z0-9]+-xam-dam\.png$~", $urls[0]);
        $this->assertMatchesRegularExpression("~^/storage/products/$id/[a-zA-Z0-9]+\.png$~", $urls[1]);
        foreach ($urls as $url) {
            Storage::disk('public')->assertExists(substr($url, 9));
        }
    }

    public function test_image_color_rename_preserves_file_id_order_and_can_clear_color(): void
    {
        Storage::fake('public');
        $product = $this->createVersionedProduct();
        $id = $product['id'];
        $image = $this->post("/api/admin/products/$id/images", [
            'image' => $this->makeFakePngFile('TEST-xe.png'),
        ])->assertCreated()->json('data.0');
        $url = '/api/admin/images/'.$image['id'].'/color';
        $disk = Storage::disk('public');
        $old = substr($image['url'], 9);
        $content = $disk->get($old);
        $this->patchJson($url, ['color' => 'Đỏ'])->assertUnprocessable()->assertJsonValidationErrors('color');
        $disk->assertExists($old);
        $colored = $this->patchJson($url, ['color' => 'Đen'])->assertOk()
            ->assertJsonPath('data.id', $image['id'])->assertJsonPath('data.sort_order', 1)->json('data.url');
        $this->assertStringEndsWith('-den.png', $colored);
        $disk->assertMissing($old);
        $this->assertSame($content, $disk->get(substr($colored, 9)));
        $common = $this->patchJson($url, ['color' => null])->assertOk()->json('data.url');
        $this->assertMatchesRegularExpression("~^/storage/products/$id/[a-zA-Z0-9]+\.png$~", $common);
        $disk->assertMissing(substr($colored, 9));
        $this->assertSame($content, $disk->get(substr($common, 9)));
        $this->assertDatabaseHas('product_images', ['id' => $image['id'], 'url' => $common]);
        $this->deleteJson('/api/admin/images/'.$image['id'])->assertOk();
        $disk->assertMissing(substr($common, 9));
    }

    public function test_image_color_invalid_batch_does_not_save_partial_files(): void
    {
        Storage::fake('public');
        $product = $this->createVersionedProduct();
        $url = '/api/admin/products/'.$product['id'].'/images';
        $files = [$this->makeFakePngFile('TEST-a.png'), $this->makeFakePngFile('TEST-b.png')];
        foreach ([['Đen', 'Xám'], ['Đen']] as $colors) {
            $this->post($url, ['images' => $files, 'colors' => $colors], ['Accept' => 'application/json'])
                ->assertUnprocessable();
        }
        $this->post($url, ['image' => $files[0], 'color' => 'Đỏ'], ['Accept' => 'application/json'])
            ->assertUnprocessable()->assertJsonValidationErrors('color');
        $this->assertDatabaseCount('product_images', 0);
        $this->assertSame([], Storage::disk('public')->allFiles());
    }

    public function test_image_color_slug_is_unambiguous_and_matches_vietnamese_punctuation(): void
    {
        Storage::fake('public');
        $product = $this->createVersionedProduct();
        $id = $product['id'];
        $url = "/api/admin/products/$id/images";
        $file = $this->makeFakePngFile('TEST-a.png');
        $color = 'Đỏ & Xanh nhạt';
        $row = ['product_id' => $id, 'color' => $color, 'size' => '49', 'stock' => 1,
            'min_height' => 150, 'max_height' => 165];
        DB::table('product_variants')->insert($row);
        $upload = $this->post($url, ['image' => $file, 'color' => $color], ['Accept' => 'application/json'])
            ->assertCreated()->json('data.0');
        $this->assertStringEndsWith('-do-xanh-nhat.png', $upload['url']);
        DB::table('product_variants')->insert(['color' => 'Do Xanh nhat'] + $row);
        $this->post($url, ['image' => $file, 'color' => $color], ['Accept' => 'application/json'])
            ->assertUnprocessable()->assertJsonValidationErrors('color');
        $this->patchJson('/api/admin/images/'.$upload['id'].'/color', [])
            ->assertUnprocessable()->assertJsonValidationErrors('color');
        $this->assertDatabaseCount('product_images', 1);
    }

    public function test_image_color_restores_file_if_updating_url_fails(): void
    {
        Storage::fake('public');
        $product = $this->createVersionedProduct();
        $image = $this->post('/api/admin/products/'.$product['id'].'/images', [
            'image' => $this->makeFakePngFile('TEST-rollback.png'),
        ])->assertCreated()->json('data.0');
        ProductImage::updating(function () {
            throw new \RuntimeException('TEST-Lỗi ghi URL');
        });
        $this->withoutExceptionHandling();
        try {
            $this->patchJson('/api/admin/images/'.$image['id'].'/color', ['color' => 'Đen']);
            $this->fail('Phải báo lỗi khi không cập nhật được URL.');
        } catch (\RuntimeException $error) {
            $this->assertSame('TEST-Lỗi ghi URL', $error->getMessage());
        }
        $this->assertSame([substr($image['url'], 9)], Storage::disk('public')->allFiles());
        $this->assertDatabaseHas('product_images', ['id' => $image['id'], 'url' => $image['url']]);
    }

    public function test_image_color_cannot_rename_seed_external_missing_or_other_product_files(): void
    {
        Storage::fake('public');
        $product = $this->createVersionedProduct();
        $id = $product['id'];
        $other = 'products/999/TEST.png';
        Storage::disk('public')->put($other, 'TEST');
        foreach (['/images/TEST.png', 'https://example.com/TEST.png', "/storage/$other",
            "/storage/products/$id/TEST.png"] as $index => $url) {
            $image = ProductImage::create(['product_id' => $id, 'url' => $url, 'sort_order' => $index + 1]);
            $this->patchJson("/api/admin/images/{$image->id}/color", ['color' => 'Đen'])
                ->assertUnprocessable()->assertJsonValidationErrors('color');
            $this->assertSame($url, $image->fresh()->url);
        }
        Storage::disk('public')->assertExists($other);
    }

    public function test_admin_can_upload_multiple_images_reorder_and_delete_external_or_uploaded_images(): void
    {
        Storage::fake('public');

        $product = Product::create([
            'category_id' => $this->bikeCategory->id,
            'brand_id' => $this->brandMerida->id,
            'name' => 'Xe Quản Lý Ảnh',
            'slug' => 'xe-quan-ly-anh',
            'price' => 8000000,
            'is_active' => true,
        ]);

        // 1 ảnh link ngoài có sẵn (như dữ liệu mẫu CatalogSeeder)
        $externalImage = ProductImage::create([
            'product_id' => $product->id,
            'url' => 'https://example.com/bike-sample.jpg',
            'sort_order' => 1,
        ]);

        // Tải nhiều ảnh cùng lúc (2 ảnh PNG hợp lệ)
        $uploadRes = $this->actingAs($this->admin, 'sanctum')
            ->post("/api/admin/products/{$product->id}/images", [
                'images' => [
                    $this->makeFakePngFile('img-1.png'),
                    $this->makeFakePngFile('img-2.png'),
                ],
            ], ['Accept' => 'application/json']);

        $uploadRes
            ->assertStatus(201)
            ->assertJsonCount(2, 'data')
            ->assertJsonCount(3, 'images')
            ->assertJsonPath('images.0.url', 'https://example.com/bike-sample.jpg')
            ->assertJsonPath('images.1.sort_order', 2)
            ->assertJsonPath('images.2.sort_order', 3);

        $uploadedImg1 = $uploadRes->json('data.0');
        $uploadedImg2 = $uploadRes->json('data.1');
        Storage::disk('public')->assertExists(substr($uploadedImg1['url'], strlen('/storage/')));
        Storage::disk('public')->assertExists(substr($uploadedImg2['url'], strlen('/storage/')));

        // Chặn file không phải ảnh và file vượt quá 2MB
        $this->actingAs($this->admin, 'sanctum')
            ->post("/api/admin/products/{$product->id}/images", [
                'image' => UploadedFile::fake()->createWithContent('doc.txt', 'not image'),
            ], ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['image']);

        // Đổi thứ tự ảnh: đưa ảnh tải lên số 2 lên đầu (sort_order = 1)
        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/admin/products/{$product->id}/images", [
                'image_ids' => [$uploadedImg2['id'], $externalImage->id, $uploadedImg1['id']],
            ])
            ->assertOk()
            ->assertJsonPath('data.0.id', $uploadedImg2['id'])
            ->assertJsonPath('data.0.sort_order', 1)
            ->assertJsonPath('data.1.id', $externalImage->id)
            ->assertJsonPath('data.1.sort_order', 2);

        // Xóa ảnh tải lên -> xóa luôn file vật lý trên disk public
        $this->actingAs($this->admin, 'sanctum')
            ->deleteJson("/api/admin/images/{$uploadedImg1['id']}")
            ->assertOk();

        Storage::disk('public')->assertMissing(substr($uploadedImg1['url'], strlen('/storage/')));

        // Xóa ảnh link ngoài -> chỉ xóa dòng DB, không lỗi
        $this->actingAs($this->admin, 'sanctum')
            ->deleteJson("/api/admin/images/{$externalImage->id}")
            ->assertOk();

        $this->assertDatabaseMissing('product_images', ['id' => $externalImage->id]);
        $this->assertDatabaseHas('product_images', [
            'id' => $uploadedImg2['id'],
            'sort_order' => 1,
        ]);
    }

    private function createMinimalOrderAndCartTables(): void
    {
        Schema::create('carts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained('users')->cascadeOnDelete();
            $table->timestamps();
        });

        Schema::create('cart_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('cart_id')->constrained('carts')->cascadeOnDelete();
            $table->foreignId('product_variant_id')->constrained('product_variants')->cascadeOnDelete();
            $table->integer('quantity')->default(1);
            $table->timestamps();
        });

        Schema::create('orders', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->restrictOnDelete();
            $table->string('receiver_name');
            $table->string('phone', 30);
            $table->text('address');
            $table->text('note')->nullable();
            $table->string('payment_method', 20);
            $table->string('status', 20)->default('pending');
            $table->decimal('total', 15, 2);
            $table->timestamps();
        });

        Schema::create('order_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_id')->constrained('orders')->cascadeOnDelete();
            $table->foreignId('product_variant_id')->constrained('product_variants')->restrictOnDelete();
            $table->string('product_name');
            $table->string('size', 50)->default('');
            $table->string('color', 50)->default('');
            $table->decimal('price', 15, 2);
            $table->integer('quantity');
            $table->timestamps();
        });
    }

    private function makeFakePngFile(string $filename): UploadedFile
    {
        $pngBinary = base64_decode(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
        );

        return UploadedFile::fake()->createWithContent($filename, $pngBinary);
    }
}
