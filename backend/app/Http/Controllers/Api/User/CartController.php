<?php

namespace App\Http\Controllers\Api\User;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class CartController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $cartId = $this->resolveCartId($request);

        return response()->json([
            'data' => $this->buildCartPayload($cartId),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'product_variant_id' => ['nullable', 'integer', 'exists:product_variants,id'],
            'product_id' => ['nullable', 'integer', 'exists:products,id'],
            'quantity' => ['nullable', 'integer', 'min:1', 'max:99'],
        ]);

        if (empty($validated['product_variant_id']) && empty($validated['product_id'])) {
            return response()->json([
                'message' => 'Cần cung cấp product_variant_id hoặc product_id.',
            ], 422);
        }

        $query = DB::table('product_variants')
            ->join('products', 'products.id', '=', 'product_variants.product_id')
            ->whereNull('products.deleted_at')
            ->where('products.is_active', true)
            ->where('product_variants.is_active', true);
        if (!empty($validated['product_variant_id'])) {
            $query->where('product_variants.id', $validated['product_variant_id']);
        } else {
            $query->where('products.id', $validated['product_id'])
                ->orderByDesc('product_variants.stock')->orderBy('product_variants.id');
        }
        $variant = $query->first(['product_variants.id', 'product_variants.stock', 'products.name']);

        if (!$variant || (int) $variant->stock <= 0) {
            return response()->json([
                'message' => 'Biến thể sản phẩm hiện không khả dụng hoặc đã hết hàng.',
            ], 422);
        }

        $cartId = $this->resolveCartId($request);
        $qtyToAdd = (int) ($validated['quantity'] ?? 1);
        $now = now();

        $existing = DB::table('cart_items')
            ->where('cart_id', $cartId)
            ->where('product_variant_id', $variant->id)
            ->first();

        $newQty = (int) ($existing->quantity ?? 0) + $qtyToAdd;
        if ($newQty > $variant->stock) {
            return response()->json(['message' => "Sản phẩm \"{$variant->name}\" chỉ còn {$variant->stock} sản phẩm trong kho."], 422);
        }
        if ($existing) {
            DB::table('cart_items')
                ->where('id', $existing->id)
                ->update([
                    'quantity' => $newQty,
                    'updated_at' => $now,
                ]);
        } else {
            DB::table('cart_items')->insert([
                'cart_id' => $cartId,
                'product_variant_id' => $variant->id,
                'quantity' => $newQty,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }

        return response()->json([
            'data' => $this->buildCartPayload($cartId),
        ], 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $validated = $request->validate([
            'quantity' => ['required', 'integer', 'min:1', 'max:99'],
        ]);

        $cartId = $this->resolveCartId($request);

        $item = DB::table('cart_items')
            ->join('product_variants', 'product_variants.id', '=', 'cart_items.product_variant_id')
            ->join('products', 'products.id', '=', 'product_variants.product_id')
            ->where('cart_items.id', $id)
            ->where('cart_items.cart_id', $cartId)
            ->select('cart_items.id', 'product_variants.stock', 'product_variants.is_active as variant_active',
                'products.is_active as product_active', 'products.deleted_at', 'products.name as product_name')
            ->first();

        if (!$item) {
            return response()->json([
                'message' => 'Không tìm thấy sản phẩm trong giỏ hàng.',
            ], 404);
        }

        $newQty = (int) $validated['quantity'];
        $reason = $this->unavailableReason($item, $newQty);
        if ($reason) {
            return response()->json(['message' => $reason], 422);
        }

        DB::table('cart_items')
            ->where('id', $item->id)
            ->update([
                'quantity' => $newQty,
                'updated_at' => now(),
            ]);

        return response()->json([
            'data' => $this->buildCartPayload($cartId),
        ]);
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $cartId = $this->resolveCartId($request);

        $deleted = DB::table('cart_items')
            ->where('id', $id)
            ->where('cart_id', $cartId)
            ->delete();

        if (!$deleted) {
            return response()->json([
                'message' => 'Không tìm thấy sản phẩm trong giỏ hàng.',
            ], 404);
        }

        return response()->json([
            'data' => $this->buildCartPayload($cartId),
        ]);
    }

    public function clear(Request $request): JsonResponse
    {
        $cartId = $this->resolveCartId($request);

        DB::table('cart_items')->where('cart_id', $cartId)->delete();

        return response()->json([
            'data' => $this->buildCartPayload($cartId),
        ]);
    }

    public function seedDemo(Request $request): JsonResponse
    {
        $cartId = $this->resolveCartId($request);
        DB::table('cart_items')->where('cart_id', $cartId)->delete();
        $this->seedInitialCartItems($cartId);

        return response()->json([
            'data' => $this->buildCartPayload($cartId),
        ]);
    }

    private function resolveCartId(Request $request): int
    {
        $userId = auth('sanctum')->user()?->id ?? $request->user()?->id;

        if (!$userId) {
            $demoUser = DB::table('users')
                ->where('email', 'guest@velotech.local')
                ->first();

            if ($demoUser) {
                $userId = (int) $demoUser->id;
            } else {
                $now = now();
                $userId = DB::table('users')->insertGetId([
                    'name' => 'Khách VeloTech',
                    'email' => 'guest@velotech.local',
                    'password' => Hash::make('velotech-guest'),
                    'role' => 'user',
                    'is_locked' => false,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }
        }

        $cart = DB::table('carts')->where('user_id', $userId)->first();
        if ($cart) {
            return (int) $cart->id;
        }

        $now = now();
        $cartId = DB::table('carts')->insertGetId([
            'user_id' => $userId,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        // Khi khởi tạo giỏ hàng lần đầu, nạp 1 xe đạp + 1 phụ tùng từ DB nếu có sẵn
        $this->seedInitialCartItems($cartId);

        return $cartId;
    }

    private function seedInitialCartItems(int $cartId): void
    {
        $now = now();

        $bikeVariant = DB::table('product_variants')
            ->join('products', 'products.id', '=', 'product_variants.product_id')
            ->join('categories', 'categories.id', '=', 'products.category_id')
            ->where('categories.type', 'bicycle')
            ->where('products.is_active', true)
            ->whereNull('products.deleted_at')
            ->where('product_variants.is_active', true)
            ->where('product_variants.stock', '>', 0)
            ->orderBy('products.id')
            ->orderBy('product_variants.id')
            ->value('product_variants.id');

        $accessoryVariant = DB::table('product_variants')
            ->join('products', 'products.id', '=', 'product_variants.product_id')
            ->join('categories', 'categories.id', '=', 'products.category_id')
            ->where('categories.type', 'accessory')
            ->where('products.is_active', true)
            ->whereNull('products.deleted_at')
            ->where('product_variants.is_active', true)
            ->where('product_variants.stock', '>', 0)
            ->orderBy('products.id')
            ->orderBy('product_variants.id')
            ->value('product_variants.id');

        foreach (array_filter([$bikeVariant, $accessoryVariant]) as $variantId) {
            DB::table('cart_items')->insertOrIgnore([
                'cart_id' => $cartId,
                'product_variant_id' => $variantId,
                'quantity' => 1,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }
    }

    private function unavailableReason(object $item, int $quantity): ?string
    {
        if ($item->deleted_at || !$item->product_active || !$item->variant_active) {
            return "Sản phẩm \"{$item->product_name}\" hoặc phân loại đã chọn đã ngừng bán. Vui lòng xóa món này khỏi giỏ.";
        }
        if ($quantity > $item->stock) {
            return "Sản phẩm \"{$item->product_name}\" chỉ còn {$item->stock} sản phẩm trong kho.";
        }

        return null;
    }

    private function buildCartPayload(int $cartId): array
    {
        $rows = DB::table('cart_items')
            ->join('product_variants', 'product_variants.id', '=', 'cart_items.product_variant_id')
            ->join('products', 'products.id', '=', 'product_variants.product_id')
            ->join('categories', 'categories.id', '=', 'products.category_id')
            ->leftJoin('brands', 'brands.id', '=', 'products.brand_id')
            ->where('cart_items.cart_id', $cartId)
            // Giữ cả món ngừng bán để khách thấy lý do và có thể tự xóa khỏi giỏ.
            ->orderBy('cart_items.id')
            ->select([
                'cart_items.id',
                'cart_items.product_variant_id',
                'cart_items.quantity',
                'product_variants.size',
                'product_variants.color',
                'product_variants.stock',
                'product_variants.is_active as variant_active',
                'products.is_active as product_active',
                'products.deleted_at',
                'products.id as product_id',
                'products.name as product_name',
                'products.slug as product_slug',
                'products.price',
                'products.sale_price',
                'categories.type as category_type',
                'categories.slug as category_slug',
                'brands.name as brand_name',
            ])
            ->get();

        $productIds = $rows->pluck('product_id')->unique()->values()->all();
        $imagesByProduct = [];
        if (!empty($productIds)) {
            $images = DB::table('product_images')
                ->whereIn('product_id', $productIds)
                ->orderBy('sort_order')
                ->orderBy('id')
                ->get();

            foreach ($images as $img) {
                if (!isset($imagesByProduct[$img->product_id])) {
                    $imagesByProduct[$img->product_id] = $img->url;
                }
            }
        }

        $totalQuantity = 0;
        $totalAmount = 0;

        $items = $rows->map(function ($row) use ($imagesByProduct, &$totalQuantity, &$totalAmount) {
            $price = (float) $row->price;
            $salePrice = $row->sale_price !== null ? (float) $row->sale_price : null;
            $unitPrice = ($salePrice !== null && $salePrice > 0 && $salePrice < $price)
                ? $salePrice
                : $price;
            $qty = (int) $row->quantity;

            $totalQuantity += $qty;
            $totalAmount += $unitPrice * $qty;

            $illustration = match ($row->category_slug) {
                'xe-dap-dia-hinh' => 'mtb',
                'xe-dap-dua' => 'road',
                'xe-dap-duong-pho', 'xe-dap-gap' => 'city',
                default => $row->category_type === 'accessory' ? 'helmet' : 'road',
            };

            return [
                'id' => (int) $row->id,
                'product_variant_id' => (int) $row->product_variant_id,
                'quantity' => $qty,
                'unavailable_reason' => $this->unavailableReason($row, $qty),
                'can_change_quantity' => !$row->deleted_at && $row->product_active && $row->variant_active && $row->stock > 0,
                'product' => [
                    'id' => (int) $row->product_id,
                    'name' => $row->product_name,
                    'slug' => $row->product_slug,
                    'brand' => $row->brand_name,
                    'price' => $price,
                    'sale_price' => $salePrice,
                    'category_type' => $row->category_type,
                    'illustration' => $illustration,
                    'frame_color' => '#1440e0',
                    'image_url' => $imagesByProduct[$row->product_id] ?? null,
                ],
                'variant' => [
                    'id' => (int) $row->product_variant_id,
                    'size' => $row->size ?? '',
                    'color' => $row->color ?? '',
                    'stock' => (int) $row->stock,
                ],
            ];
        })->values()->all();

        return [
            'cart_id' => $cartId,
            'items' => $items,
            'total_quantity' => $totalQuantity,
            'total_amount' => $totalAmount,
        ];
    }
}
