
<?php

namespace App\Http\Controllers\Api\User;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;

class ProductController extends Controller
{
    private ?array $localImageIndex = null;

    public function index(Request $request): JsonResponse
    {
        $type = $request->string('type')->toString() === 'accessory' ? 'accessory' : 'bicycle';
        $sort = $request->string('sort')->toString();
        $search = mb_strtolower(trim($request->string('q')->toString()));
        $perPage = max(1, min(36, (int) $request->input('per_page', 9)));

        $categorySlugs = $this->parseCsvParam($request->string('category')->toString());
        $brandSlugs = $this->parseCsvParam($request->string('brand')->toString());
        $priceRanges = $this->parseCsvParam($request->string('price')->toString());

        $stockSubquery = DB::table('product_variants')
            ->selectRaw('COALESCE(SUM(stock), 0)')
            ->whereColumn('product_variants.product_id', 'products.id')
            ->where('product_variants.is_active', true);

        $firstImageSubquery = DB::table('product_images')
            ->select('url')
            ->whereColumn('product_images.product_id', 'products.id')
            ->orderBy('sort_order')
            ->orderBy('id')
            ->limit(1);

        $query = DB::table('products')
            ->join('categories', 'categories.id', '=', 'products.category_id')
            ->join('brands', 'brands.id', '=', 'products.brand_id')
            ->where('categories.type', $type)
            ->where('categories.is_active', true)
            ->where('products.is_active', true)
            ->whereNull('products.deleted_at');

        if ($categorySlugs !== []) {
            $query->whereIn('categories.slug', $categorySlugs);
        }

        if ($brandSlugs !== []) {
            $query->whereIn('brands.slug', $brandSlugs);
        }

        if ($search !== '') {
            $keyword = '%' . $search . '%';
            $query->where(function ($sub) use ($keyword) {
                $sub->whereRaw('LOWER(products.name) LIKE ?', [$keyword])
                    ->orWhereRaw('LOWER(brands.name) LIKE ?', [$keyword])
                    ->orWhereRaw('LOWER(categories.name) LIKE ?', [$keyword]);
            });
        }

        if ($priceRanges !== []) {
            $query->where(function ($sub) use ($priceRanges) {
                foreach ($priceRanges as $range) {
                    $effectivePriceSql = 'COALESCE(products.sale_price, products.price)';
                    if ($range === 'under-5') {
                        $sub->orWhereRaw("{$effectivePriceSql} < ?", [5000000]);
                    } elseif ($range === '5-to-15') {
                        $sub->orWhereRaw("{$effectivePriceSql} >= ? AND {$effectivePriceSql} < ?", [5000000, 15000000]);
                    } elseif ($range === 'over-15') {
                        $sub->orWhereRaw("{$effectivePriceSql} >= ?", [15000000]);
                    }
                }
            });
        }

        if ($sort === 'price-asc') {
            $query->orderByRaw('COALESCE(products.sale_price, products.price) ASC');
        } elseif ($sort === 'price-desc') {
            $query->orderByRaw('COALESCE(products.sale_price, products.price) DESC');
        } else {
            $query->orderByDesc('products.id');
        }

        $paginator = $query
            ->select([
                'products.id',
                'products.name',
                'products.slug',
                'products.price',
                'products.sale_price',
                'brands.name as brand',
                'brands.slug as brand_slug',
                'categories.name as category_name',
                'categories.slug as category_slug',
            ])
            ->selectSub($stockSubquery, 'stock')
            ->selectSub($firstImageSubquery, 'image')
            ->paginate($perPage);

        $items = collect($paginator->items())
            ->map(fn ($item) => [
                'id' => $item->id,
                'type' => $type,
                'name' => $item->name,
                'slug' => $item->slug,
                'brand' => $item->brand,
                'brand_slug' => $item->brand_slug,
                'category_name' => $item->category_name,
                'category_slug' => $item->category_slug,
                'price' => (float) $item->price,
                'sale_price' => $item->sale_price !== null ? (float) $item->sale_price : null,
                'stock' => (int) $item->stock,
                'image' => $this->resolveLocalImage($item->image),
            ])
            ->values();

        $categories = DB::table('categories')
            ->where('type', $type)
            ->where('is_active', true)
            ->orderBy('id')
            ->get(['id', 'name', 'slug'])
            ->values();

        $brands = DB::table('brands')
            ->join('products', 'products.brand_id', '=', 'brands.id')
            ->join('categories', 'categories.id', '=', 'products.category_id')
            ->where('categories.type', $type)
            ->where('categories.is_active', true)
            ->where('products.is_active', true)
            ->whereNull('products.deleted_at')
            ->distinct()
            ->orderBy('brands.name')
            ->get(['brands.id', 'brands.name', 'brands.slug'])
            ->values();

        return response()->json([
            'data' => [
                'items' => $items,
                'pagination' => [
                    'current_page' => $paginator->currentPage(),
                    'last_page' => $paginator->lastPage(),
                    'per_page' => $paginator->perPage(),
                    'total' => $paginator->total(),
                ],
                'filters' => [
                    'categories' => $categories,
                    'brands' => $brands,
                ],
            ],
        ]);
    }

    private function parseCsvParam(string $value): array
    {
        if (trim($value) === '') {
            return [];
        }

        return array_values(array_filter(array_map('trim', explode(',', $value))));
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
