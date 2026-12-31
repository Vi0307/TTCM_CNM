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
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class ProductImageController extends Controller
{
    // Cùng cách bỏ dấu và nối từ với toSlug ở React. Không dùng tên file do client gửi.
    private function colorSlug(string $color): string
    {
        $text = \Normalizer::normalize($color, \Normalizer::FORM_D);
        $text = preg_replace('/[\x{0300}-\x{036f}]/u', '', $text);
        $text = strtolower(str_replace(['đ', 'Đ'], 'd', $text));

        return trim(preg_replace('/[^a-z0-9]+/', '-', $text), '-');
    }

    private function colorSuffix(?string $color, array $palette, string $field): string
    {
        if ($color === null) {
            return '';
        }
        $name = mb_strtolower(Str::squish($color));
        $slug = $this->colorSlug($name);
        if ($slug === '' || !in_array($name, $palette, true)) {
            throw ValidationException::withMessages([$field => ['Hãy chọn màu có trong phân loại đã lưu của sản phẩm.']]);
        }
        foreach ($palette as $other) {
            if ($other !== $name && $this->colorSlug($other) === $slug) {
                throw ValidationException::withMessages([$field => ['Hai màu có cùng tên sau khi bỏ dấu. Hãy đổi tên màu để phân biệt ảnh.']]);
            }
        }

        return '-'.$slug;
    }

    private function palette(Product $product): array
    {
        return $product->variants()->pluck('color')
            ->map(fn ($color) => mb_strtolower(Str::squish($color ?? '')))->unique()->all();
    }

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
            'images' => ['nullable', 'array', 'list', 'min:1'],
            'images.*' => ['required', 'file', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
            'color' => ['nullable', 'string', 'max:50'],
            'colors' => ['sometimes', 'array', 'list', 'prohibits:color'],
            'colors.*' => ['nullable', 'string', 'max:50'],
        ];

        $messages = [
            'color.*' => 'Màu ảnh phải là tên màu tối đa 50 ký tự.',
            'colors.*.*' => 'Mỗi màu ảnh phải là tên màu tối đa 50 ký tự.',
            'colors.*' => 'Chỉ gửi một danh sách màu theo thứ tự ảnh.',
            'image.mimes' => 'Ảnh chỉ chấp nhận định dạng jpg, jpeg, png hoặc webp.',
            'image.max' => 'Mỗi ảnh không được vượt quá 2MB.',
            'images.*.mimes' => 'Ảnh chỉ chấp nhận định dạng jpg, jpeg, png hoặc webp.',
            'images.*.max' => 'Mỗi ảnh không được vượt quá 2MB.',
        ];

        $validated = $request->validate($rules, $messages);

        $files = [];
        if ($request->hasFile('images')) {
            $uploaded = $request->file('images');
            $files = is_array($uploaded) ? $uploaded : [$uploaded];
        } elseif ($request->hasFile('image')) {
            $files = [$request->file('image')];
        }

        if (isset($validated['colors']) && count($validated['colors']) !== count($files)) {
            throw ValidationException::withMessages(['colors' => ['Mỗi ảnh cần một màu hoặc để trống cho ảnh chung.']]);
        }
        $storedRelativePaths = [];
        $createdImages = [];

        try {
            DB::transaction(function () use ($product, $files, $validated, &$storedRelativePaths, &$createdImages) {
                $product = Product::lockForUpdate()->findOrFail($product->id);
                $palette = $this->palette($product);
                $nextSortOrder = ((int) $product->images()->max('sort_order')) + 1;

                foreach ($files as $i => $file) {
                    $color = $validated['colors'][$i] ?? $validated['color'] ?? null;
                    $suffix = $this->colorSuffix($color, $palette, isset($validated['colors']) ? "colors.$i" : 'color');
                    $name = Str::random(40).$suffix.'.'.$file->extension();
                    $relativePath = $file->storeAs("products/{$product->id}", $name, 'public');
                    if (!$relativePath) {
                        throw ValidationException::withMessages(['images' => ['Không lưu được ảnh. Vui lòng thử lại.']]);
                    }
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

    public function updateColor(Request $request, ProductImage $image): JsonResponse
    {
        $validated = $request->validate(['color' => ['present', 'nullable', 'string', 'max:50']], [
            'color.*' => 'Hãy chọn màu của ảnh hoặc chọn Ảnh chung.',
        ]);
        $disk = Storage::disk('public');
        $moved = null;
        try {
            $updated = DB::transaction(function () use ($image, $validated, $disk, &$moved) {
                $product = Product::lockForUpdate()->findOrFail($image->product_id);
                $current = $product->images()->lockForUpdate()->findOrFail($image->id);
                $folder = "products/{$product->id}";
                if (!preg_match("~^/storage/$folder/([a-zA-Z0-9]+)(?:-[a-z0-9-]+)?\.(jpg|jpeg|png|webp)$~D", $current->url, $parts)) {
                    throw ValidationException::withMessages(['color' => ['Chỉ được đổi màu ảnh do Admin tải lên cho sản phẩm này.']]);
                }
                $suffix = $this->colorSuffix($validated['color'], $this->palette($product), 'color');
                $old = substr($current->url, strlen('/storage/'));
                $new = "$folder/{$parts[1]}$suffix.{$parts[2]}";
                if (!$disk->exists($old)) {
                    throw ValidationException::withMessages(['color' => ['Không tìm thấy tệp ảnh. Vui lòng tải lại ảnh.']]);
                }
                if ($new !== $old) {
                    if ($disk->exists($new) || !$disk->move($old, $new)) {
                        throw ValidationException::withMessages(['color' => ['Không đổi được tên ảnh. Vui lòng thử lại.']]);
                    }
                    $moved = [$new, $old];
                    $current->update(['url' => '/storage/'.$new]);
                }

                return $current;
            });
        } catch (\Throwable $error) {
            // Giao dịch database không tự hoàn tác thao tác đổi tên file.
            if ($moved) {
                $disk->move(...$moved);
            }
            throw $error;
        }

        return response()->json(['data' => $updated]);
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
