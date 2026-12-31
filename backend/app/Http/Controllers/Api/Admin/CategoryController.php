<?php

// Controller API quản lý Danh mục (xem, thêm, sửa, ẩn/hiện, xóa) cho trang Admin.

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\Category;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class CategoryController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Category::query()
            ->select('categories.*')
            // Đếm số sản phẩm chưa xóa mềm bằng subquery vì chưa cần tạo model Product ở bước này.
            ->addSelect([
                'products_count' => DB::table('products')
                    ->selectRaw('count(*)')
                    ->whereColumn('products.category_id', 'categories.id')
                    ->whereNull('products.deleted_at'),
            ]);

        if ($request->filled('type')) {
            $query->where('type', $request->string('type')->toString());
        }

        if ($request->has('is_active') && $request->input('is_active') !== '') {
            $query->where('is_active', filter_var($request->input('is_active'), FILTER_VALIDATE_BOOLEAN));
        }

        if ($request->filled('search')) {
            // Dùng LOWER(...) LIKE để chạy giống nhau trên cả PostgreSQL (máy chạy thật) và SQLite (khi chạy test).
            $keyword = '%' . mb_strtolower(trim($request->string('search')->toString())) . '%';
            $query->where(function ($subQuery) use ($keyword) {
                $subQuery->whereRaw('LOWER(name) LIKE ?', [$keyword])
                    ->orWhereRaw('LOWER(slug) LIKE ?', [$keyword]);
            });
        }

        $categories = $query->orderBy('id')->get();

        return response()->json([
            'data' => $categories,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'slug' => ['nullable', 'string', 'max:255'],
            'type' => ['required', Rule::in([Category::TYPE_BICYCLE, Category::TYPE_ACCESSORY])],
            'is_active' => ['sometimes', 'boolean'],
        ], [
            'name.required' => 'Vui lòng nhập tên danh mục.',
            'type.required' => 'Vui lòng chọn loại danh mục.',
            'type.in' => 'Loại danh mục chỉ được là xe đạp (bicycle) hoặc phụ kiện (accessory).',
        ]);

        $slug = $this->resolveSlug($validated['name'], $validated['slug'] ?? null);

        if ($slug === '') {
            return $this->slugErrorResponse('Tên hoặc slug không tạo được đường dẫn hợp lệ.');
        }

        if (Category::where('slug', $slug)->exists()) {
            return $this->slugErrorResponse('Đường dẫn (slug) đã tồn tại, vui lòng chọn tên hoặc slug khác.');
        }

        CatalogName::ensureAvailable(new Category(), $validated['name']);

        $category = Category::create([
            'name' => trim($validated['name']),
            'slug' => $slug,
            'type' => $validated['type'],
            'is_active' => $validated['is_active'] ?? true,
        ]);

        $category->setAttribute('products_count', 0);

        return response()->json([
            'message' => 'Tạo danh mục thành công.',
            'data' => $category,
        ], 201);
    }

    public function update(Request $request, Category $category): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'slug' => ['nullable', 'string', 'max:255'],
            'type' => ['sometimes', 'required', Rule::in([Category::TYPE_BICYCLE, Category::TYPE_ACCESSORY])],
            'is_active' => ['sometimes', 'boolean'],
        ], [
            'name.required' => 'Vui lòng nhập tên danh mục.',
            'type.in' => 'Loại danh mục chỉ được là xe đạp (bicycle) hoặc phụ kiện (accessory).',
        ]);

        $newName = array_key_exists('name', $validated)
            ? trim($validated['name'])
            : $category->name;

        // Quy tắc size dựa vào slug, nên đổi tên hoặc để trống slug vẫn giữ đường dẫn cũ.
        $slug = filled($validated['slug'] ?? null)
            ? Str::slug($validated['slug'])
            : $category->slug;

        if ($slug === '') {
            return $this->slugErrorResponse('Tên hoặc slug không tạo được đường dẫn hợp lệ.');
        }

        $slugExists = Category::where('slug', $slug)
            ->where('id', '!=', $category->id)
            ->exists();

        if ($slugExists) {
            return $this->slugErrorResponse('Đường dẫn (slug) đã tồn tại, vui lòng chọn tên hoặc slug khác.');
        }

        CatalogName::ensureAvailable($category, $newName);

        // Sản phẩm ngừng bán vẫn thuộc danh mục và có thể được mở bán lại.
        $productsCount = DB::table('products')
            ->where('category_id', $category->id)
            ->whereNull('deleted_at')
            ->count();

        if ($productsCount > 0 && isset($validated['type']) && $validated['type'] !== $category->type) {
            $message = 'Không thể đổi loại vì danh mục đang có sản phẩm.';

            return response()->json([
                'message' => $message,
                'errors' => ['type' => [$message]],
            ], 422);
        }

        $category->name = $newName;
        $category->slug = $slug;

        if (array_key_exists('type', $validated)) {
            $category->type = $validated['type'];
        }

        if (array_key_exists('is_active', $validated)) {
            $category->is_active = (bool) $validated['is_active'];
        }

        $category->save();

        $category->setAttribute('products_count', $productsCount);

        return response()->json([
            'message' => 'Cập nhật danh mục thành công.',
            'data' => $category,
        ]);
    }

    public function destroy(Category $category): JsonResponse
    {
        // Kiểm tra toàn bộ bảng products (kể cả sản phẩm đã xóa mềm) vì ràng buộc DB là ON DELETE RESTRICT.
        $hasProducts = DB::table('products')
            ->where('category_id', $category->id)
            ->exists();

        if ($hasProducts) {
            return response()->json([
                'message' => 'Không thể xóa danh mục này vì vẫn còn sản phẩm thuộc danh mục.',
            ], 422);
        }

        $category->delete();

        return response()->json([
            'message' => 'Xóa danh mục thành công.',
        ]);
    }

    private function resolveSlug(string $name, ?string $customSlug): string
    {
        $source = filled($customSlug) ? $customSlug : $name;

        return Str::slug($source);
    }

    private function slugErrorResponse(string $message): JsonResponse
    {
        return response()->json([
            'message' => $message,
            'errors' => [
                'slug' => [$message],
            ],
        ], 422);
    }
}
