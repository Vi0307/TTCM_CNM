<?php

// Controller API quản lý Sản phẩm (xe đạp & phụ kiện) và biến thể size/màu/tồn kho cho trang Admin.

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\Product;
use App\Models\ProductVariant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class ProductController extends Controller
{
    // PostgreSQL lưu giá bằng decimal(15, 2), tồn kho bằng integer có dấu.
    private const PRICE_RULES = ['bail', 'numeric', 'regex:/^-?\d{1,13}(?:\.\d{1,2})?$/D', 'min:0.01'];
    private const STOCK_RULES = ['bail', 'required', 'numeric', 'integer', 'min:0', 'max:2147483647'];

    public function colors(): JsonResponse
    {
        $colors = ProductVariant::whereHas('product')->orderBy('id')->pluck('color')
            ->map(fn ($color) => Str::squish($color))
            ->reject(fn ($color) => $color === '')
            ->unique(fn ($color) => mb_strtolower($color))->values();

        return response()->json(['data' => $colors]);
    }

    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'category_id' => 'nullable|integer|min:1',
            'brand_id' => 'nullable|integer|min:1',
            'is_active' => 'nullable|in:0,1,true,false',
            'is_featured' => 'nullable|in:0,1,true,false',
            'page' => 'nullable|integer|between:1,1000000',
            'per_page' => 'nullable|integer|between:1,50',
        ], [
            'category_id.*' => 'Mã danh mục phải là số nguyên dương.',
            'brand_id.*' => 'Mã thương hiệu phải là số nguyên dương.',
            'is_active.in' => 'Trạng thái bán không hợp lệ.',
            'is_featured.in' => 'Trạng thái nổi bật không hợp lệ.',
            'page.*' => 'Số trang phải là số nguyên từ 1 đến 1.000.000.',
            'per_page.*' => 'Số sản phẩm mỗi trang phải là số nguyên từ 1 đến 50.',
        ]);
        $perPage = (int) ($filters['per_page'] ?? 10);

        $query = Product::query()
            ->select('products.*')
            // Lấy ảnh đại diện đầu tiên theo sort_order tăng dần (hỗ trợ cả link ngoài lẫn /storage/...).
            ->addSelect([
                'thumbnail' => DB::table('product_images')
                    ->select('url')
                    ->whereColumn('product_images.product_id', 'products.id')
                    ->orderBy('sort_order')
                    ->orderBy('id')
                    ->limit(1),
                // Tổng tồn kho chỉ cộng các biến thể đang bán (is_active = true) để khớp số hàng có thể mua.
                'total_stock' => DB::table('product_variants')
                    ->selectRaw('COALESCE(SUM(stock), 0)')
                    ->whereColumn('product_variants.product_id', 'products.id')
                    ->where('product_variants.is_active', true),
                'variants_count' => DB::table('product_variants')
                    ->selectRaw('count(*)')
                    ->whereColumn('product_variants.product_id', 'products.id')
                    ->where('product_variants.is_active', true),
            ])
            ->with([
                'category:id,name,slug,type',
                'brand:id,name,slug,logo',
                'variants',
            ]);

        CatalogSearch::apply($query, $request);

        foreach (['category_id', 'brand_id'] as $field) {
            if (isset($filters[$field])) {
                $query->where($field, (int) $filters[$field]);
            }
        }

        foreach (['is_active', 'is_featured'] as $field) {
            if (isset($filters[$field])) {
                $query->where($field, $request->boolean($field));
            }
        }

        $paginator = $query->orderByDesc('products.id')->paginate($perPage);
        foreach ($paginator->items() as $product) {
            // Nút bật/tắt nhanh cũng cần phiên bản, nhưng bảng không cần từng dòng phân loại.
            $product->setAttribute('version', $this->productVersion($product));
            $product->unsetRelation('variants');
        }

        return response()->json([
            'data' => $paginator->items(),
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
                'from' => $paginator->firstItem(),
                'to' => $paginator->lastItem(),
            ],
        ]);
    }

    public function show(Product $product): JsonResponse
    {
        $product->load([
            'category:id,name,slug,type',
            'brand:id,name,slug,logo',
            'variants',
            'images',
        ]);

        $this->attachSummaryAttributes($product);
        $product->setAttribute('specification_labels', ProductSpecifications::labels($product->specifications ?? []));

        return response()->json([
            'data' => $product,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $this->preservePricePrecision($request);
        $validated = $request->validate([
            'category_id' => ['required', 'integer', 'exists:categories,id'],
            'brand_id' => ['required', 'integer', 'exists:brands,id'],
            'name' => ['required', 'string', 'max:255'],
            'slug' => ['nullable', 'string', 'max:255'],
            'description' => ['nullable', 'string'],
            'price' => ['required', ...self::PRICE_RULES],
            'sale_price' => ['nullable', ...self::PRICE_RULES],
            'specifications' => ['nullable', 'array'],
            'terrain' => ['nullable', 'string', 'max:100'],
            'is_featured' => ['sometimes', 'boolean'],
            'is_active' => ['sometimes', 'boolean'],
            'variants' => ['required', 'array', 'min:1'],
            'variants.*.size' => ['nullable', 'string', 'max:50'],
            'variants.*.color' => ['nullable', 'string', 'max:50'],
            'variants.*.stock' => self::STOCK_RULES,
            'variants.*.min_height' => ['nullable', 'integer'],
            'variants.*.max_height' => ['nullable', 'integer'],
            'variants.*.is_active' => ['sometimes', 'boolean'],
        ], $this->validationMessages());

        $this->validatePriceAndSalePrice((float) $validated['price'], $validated['sale_price'] ?? null);
        $validated['specifications'] = ProductSpecifications::normalize($validated['specifications'] ?? null);

        $slug = $this->resolveSlug($validated['name'], $validated['slug'] ?? null);
        $this->ensureValidUniqueSlug($slug);

        $normalizedVariants = $this->normalizeVariants($validated['variants']);

        // Thêm sản phẩm và danh sách biến thể trong cùng 1 transaction để tránh tạo sản phẩm dở dang khi lỗi.
        $product = DB::transaction(function () use ($validated, $slug, $normalizedVariants) {
            $this->validateVariantRules((int) $validated['category_id'], $normalizedVariants);
            $product = Product::create([
                'category_id' => (int) $validated['category_id'],
                'brand_id' => (int) $validated['brand_id'],
                'name' => trim($validated['name']),
                'slug' => $slug,
                'description' => $validated['description'] ?? null,
                'price' => $validated['price'],
                'sale_price' => $validated['sale_price'] ?? null,
                'specifications' => $validated['specifications'] ?? null,
                'terrain' => isset($validated['terrain']) && trim((string) $validated['terrain']) !== ''
                    ? trim((string) $validated['terrain'])
                    : null,
                'is_featured' => (bool) ($validated['is_featured'] ?? false),
                'is_active' => (bool) ($validated['is_active'] ?? true),
            ]);

            foreach ($normalizedVariants as $variantData) {
                $product->variants()->create($variantData);
            }

            return $product;
        });

        $product->refresh()->load([
            'category:id,name,slug,type',
            'brand:id,name,slug,logo',
            'variants',
            'images',
        ]);
        $this->attachSummaryAttributes($product);

        return response()->json([
            'message' => 'Tạo sản phẩm thành công.',
            'data' => $product,
        ], 201);
    }

    public function update(Request $request, Product $product): JsonResponse
    {
        $this->preservePricePrecision($request);
        $validated = $request->validate([
            'version' => ['required', 'string', 'size:64'],
            'category_id' => ['sometimes', 'required', 'integer', 'exists:categories,id'],
            'brand_id' => ['sometimes', 'required', 'integer', 'exists:brands,id'],
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'slug' => ['nullable', 'string', 'max:255'],
            'description' => ['nullable', 'string'],
            'price' => ['sometimes', 'required', ...self::PRICE_RULES],
            'sale_price' => ['nullable', ...self::PRICE_RULES],
            'specifications' => ['nullable', 'array'],
            'terrain' => ['nullable', 'string', 'max:100'],
            'is_featured' => ['sometimes', 'boolean'],
            'is_active' => ['sometimes', 'boolean'],
            'variants' => ['sometimes', 'required', 'array', 'min:1'],
            'variants.*.id' => ['nullable', 'integer', 'min:1', 'distinct'],
            'variants.*.size' => ['nullable', 'string', 'max:50'],
            'variants.*.color' => ['nullable', 'string', 'max:50'],
            'variants.*.stock' => self::STOCK_RULES,
            'variants.*.min_height' => ['nullable', 'integer'],
            'variants.*.max_height' => ['nullable', 'integer'],
            'variants.*.is_active' => ['sometimes', 'boolean'],
        ], $this->validationMessages());

        return DB::transaction(function () use ($product, $validated) {
            // Đọc lại sau khi khóa: khách có thể vừa mua hàng mà updated_at của sản phẩm không đổi.
            $locked = Product::lockForUpdate()->findOrFail($product->id);
            $locked->setRelation('variants', $locked->variants()->lockForUpdate()->get());
            if ($validated['version'] !== $this->productVersion($locked)) {
                return response()->json([
                    'message' => 'Thông tin sản phẩm hoặc tồn kho đã thay đổi. Vui lòng tải lại trước khi lưu.',
                ], 409);
            }

            return $this->saveLockedProduct($locked, $validated);
        });
    }

    private function saveLockedProduct(Product $product, array $validated): JsonResponse
    {
        $effectivePrice = array_key_exists('price', $validated)
            ? (float) $validated['price']
            : (float) $product->price;

        $effectiveSalePrice = array_key_exists('sale_price', $validated)
            ? $validated['sale_price']
            : $product->sale_price;

        $this->validatePriceAndSalePrice($effectivePrice, $effectiveSalePrice);
        if (array_key_exists('specifications', $validated)) {
            $validated['specifications'] = ProductSpecifications::normalize($validated['specifications']);
        }

        $newName = array_key_exists('name', $validated)
            ? trim($validated['name'])
            : $product->name;

        // Chỉ sinh lại slug khi người dùng gửi slug mới hoặc đổi tên; nếu chỉ bật/tắt trạng thái thì giữ nguyên slug cũ.
        if (filled($validated['slug'] ?? null)) {
            $slug = Str::slug($validated['slug']);
        } elseif (array_key_exists('name', $validated)) {
            $slug = Str::slug($newName);
        } else {
            $slug = $product->slug;
        }

        $this->ensureValidUniqueSlug($slug, $product->id);

        $normalizedVariants = array_key_exists('variants', $validated)
            ? $this->normalizeVariants($validated['variants'])
            : null;

        $categoryId = (int) ($validated['category_id'] ?? $product->category_id);
        // Kiểm tra cả khi yêu cầu chỉ sửa thông tin chung, không gửi danh sách phân loại.
        $this->validateVariantRules($categoryId, $normalizedVariants ?? $product->variants->toArray());

        $syncSummary = [
            'hidden_variant_ids' => [],
            'reactivated_variant_ids' => [],
        ];

        // Chỉ lấy các trường sản phẩm, không ghi version hoặc variants vào bảng products.
        $product->fill(array_intersect_key($validated, array_flip($product->getFillable())));
        $product->name = $newName;
        $product->slug = $slug;
        $product->save();

        if ($normalizedVariants !== null) {
            $syncSummary = $this->syncProductVariants($product, $normalizedVariants);
            // Dòng gắn với đơn hoặc giỏ vẫn còn trong DB dù đã bị bỏ khỏi form.
            if ($syncSummary['hidden_variant_ids']) {
                $hidden = $product->variants->whereIn('id', $syncSummary['hidden_variant_ids']);
                try {
                    $this->validateVariantRules($categoryId, array_merge($normalizedVariants, $hidden->toArray()));
                } catch (ValidationException) {
                    throw ValidationException::withMessages([
                        'variants' => ['Phân loại đã có trong đơn hoặc giỏ chỉ có thể ẩn. Hãy giữ dòng đó và kiểm tra lại size, màu, chiều cao.'],
                    ]);
                }
            }
        }

        $product->refresh()->load([
            'category:id,name,slug,type',
            'brand:id,name,slug,logo',
            'variants',
            'images',
        ]);
        $this->attachSummaryAttributes($product);

        $message = 'Cập nhật sản phẩm thành công.';
        if (!empty($syncSummary['hidden_variant_ids'])) {
            $message = 'Cập nhật sản phẩm thành công. Một số biến thể đã có trong đơn hàng hoặc giỏ hàng nên được chuyển sang ẩn thay vì xóa.';
        }

        return response()->json([
            'message' => $message,
            'data' => $product,
            'meta' => $syncSummary,
        ]);
    }

    public function destroy(Product $product): JsonResponse
    {
        // Xóa mềm (gán deleted_at) để không ảnh hưởng lịch sử đơn hàng.
        $product->delete();

        return response()->json([
            'message' => 'Xóa sản phẩm thành công.',
        ]);
    }

    private function syncProductVariants(Product $product, array $incomingVariants): array
    {
        $existingVariants = $product->variants->keyBy('id');
        $existingByKey = [];
        foreach ($existingVariants as $existing) {
            $existingByKey[$this->variantPairKey($existing->size, $existing->color)] = $existing;
        }

        // Ưu tiên ID được gửi rõ ràng. Dòng mới không được lấy ID của dòng đang đổi size hoặc màu.
        $explicitIds = array_column($incomingVariants, 'id');
        $matchedExistingIds = [];
        $resolvedIncoming = [];
        $reactivatedVariantIds = [];

        foreach ($incomingVariants as $index => $item) {
            $targetExisting = null;
            $incomingId = $item['id'] ?? null;

            if ($incomingId !== null) {
                if (!$existingVariants->has($incomingId)) {
                    throw ValidationException::withMessages([
                        "variants.{$index}.id" => ['Biến thể không thuộc sản phẩm này.'],
                    ]);
                }
                $targetExisting = $existingVariants->get($incomingId);
            } else {
                // Nếu admin thêm lại size + màu trùng với biến thể cũ (ví dụ biến thể đã ẩn trước đó),
                // bật lại và cập nhật biến thể cũ thay vì tạo dòng mới gây trùng khóa UNIQUE.
                $pairKey = $this->variantPairKey($item['size'], $item['color']);
                if (isset($existingByKey[$pairKey]) && !in_array($existingByKey[$pairKey]->id, $explicitIds, true)) {
                    $targetExisting = $existingByKey[$pairKey];
                    if (!$targetExisting->is_active) {
                        $reactivatedVariantIds[] = $targetExisting->id;
                    }
                    // Mặc định bật lại biến thể cũ nếu request không truyền is_active = false tường minh.
                    if (!$item['has_explicit_is_active']) {
                        $item['is_active'] = true;
                    }
                }
            }

            if ($targetExisting !== null) {
                $matchedExistingIds[] = $targetExisting->id;
            }

            $resolvedIncoming[] = [
                'existing' => $targetExisting,
                'data' => [
                    'size' => $item['size'],
                    'color' => $item['color'],
                    'stock' => $item['stock'],
                    'min_height' => $item['min_height'],
                    'max_height' => $item['max_height'],
                    'is_active' => $item['is_active'],
                ],
            ];
        }

        // Xử lý các biến thể cũ không còn trong danh sách gửi lên:
        // nếu đang nằm trong đơn hàng HOẶC giỏ hàng thì chỉ ẩn (is_active = false), ngược lại mới xóa.
        $hiddenVariantIds = [];
        $protectedHiddenKeys = [];

        foreach ($existingVariants as $existing) {
            if (in_array($existing->id, $matchedExistingIds, true)) {
                continue;
            }

            $usedInOrders = DB::table('order_items')
                ->where('product_variant_id', $existing->id)
                ->exists();
            $usedInCarts = DB::table('cart_items')
                ->where('product_variant_id', $existing->id)
                ->exists();

            if ($usedInOrders || $usedInCarts) {
                if ($existing->is_active) {
                    $existing->is_active = false;
                    $existing->save();
                }
                $hiddenVariantIds[] = $existing->id;
                $protectedHiddenKeys[$this->variantPairKey($existing->size, $existing->color)] = true;
            } else {
                $existing->delete();
            }
        }

        // Kiểm tra xem biến thể đang sửa có bị đổi sang trùng (size, color) của một biến thể ẩn được bảo vệ hay không.
        foreach ($resolvedIncoming as $index => $entry) {
            $pairKey = $this->variantPairKey($entry['data']['size'], $entry['data']['color']);
            if (isset($protectedHiddenKeys[$pairKey])) {
                throw ValidationException::withMessages([
                    "variants.{$index}" => [
                        'Size và màu này đang thuộc một biến thể đã ẩn (có trong đơn hàng hoặc giỏ hàng). Hãy thêm mới đúng size và màu đó để bật lại.',
                    ],
                ]);
            }
        }

        // Bước tạm tránh xung đột UNIQUE(product_id, size, color) khi người dùng hoán đổi size/màu giữa 2 biến thể có sẵn.
        $variantsToUpdate = array_filter($resolvedIncoming, fn ($entry) => $entry['existing'] !== null);
        foreach ($variantsToUpdate as $entry) {
            /** @var ProductVariant $variant */
            $variant = $entry['existing'];
            $newData = $entry['data'];
            if ($variant->size !== $newData['size'] || $variant->color !== $newData['color']) {
                $variant->size = '__tmp_' . $variant->id . '_' . Str::random(6);
                $variant->save();
            }
        }

        foreach ($variantsToUpdate as $entry) {
            /** @var ProductVariant $variant */
            $variant = $entry['existing'];
            $variant->fill($entry['data']);
            $variant->save();
        }

        foreach ($resolvedIncoming as $entry) {
            if ($entry['existing'] === null) {
                $product->variants()->create($entry['data']);
            }
        }

        return [
            'hidden_variant_ids' => $hiddenVariantIds,
            'reactivated_variant_ids' => $reactivatedVariantIds,
        ];
    }

    private function validateVariantRules(int $categoryId, array $variants): void
    {
        $category = Category::findOrFail($categoryId);
        $rule = VariantSize::rule($category);
        $errors = [];
        $seen = [];
        $heights = [];
        foreach ($variants as $index => $row) {
            $prefix = "variants.$index";
            $key = $this->variantPairKey($row['size'], $row['color']);
            if (isset($seen[$key])) {
                $errors[$prefix] = ['Không được nhập trùng cặp size và màu trong cùng một sản phẩm.'];
            }
            $seen[$key] = true;
            if (!VariantSize::accepts($rule, $row['size'])) {
                $errors["$prefix.size"] = [$rule['message']];
            }
            if ($category->type === Category::TYPE_ACCESSORY) {
                foreach (['min_height', 'max_height'] as $field) {
                    if ($row[$field] !== null) {
                        $errors["$prefix.$field"] = ['Phụ kiện không có chiều cao.'];
                    }
                }
                continue;
            }
            if (Str::squish($row['color']) === '') {
                $errors["$prefix.color"] = ['Vui lòng chọn hoặc nhập màu xe.'];
            }
            $size = mb_strtolower(Str::squish($row['size']));
            foreach (['min_height', 'max_height'] as $field) {
                if ($row[$field] === null || $row[$field] < 100 || $row[$field] > 230) {
                    $errors["$prefix.$field"] = ['Nhập chiều cao từ 100 đến 230 cm.'];
                } elseif (isset($heights[$size][$field]) && $heights[$size][$field] !== $row[$field]) {
                    $errors["$prefix.$field"] = ['Các màu cùng size phải có cùng khoảng chiều cao.'];
                } else {
                    $heights[$size][$field] = $row[$field];
                }
            }
            if ($row['min_height'] !== null && $row['max_height'] !== null && $row['min_height'] >= $row['max_height']) {
                $errors["$prefix.max_height"] = ['Chiều cao đến phải lớn hơn chiều cao từ.'];
            }
        }
        if ($errors) {
            throw ValidationException::withMessages($errors);
        }
    }

    private function normalizeVariants(array $variants): array
    {
        // Laravel có thể trả các dòng có ID trước. Giữ đúng thứ tự trên form để báo lỗi đúng dòng.
        ksort($variants);
        $normalized = [];

        foreach ($variants as $variant) {
            // Phụ kiện không có size hoặc màu phải lưu chuỗi rỗng "", không lưu null.
            $size = Str::squish($variant['size'] ?? '');
            $color = Str::squish($variant['color'] ?? '');

            $minHeight = isset($variant['min_height']) && $variant['min_height'] !== ''
                ? (int) $variant['min_height']
                : null;
            $maxHeight = isset($variant['max_height']) && $variant['max_height'] !== ''
                ? (int) $variant['max_height']
                : null;

            $hasExplicitIsActive = array_key_exists('is_active', $variant);

            $normalized[] = [
                'id' => isset($variant['id']) && $variant['id'] !== '' ? (int) $variant['id'] : null,
                'size' => $size,
                'color' => $color,
                'stock' => (int) $variant['stock'],
                'min_height' => $minHeight,
                'max_height' => $maxHeight,
                'is_active' => $hasExplicitIsActive ? (bool) $variant['is_active'] : true,
                'has_explicit_is_active' => $hasExplicitIsActive,
            ];
        }

        return $normalized;
    }

    private function preservePricePrecision(Request $request): void
    {
        // Ép float sang chuỗi mặc định có thể làm tròn 9999999999999.99 thành 10000000000000.
        foreach (['price', 'sale_price'] as $field) {
            $value = $request->input($field);
            if (is_float($value) && is_finite($value)) {
                $request->merge([$field => json_encode($value)]);
            }
        }
    }

    private function validatePriceAndSalePrice(float $price, mixed $salePrice): void
    {
        if ($salePrice !== null && $salePrice !== '' && (float) $salePrice >= $price) {
            throw ValidationException::withMessages([
                'sale_price' => ['Giá giảm phải nhỏ hơn giá gốc.'],
            ]);
        }
    }

    private function resolveSlug(string $name, ?string $customSlug): string
    {
        $source = filled($customSlug) ? $customSlug : $name;

        return Str::slug($source);
    }

    private function ensureValidUniqueSlug(string $slug, ?int $ignoreProductId = null): void
    {
        if ($slug === '') {
            throw ValidationException::withMessages([
                'slug' => ['Tên hoặc đường dẫn (slug) không tạo được đường dẫn hợp lệ.'],
            ]);
        }

        // Kiểm tra cả sản phẩm đã xóa mềm (withTrashed) vì cột products.slug có ràng buộc UNIQUE toàn bảng.
        $query = Product::withTrashed()->where('slug', $slug);
        if ($ignoreProductId !== null) {
            $query->where('id', '!=', $ignoreProductId);
        }

        if ($query->exists()) {
            throw ValidationException::withMessages([
                'slug' => ['Đường dẫn (slug) đã tồn tại, vui lòng chọn tên hoặc đường dẫn khác.'],
            ]);
        }
    }

    private function productVersion(Product $product): string
    {
        // Quan hệ variants đã sắp theo ID. Không tính ảnh vì ảnh được lưu qua API riêng.
        return hash('sha256', json_encode([
            $product->only(['id', ...$product->getFillable()]),
            $product->variants->map(fn (ProductVariant $v) => $v->only(['id', ...$v->getFillable()])),
        ], JSON_THROW_ON_ERROR));
    }

    private function attachSummaryAttributes(Product $product): void
    {
        $product->setAttribute('version', $this->productVersion($product));
        $firstImage = $product->images->first();
        $activeVariants = $product->variants->where('is_active', true);

        $product->setAttribute('thumbnail', $firstImage?->url);
        $product->setAttribute('total_stock', (int) $activeVariants->sum('stock'));
        $product->setAttribute('variants_count', $activeVariants->count());
    }

    private function variantPairKey(string $size, string $color): string
    {
        return mb_strtolower(Str::squish($size) . "\0" . Str::squish($color));
    }

    private function validationMessages(): array
    {
        return [
            'version.*' => 'Thiếu hoặc sai phiên bản sản phẩm. Vui lòng tải lại trang.',
            'variants.*.id.distinct' => 'Không được gửi trùng mã phân loại.',
            'variants.*.id.integer' => 'Mã phân loại phải là số nguyên.',
            'variants.*.id.min' => 'Mã phân loại phải lớn hơn 0.',
            'category_id.required' => 'Vui lòng chọn danh mục.',
            'category_id.exists' => 'Danh mục đã chọn không tồn tại.',
            'brand_id.required' => 'Vui lòng chọn thương hiệu.',
            'brand_id.exists' => 'Thương hiệu đã chọn không tồn tại.',
            'name.required' => 'Vui lòng nhập tên sản phẩm.',
            'price.required' => 'Vui lòng nhập giá gốc.',
            'specifications.array' => 'Thông số kỹ thuật phải gồm các dòng tên và giá trị.',
            'price.numeric' => 'Giá gốc phải là số.',
            'price.regex' => 'Giá gốc tối đa 13 chữ số phần nguyên và 2 chữ số thập phân.',
            'price.min' => 'Giá gốc phải lớn hơn 0.',
            'sale_price.numeric' => 'Giá giảm phải là số.',
            'sale_price.regex' => 'Giá giảm tối đa 13 chữ số phần nguyên và 2 chữ số thập phân.',
            'sale_price.min' => 'Giá giảm phải lớn hơn 0 hoặc để trống.',
            'variants.required' => 'Sản phẩm phải có ít nhất 1 biến thể (phụ kiện không size thì để size và màu trống).',
            'variants.min' => 'Sản phẩm phải có ít nhất 1 biến thể.',
            'variants.*.size.string' => 'Size phải là chuỗi ký tự.',
            'variants.*.size.max' => 'Size không được vượt quá 50 ký tự.',
            'variants.*.color.string' => 'Màu phải là chuỗi ký tự.',
            'variants.*.color.max' => 'Màu không được vượt quá 50 ký tự.',
            'variants.*.min_height.integer' => 'Chiều cao từ phải là số nguyên từ 100 đến 230 cm.',
            'variants.*.max_height.integer' => 'Chiều cao đến phải là số nguyên từ 100 đến 230 cm.',
            'variants.*.stock.required' => 'Vui lòng nhập số lượng tồn kho.',
            'variants.*.stock.numeric' => 'Tồn kho phải là số nguyên.',
            'variants.*.stock.integer' => 'Tồn kho phải là số nguyên.',
            'variants.*.stock.min' => 'Tồn kho không được âm.',
            'variants.*.stock.max' => 'Tồn kho mỗi phân loại tối đa 2.147.483.647.',
        ];
    }
}
