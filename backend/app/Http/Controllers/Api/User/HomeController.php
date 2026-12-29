<?php

namespace App\Http\Controllers\Api\User;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;

class HomeController extends Controller
{
    private ?array $localImageIndex = null;

    public function index(): JsonResponse
    {
        $featuredBikes = $this->fetchProductsByCategoryType('bicycle', 4);
        $accessories = $this->fetchProductsByCategoryType('accessory', 4);

        $reviews = DB::table('reviews')
            ->join('users', 'users.id', '=', 'reviews.user_id')
            ->join('products', 'products.id', '=', 'reviews.product_id')
            ->where('reviews.is_hidden', false)
            ->whereNull('products.deleted_at')
            ->orderByDesc('reviews.created_at')
            ->limit(3)
            ->select([
                'reviews.id',
                'reviews.rating',
                'reviews.comment as quote',
                'users.name as customer_name',
                'products.id as product_id',
                'products.name as bike_name',
                'products.slug as product_slug',
            ])
            ->get()
            ->map(function ($review) {
                $image = DB::table('product_images')
                    ->where('product_id', $review->product_id)
                    ->orderBy('sort_order')
                    ->value('url');

                return [
                    'id' => $review->id,
                    'rating' => (int) $review->rating,
                    'quote' => $review->quote,
                    'customer' => $review->customer_name . ', đã mua hàng',
                    'bike_name' => $review->bike_name,
                    'product_slug' => $review->product_slug,
                    'image' => $this->resolveLocalImage($image),
                ];
            })
            ->values();

        return response()->json([
            'data' => [
                'featured_bikes' => $featuredBikes,
                'accessories' => $accessories,
                'reviews' => $reviews,
            ],
        ]);
    }

    public function navigation(): JsonResponse
    {
        $bicycleCategories = DB::table('categories')
            ->where('type', 'bicycle')
            ->where('is_active', true)
            ->orderBy('id')
            ->get(['id', 'name', 'slug'])
            ->map(function ($category) {
                $brands = DB::table('brands')
                    ->join('products', 'products.brand_id', '=', 'brands.id')
                    ->where('products.category_id', $category->id)
                    ->where('products.is_active', true)
                    ->whereNull('products.deleted_at')
                    ->distinct()
                    ->orderBy('brands.name')
                    ->get(['brands.id', 'brands.name', 'brands.slug']);

                return [
                    'id' => $category->id,
                    'name' => $category->name,
                    'slug' => $category->slug,
                    'brands' => $brands,
                ];
            })
            ->values();

        $accessoryCategories = DB::table('categories')
            ->where('type', 'accessory')
            ->where('is_active', true)
            ->orderBy('id')
            ->get(['id', 'name', 'slug'])
            ->values();

        return response()->json([
            'data' => [
                'bicycle_categories' => $bicycleCategories,
                'accessory_categories' => $accessoryCategories,
            ],
        ]);
    }

    private function fetchProductsByCategoryType(string $type, int $limit)
    {
        $firstImageSubquery = DB::table('product_images')
            ->select('url')
            ->whereColumn('product_images.product_id', 'products.id')
            ->orderBy('sort_order')
            ->limit(1);

        return DB::table('products')
            ->join('categories', 'categories.id', '=', 'products.category_id')
            ->join('brands', 'brands.id', '=', 'products.brand_id')
            ->where('categories.type', $type)
            ->where('categories.is_active', true)
            ->where('products.is_active', true)
            ->whereNull('products.deleted_at')
            ->orderByDesc('products.is_featured')
            ->orderBy('products.id')
            ->limit($limit)
            ->select([
                'products.id',
                'products.name',
                'products.slug',
                'products.price',
                'products.sale_price',
                'brands.name as brand',
                'categories.name as category_name',
                'categories.slug as category_slug',
            ])
            ->selectSub($firstImageSubquery, 'image')
            ->get()
            ->map(fn ($item) => [
                'id' => $item->id,
                'name' => $item->name,
                'slug' => $item->slug,
                'brand' => $item->brand,
                'category_name' => $item->category_name,
                'category_slug' => $item->category_slug,
                'price' => (float) $item->price,
                'sale_price' => $item->sale_price !== null ? (float) $item->sale_price : null,
                'image' => $this->resolveLocalImage($item->image),
            ])
            ->values();
    }

    private function resolveLocalImage(?string $url): ?string
    {
        if (!$url) {
            return null;
        }

        if (str_starts_with($url, '/')) {
            return $url;
        }

        $filename = basename(parse_url($url, PHP_URL_PATH) ?: '');
        if ($filename === '') {
            return $url;
        }

        if ($this->localImageIndex === null) {
            $this->localImageIndex = [];
            $imagesRoot = public_path('images');
            if (is_dir($imagesRoot)) {
                $iterator = new RecursiveIteratorIterator(
                    new RecursiveDirectoryIterator($imagesRoot, RecursiveDirectoryIterator::SKIP_DOTS)
                );
                foreach ($iterator as $file) {
                    if ($file->isFile()) {
                        $relative = str_replace('\\', '/', substr($file->getPathname(), strlen(public_path())));
                        $this->localImageIndex[$file->getFilename()] = $relative;
                    }
                }
            }
        }

        return $this->localImageIndex[$filename] ?? $url;
    }
}
