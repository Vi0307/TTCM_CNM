<?php

// Controller API quản lý Ảnh sản phẩm (tải một hoặc nhiều ảnh, đổi thứ tự, xóa ảnh) cho trang Admin.

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\ProductImage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

class ProductImageController extends Controller
{
    public function store(Request $request, Product $product): JsonResponse
    {
        // Hỗ trợ cả gửi nhiều ảnh (images[]) lẫn gửi lẻ 1 ảnh (image) cho tiện khi dùng Postman và React.
        if (!$request->hasFile('images') && !$request->hasFile('image')) {
            throw ValidationException::withMessages([
                'images' => ['Vui lòng chọn ít nhất 1 ảnh để tải lên.'],
            ]);
        }

        $rules = [
            // Giới hạn tối đa 2MB/ảnh khớp giới hạn upload_max_filesize mặc định của PHP.
            'image' => ['nullable', 'file', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
            'images' => ['nullable', 'array', 'min:1'],
            'images.*' => ['required', 'file', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
        ];

        $messages = [
            'image.mimes' => 'Ảnh chỉ chấp nhận định dạng jpg, jpeg, png hoặc webp.',
            'image.max' => 'Mỗi ảnh không được vượt quá 2MB.',
            'images.*.mimes' => 'Ảnh chỉ chấp nhận định dạng jpg, jpeg, png hoặc webp.',
            'images.*.max' => 'Mỗi ảnh không được vượt quá 2MB.',
        ];

        $request->validate($rules, $messages);

        $files = [];
        if ($request->hasFile('images')) {
            $uploaded = $request->file('images');
            $files = is_array($uploaded) ? $uploaded : [$uploaded];
        } elseif ($request->hasFile('image')) {
            $files = [$request->file('image')];
        }

        $storedRelativePaths = [];
        $createdImages = [];

        try {
            DB::transaction(function () use ($product, $files, &$storedRelativePaths, &$createdImages) {
                $nextSortOrder = ((int) $product->images()->max('sort_order')) + 1;

                foreach ($files as $file) {
                    $relativePath = $file->store("products/{$product->id}", 'public');
                    $storedRelativePaths[] = $relativePath;

                    $createdImages[] = $product->images()->create([
                        'url' => '/storage/' . $relativePath,
                        'sort_order' => $nextSortOrder,
                    ]);
                    $nextSortOrder++;
                }
            });
        } catch (\Throwable $e) {
            // Nếu lưu DB lỗi, xóa các file vừa tải để không để lại file rác trên đĩa.
            foreach ($storedRelativePaths as $path) {
                Storage::disk('public')->delete($path);
            }
            throw $e;
        }

        return response()->json([
            'message' => 'Tải ảnh sản phẩm thành công.',
            'data' => $createdImages,
            'images' => $product->images()->get(),
        ], 201);
    }

    public function reorder(Request $request, Product $product): JsonResponse
    {
        $validated = $request->validate([
            'image_ids' => ['required', 'array', 'min:1'],
            'image_ids.*' => ['required', 'integer', 'distinct'],
        ], [
            'image_ids.required' => 'Vui lòng gửi danh sách thứ tự ảnh (image_ids).',
            'image_ids.min' => 'Danh sách thứ tự ảnh không được trống.',
            'image_ids.*.distinct' => 'Danh sách thứ tự ảnh không được chứa ID trùng nhau.',
        ]);

        $imageIds = array_map('intval', $validated['image_ids']);
        $existingIds = $product->images()->pluck('id')->all();

        $invalidIds = array_diff($imageIds, $existingIds);
        if (!empty($invalidIds)) {
            throw ValidationException::withMessages([
                'image_ids' => ['Có ảnh không thuộc sản phẩm này.'],
            ]);
        }

        // Giữ lại các ảnh còn lại của sản phẩm (nếu client chỉ gửi 1 phần danh sách) ở phía sau để không mất thứ tự.
        $remainingIds = array_values(array_diff($existingIds, $imageIds));
        $finalOrder = array_merge($imageIds, $remainingIds);

        DB::transaction(function () use ($product, $finalOrder) {
            foreach ($finalOrder as $index => $imageId) {
                ProductImage::where('product_id', $product->id)
                    ->where('id', $imageId)
                    ->update(['sort_order' => $index + 1]);
            }
        });

        return response()->json([
            'message' => 'Cập nhật thứ tự ảnh thành công.',
            'data' => $product->images()->get(),
        ]);
    }

    public function destroy(ProductImage $image): JsonResponse
    {
        $productId = $image->product_id;
        $oldUrl = $image->url;

        DB::transaction(function () use ($image, $productId) {
            $image->delete();

            // Đánh lại số thứ tự ảnh còn lại liền mạch từ 1.
            $remaining = ProductImage::where('product_id', $productId)
                ->orderBy('sort_order')
                ->orderBy('id')
                ->get();

            foreach ($remaining as $index => $item) {
                $newOrder = $index + 1;
                if ($item->sort_order !== $newOrder) {
                    $item->sort_order = $newOrder;
                    $item->save();
                }
            }
        });

        // Chỉ xóa file vật lý khi ảnh là file admin tải lên (/storage/products/...),
        // tuyệt đối không đụng tới link ngoài https://... hoặc thư mục ảnh mẫu /images/...
        if ($oldUrl && str_starts_with($oldUrl, '/storage/products/')) {
            $relativePath = substr($oldUrl, strlen('/storage/'));
            Storage::disk('public')->delete($relativePath);
        }

        return response()->json([
            'message' => 'Xóa ảnh sản phẩm thành công.',
        ]);
    }
}
