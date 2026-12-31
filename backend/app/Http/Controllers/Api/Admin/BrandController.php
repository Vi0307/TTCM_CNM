<?php

// Controller API quản lý Thương hiệu (xem, thêm, sửa, xóa và tải logo) cho trang Admin.

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\Brand;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class BrandController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Brand::query()
            ->select('brands.*')
            // Đếm số sản phẩm chưa xóa mềm bằng subquery vì chưa cần tạo model Product ở bước này.
            ->addSelect([
                'products_count' => DB::table('products')
                    ->selectRaw('count(*)')
                    ->whereColumn('products.brand_id', 'brands.id')
                    ->whereNull('products.deleted_at'),
            ]);

        if ($request->filled('search')) {
            // Dùng LOWER(...) LIKE để chạy giống nhau trên cả PostgreSQL và SQLite khi chạy test.
            $keyword = '%' . mb_strtolower(trim($request->string('search')->toString())) . '%';
            $query->where(function ($subQuery) use ($keyword) {
                $subQuery->whereRaw('LOWER(name) LIKE ?', [$keyword])
                    ->orWhereRaw('LOWER(slug) LIKE ?', [$keyword]);
            });
        }

        $brands = $query->orderBy('id')->get();

        return response()->json([
            'data' => $brands,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'slug' => ['nullable', 'string', 'max:255'],
            // Kiểm tra định dạng file thật qua fileinfo (chỉ nhận ảnh jpg, jpeg, png, webp, tối đa 2MB).
            'logo' => ['nullable', 'file', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
        ], [
            'name.required' => 'Vui lòng nhập tên thương hiệu.',
            'logo.mimes' => 'Logo chỉ chấp nhận ảnh định dạng jpg, jpeg, png hoặc webp.',
            'logo.max' => 'Logo không được vượt quá 2MB.',
        ]);

        $slug = $this->resolveSlug($validated['name'], $validated['slug'] ?? null);

        if ($slug === '') {
            return $this->slugErrorResponse('Tên hoặc slug không tạo được đường dẫn hợp lệ.');
        }

        if (Brand::where('slug', $slug)->exists()) {
            return $this->slugErrorResponse('Đường dẫn (slug) đã tồn tại, vui lòng chọn tên hoặc slug khác.');
        }

        CatalogName::ensureAvailable(new Brand(), $validated['name']);

        $logoPath = null;
        if ($request->hasFile('logo')) {
            $storedPath = $request->file('logo')->store('brands', 'public');
            $logoPath = '/storage/' . $storedPath;
        }

        $brand = Brand::create([
            'name' => trim($validated['name']),
            'slug' => $slug,
            'logo' => $logoPath,
        ]);

        $brand->setAttribute('products_count', 0);

        return response()->json([
            'message' => 'Tạo thương hiệu thành công.',
            'data' => $brand,
        ], 201);
    }

    public function update(Request $request, Brand $brand): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'slug' => ['nullable', 'string', 'max:255'],
            'logo' => ['nullable', 'file', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
            'remove_logo' => ['sometimes', 'boolean'],
        ], [
            'name.required' => 'Vui lòng nhập tên thương hiệu.',
            'logo.mimes' => 'Logo chỉ chấp nhận ảnh định dạng jpg, jpeg, png hoặc webp.',
            'logo.max' => 'Logo không được vượt quá 2MB.',
        ]);

        $newName = array_key_exists('name', $validated)
            ? trim($validated['name'])
            : $brand->name;

        if (filled($validated['slug'] ?? null)) {
            $slug = Str::slug($validated['slug']);
        } elseif (array_key_exists('name', $validated)) {
            $slug = Str::slug($newName);
        } else {
            $slug = $brand->slug;
        }

        if ($slug === '') {
            return $this->slugErrorResponse('Tên hoặc slug không tạo được đường dẫn hợp lệ.');
        }

        $slugExists = Brand::where('slug', $slug)
            ->where('id', '!=', $brand->id)
            ->exists();

        if ($slugExists) {
            return $this->slugErrorResponse('Đường dẫn (slug) đã tồn tại, vui lòng chọn tên hoặc slug khác.');
        }

        CatalogName::ensureAvailable($brand, $newName);

        $oldLogo = $brand->logo;
        $shouldDeleteOldLogo = false;

        if ($request->hasFile('logo')) {
            $storedPath = $request->file('logo')->store('brands', 'public');
            $brand->logo = '/storage/' . $storedPath;
            $shouldDeleteOldLogo = true;
        } elseif ($request->boolean('remove_logo')) {
            $brand->logo = null;
            $shouldDeleteOldLogo = true;
        }

        $brand->name = $newName;
        $brand->slug = $slug;
        $brand->save();

        // Chỉ xóa file logo cũ sau khi lưu DB thành công để tránh mất ảnh nếu có lỗi lưu.
        if ($shouldDeleteOldLogo) {
            $this->deleteLocalLogo($oldLogo);
        }

        $productsCount = DB::table('products')
            ->where('brand_id', $brand->id)
            ->whereNull('deleted_at')
            ->count();
        $brand->setAttribute('products_count', $productsCount);

        return response()->json([
            'message' => 'Cập nhật thương hiệu thành công.',
            'data' => $brand,
        ]);
    }

    public function destroy(Brand $brand): JsonResponse
    {
        // Kiểm tra toàn bộ bảng products (kể cả sản phẩm đã xóa mềm) vì ràng buộc DB là ON DELETE RESTRICT.
        $hasProducts = DB::table('products')
            ->where('brand_id', $brand->id)
            ->exists();

        if ($hasProducts) {
            return response()->json([
                'message' => 'Không thể xóa thương hiệu này vì vẫn còn sản phẩm thuộc thương hiệu.',
            ], 422);
        }

        $oldLogo = $brand->logo;
        $brand->delete();
        $this->deleteLocalLogo($oldLogo);

        return response()->json([
            'message' => 'Xóa thương hiệu thành công.',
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

    private function deleteLocalLogo(?string $logoPath): void
    {
        // Chỉ xóa file nằm trong thư mục /storage/brands/ để không xóa nhầm đường dẫn ngoài.
        if ($logoPath && str_starts_with($logoPath, '/storage/brands/')) {
            $relativePath = substr($logoPath, strlen('/storage/'));
            Storage::disk('public')->delete($relativePath);
        }
    }
}
