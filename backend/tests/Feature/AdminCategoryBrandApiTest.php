<?php

// Bộ test tự động cho API quản lý Danh mục và Thương hiệu của Admin.
// Chạy hoàn toàn trên SQLite :memory: (cấu hình trong phpunit.xml) nên KHÔNG đụng tới dữ liệu PostgreSQL thật.

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Brand;
use App\Models\Category;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class AdminCategoryBrandApiTest extends TestCase
{
    private User $admin;
    private User $normalUser;

    protected function setUp(): void
    {
        parent::setUp();

        // Ép kết nối DB về SQLite trong bộ nhớ (vì container Docker có sẵn biến môi trường DB_CONNECTION=pgsql
        // đè lên phpunit.xml), đảm bảo chạy test tuyệt đối không bao giờ đụng tới dữ liệu PostgreSQL thật.
        config([
            'database.default' => 'sqlite',
            'database.connections.sqlite.database' => ':memory:',
            'database.connections.sqlite.foreign_key_constraints' => true,
        ]);
        DB::purge('pgsql');
        DB::purge('sqlite');
        DB::setDefaultConnection('sqlite');

        // Khẳng định lại kết nối trước khi chạy migration để chắc chắn 100% không chạm PostgreSQL.
        $this->assertSame('sqlite', DB::getDefaultConnection());
        $this->assertSame(':memory:', config('database.connections.sqlite.database'));

        // Chỉ chạy 2 migration users và catalog vì các migration chatbot dùng lệnh pgvector riêng của PostgreSQL.
        $this->artisan('migrate', [
            '--path' => 'database/migrations/2026_01_01_000001_create_users_and_auth_tables.php',
        ]);
        $this->artisan('migrate', [
            '--path' => 'database/migrations/2026_01_01_000002_create_catalog_tables.php',
        ]);

        // Tạo trực tiếp tài khoản test trong bộ nhớ (không sửa User.php của Hải).
        $this->admin = User::forceCreate([
            'name' => 'Admin Test',
            'email' => 'admin@test.local',
            'password' => bcrypt('password'),
            'role' => UserRole::Admin->value,
        ]);

        $this->normalUser = User::forceCreate([
            'name' => 'Khach Test',
            'email' => 'user@test.local',
            'password' => bcrypt('password'),
            'role' => UserRole::User->value,
        ]);
    }

    public function test_unauthenticated_and_non_admin_requests_are_blocked(): void
    {
        $this->getJson('/api/admin/categories')->assertStatus(401);
        $this->getJson('/api/admin/brands')->assertStatus(401);

        $this->actingAs($this->normalUser, 'sanctum')
            ->getJson('/api/admin/categories')
            ->assertStatus(403);

        $this->actingAs($this->normalUser, 'sanctum')
            ->postJson('/api/admin/brands', ['name' => 'Giant'])
            ->assertStatus(403);
    }

    public static function catalogLists(): array
    {
        return [['categories'], ['brands'], ['products']];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('catalogLists')]
    public function test_catalog_search_treats_special_characters_literally(string $table): void
    {
        $this->actingAs($this->admin, 'sanctum');
        foreach (['TEST-50%_!', 'TEST-500'] as $i => $name) {
            $row = ['name' => $name, 'slug' => "test-slug-$i"];
            $category = DB::table('categories')->insertGetId($row);
            $brand = DB::table('brands')->insertGetId($row);
            DB::table('products')->insert($row + [
                'category_id' => $category, 'brand_id' => $brand, 'price' => 100000,
            ]);
        }
        foreach (['%', '_', '!', '50%_!', 'SLUG-0'] as $term) {
            $this->getJson("/api/admin/{$table}?search=".rawurlencode($term))
                ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'TEST-50%_!');
        }
        $this->getJson("/api/admin/{$table}?search=")->assertOk()->assertJsonCount(2, 'data');
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('catalogLists')]
    public function test_catalog_rejects_invalid_search(string $table): void
    {
        $this->actingAs($this->admin, 'sanctum');
        foreach (['search[]=x', 'search='.str_repeat('a', 256)] as $query) {
            $this->getJson("/api/admin/{$table}?{$query}")
                ->assertUnprocessable()->assertJsonValidationErrors('search');
        }
    }

    public function test_category_validates_filters_and_keeps_zero_as_hidden(): void
    {
        $this->actingAs($this->admin, 'sanctum');
        $this->getJson('/api/admin/categories?type=wrong&is_active=abc')
            ->assertUnprocessable()->assertJsonValidationErrors(['type', 'is_active']);
        foreach ([0, 1] as $active) {
            Category::create(['name' => "TEST-$active", 'slug' => "test-$active",
                'type' => 'bicycle', 'is_active' => $active]);
        }
        $this->getJson('/api/admin/categories?type=bicycle&is_active=0')
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'TEST-0');
        $this->getJson('/api/admin/categories?is_active=')->assertOk()->assertJsonCount(2, 'data');
    }

    public function test_admin_can_crud_category_with_auto_slug_and_active_toggle(): void
    {
        // Thêm danh mục "Mũ bảo hiểm" là phụ kiện -> tự tạo slug tiếng Việt
        $createResponse = $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/categories', [
                'name' => 'Mũ bảo hiểm',
                'type' => 'accessory',
            ]);

        $createResponse
            ->assertStatus(201)
            ->assertJsonPath('data.name', 'Mũ bảo hiểm')
            ->assertJsonPath('data.slug', 'mu-bao-hiem')
            ->assertJsonPath('data.type', 'accessory')
            ->assertJsonPath('data.is_active', true);

        $categoryId = $createResponse->json('data.id');

        // Xem danh sách có lọc theo loại và từ khóa
        $this->actingAs($this->admin, 'sanctum')
            ->getJson('/api/admin/categories?type=accessory&search=mũ')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.slug', 'mu-bao-hiem');

        // Đổi tên và ẩn danh mục vẫn giữ đường dẫn ban đầu.
        $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/admin/categories/{$categoryId}", [
                'name' => 'Mũ bảo hiểm thể thao',
                'type' => 'accessory',
                'is_active' => false,
            ])
            ->assertOk()
            ->assertJsonPath('data.name', 'Mũ bảo hiểm thể thao')
            ->assertJsonPath('data.slug', 'mu-bao-hiem')
            ->assertJsonPath('data.is_active', false);

        // Xóa khi chưa có sản phẩm
        $this->actingAs($this->admin, 'sanctum')
            ->deleteJson("/api/admin/categories/{$categoryId}")
            ->assertOk();

        $this->assertDatabaseMissing('categories', ['id' => $categoryId]);
    }

    public function test_empty_category_can_change_type_without_losing_custom_slug(): void
    {
        $category = Category::create([
            'name' => 'TEST-Xe',
            'slug' => 'test-custom',
            'type' => 'bicycle',
        ]);

        $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/admin/categories/{$category->id}", [
                'name' => 'TEST-Phụ kiện',
                'slug' => null,
                'type' => 'accessory',
            ])
            ->assertOk()
            ->assertJsonPath('data.type', 'accessory')
            ->assertJsonPath('data.slug', 'test-custom');
    }

    public static function catalogNameCases(): array
    {
        return [
            'thêm danh mục' => ['categories', false],
            'sửa danh mục' => ['categories', true],
            'thêm hãng' => ['brands', false],
            'sửa hãng' => ['brands', true],
        ];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('catalogNameCases')]
    public function test_rejects_duplicate_name_even_with_another_slug(string $table, bool $editing): void
    {
        $this->actingAs($this->admin, 'sanctum');
        $url = "/api/admin/{$table}";
        $extra = $table === 'categories' ? ['type' => 'bicycle', 'is_active' => false] : [];
        DB::table($table)->insert(['name' => 'TEST-Đường   Phố', 'slug' => 'test-original'] + $extra);
        $id = DB::table($table)->insertGetId(['name' => 'TEST-Khác', 'slug' => 'test-other'] + $extra);

        foreach (['TEST-Đường   Phố', '  test-đƯỜNG phố  ', "TEST-Đường\tPhố"] as $name) {
            $payload = ['name' => $name, 'slug' => 'test-new'] + $extra;
            $response = $editing
                ? $this->putJson("{$url}/{$id}", $payload)
                : $this->postJson($url, $payload);
            $response->assertUnprocessable()->assertJsonValidationErrors('name');
        }

        $this->assertDatabaseCount($table, 2);
        $this->assertDatabaseHas($table, ['id' => $id, 'name' => 'TEST-Khác', 'slug' => 'test-other']);
    }

    public function test_catalog_name_check_ignores_current_id_and_keeps_tables_and_accents_separate(): void
    {
        $this->actingAs($this->admin, 'sanctum');
        foreach (['categories', 'brands'] as $table) {
            $url = "/api/admin/{$table}";
            $extra = $table === 'categories' ? ['type' => 'accessory'] : [];
            $id = $this->postJson($url, ['name' => 'TEST-Đá', 'slug' => 'test-da'] + $extra)
                ->assertCreated()->json('data.id');
            $this->putJson("{$url}/{$id}", ['name' => 'TEST-ĐÁ', 'slug' => 'test-da'])->assertOk();
            $this->postJson($url, ['name' => 'TEST-Đà', 'slug' => 'test-da-2'] + $extra)->assertCreated();
        }
    }

    public function test_category_rejects_duplicate_slug(): void
    {
        Category::create([
            'name' => 'Xe đạp đua',
            'slug' => 'xe-dap-dua',
            'type' => 'bicycle',
            'is_active' => true,
        ]);

        // Tạo mới bị trùng slug tự sinh
        $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/categories', [
                'name' => 'Xe đạp đua',
                'type' => 'bicycle',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['slug']);

        // Sửa danh mục khác thành slug bị trùng
        $other = Category::create([
            'name' => 'Xe đạp gấp',
            'slug' => 'xe-dap-gap',
            'type' => 'bicycle',
            'is_active' => true,
        ]);

        $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/admin/categories/{$other->id}", [
                'name' => 'Xe đạp gấp',
                'slug' => 'xe-dap-dua',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['slug']);
    }

    public function test_category_with_products_can_be_renamed_but_not_retyped(): void
    {
        $category = Category::create([
            'name' => 'TEST-Xe đạp',
            'slug' => 'test-xe',
            'type' => 'bicycle',
        ]);
        $brand = Brand::create(['name' => 'TEST-Hãng', 'slug' => 'test-hang']);
        DB::table('products')->insert([
            'category_id' => $category->id,
            'brand_id' => $brand->id,
            'name' => 'TEST-Xe đang ẩn',
            'slug' => 'test-xe-dang-an',
            'price' => 100000,
            'is_active' => false,
        ]);

        $url = "/api/admin/categories/{$category->id}";
        $this->actingAs($this->admin, 'sanctum')
            ->putJson($url, ['type' => 'accessory', 'name' => 'TEST-Không lưu'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('type');
        $this->assertDatabaseHas('categories', [
            'id' => $category->id, 'type' => 'bicycle', 'name' => 'TEST-Xe đạp',
        ]);

        $this->putJson($url, ['type' => 'bicycle', 'name' => 'TEST-Xe mới', 'is_active' => false])
            ->assertOk()
            ->assertJsonPath('data.name', 'TEST-Xe mới')
            ->assertJsonPath('data.slug', 'test-xe')
            ->assertJsonPath('data.products_count', 1)
            ->assertJsonPath('data.is_active', false);
    }

    public function test_cannot_delete_category_that_still_has_products(): void
    {
        $category = Category::create([
            'name' => 'Xe đạp địa hình',
            'slug' => 'xe-dap-dia-hinh',
            'type' => 'bicycle',
            'is_active' => true,
        ]);

        $brand = Brand::create([
            'name' => 'Merida',
            'slug' => 'merida',
        ]);

        DB::table('products')->insert([
            'category_id' => $category->id,
            'brand_id' => $brand->id,
            'name' => 'Merida Warrior 300',
            'slug' => 'merida-warrior-300',
            'price' => 7500000,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->actingAs($this->admin, 'sanctum')
            ->deleteJson("/api/admin/categories/{$category->id}")
            ->assertStatus(422);

        $this->assertDatabaseHas('categories', ['id' => $category->id]);
    }

    public function test_admin_can_crud_brand_and_upload_replace_delete_logo(): void
    {
        Storage::fake('public');

        $pngFile = $this->makeFakePngFile('giant-logo.png');

        // Tạo thương hiệu kèm tải ảnh logo thật (PNG 1x1 hợp lệ, không cần extension GD)
        $createResponse = $this->actingAs($this->admin, 'sanctum')
            ->post('/api/admin/brands', [
                'name' => 'Giant',
                'logo' => $pngFile,
            ], ['Accept' => 'application/json']);

        $createResponse
            ->assertStatus(201)
            ->assertJsonPath('data.name', 'Giant')
            ->assertJsonPath('data.slug', 'giant');

        $brandId = $createResponse->json('data.id');
        $firstLogo = $createResponse->json('data.logo');
        $this->assertStringStartsWith('/storage/brands/', $firstLogo);
        Storage::disk('public')->assertExists(substr($firstLogo, strlen('/storage/')));

        // Cập nhật tên và thay logo mới bằng POST + _method=PUT (cách React gửi FormData khi sửa)
        $newPngFile = $this->makeFakePngFile('giant-new.png');
        $updateResponse = $this->actingAs($this->admin, 'sanctum')
            ->post("/api/admin/brands/{$brandId}", [
                '_method' => 'PUT',
                'name' => 'Giant Pro',
                'logo' => $newPngFile,
            ], ['Accept' => 'application/json']);

        $updateResponse
            ->assertOk()
            ->assertJsonPath('data.name', 'Giant Pro')
            ->assertJsonPath('data.slug', 'giant-pro');

        $secondLogo = $updateResponse->json('data.logo');
        $this->assertNotSame($firstLogo, $secondLogo);
        Storage::disk('public')->assertMissing(substr($firstLogo, strlen('/storage/')));
        Storage::disk('public')->assertExists(substr($secondLogo, strlen('/storage/')));

        // Xóa thương hiệu -> tự dọn luôn file logo trên ổ đĩa public
        $this->actingAs($this->admin, 'sanctum')
            ->deleteJson("/api/admin/brands/{$brandId}")
            ->assertOk();

        $this->assertDatabaseMissing('brands', ['id' => $brandId]);
        Storage::disk('public')->assertMissing(substr($secondLogo, strlen('/storage/')));
    }

    public function test_brand_rejects_duplicate_slug_invalid_logo_and_delete_when_in_use(): void
    {
        Storage::fake('public');

        $brand = Brand::create([
            'name' => 'Trek',
            'slug' => 'trek',
        ]);

        // Trùng slug
        $this->actingAs($this->admin, 'sanctum')
            ->postJson('/api/admin/brands', [
                'name' => 'Trek',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['slug']);

        // Tải file không phải ảnh
        $fakeTextFile = UploadedFile::fake()->createWithContent('not-image.txt', 'hello world');
        $this->actingAs($this->admin, 'sanctum')
            ->post('/api/admin/brands', [
                'name' => 'Specialized',
                'logo' => $fakeTextFile,
            ], ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['logo']);

        // Không cho xóa khi còn sản phẩm
        $category = Category::create([
            'name' => 'Xe đạp đua',
            'slug' => 'xe-dap-dua',
            'type' => 'bicycle',
            'is_active' => true,
        ]);

        DB::table('products')->insert([
            'category_id' => $category->id,
            'brand_id' => $brand->id,
            'name' => 'Trek Domane',
            'slug' => 'trek-domane',
            'price' => 19500000,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->actingAs($this->admin, 'sanctum')
            ->deleteJson("/api/admin/brands/{$brand->id}")
            ->assertStatus(422);

        $this->assertDatabaseHas('brands', ['id' => $brand->id]);
    }

    private function makeFakePngFile(string $filename): UploadedFile
    {
        // Dữ liệu nhị phân hợp lệ của ảnh PNG 1x1 pixel để pass kiểm tra MIME mà không cần PHP GD.
        $pngBinary = base64_decode(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
        );

        return UploadedFile::fake()->createWithContent($filename, $pngBinary);
    }
}
