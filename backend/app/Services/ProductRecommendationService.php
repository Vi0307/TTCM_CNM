<?php

namespace App\Services;

use App\Models\Brand;
use App\Models\Product;
use Illuminate\Support\Facades\Http;

class ProductRecommendationService
{
    private const RESULT_LIMIT = 3;

    public function isProductQuestion(string $message): bool
    {
        $text = mb_strtolower(trim($message));

        // Policy/service questions stay on document RAG even if they mention a bike.
        if (preg_match('/bảo hành|đổi\s*trả|đổi\s*hàng|hoàn tiền|giao hàng|vận chuyển|thanh toán|đơn hàng|hủy đơn|chính sách|bảo dưỡng|căn chỉnh|sửa chữa|hotline|liên hệ|địa chỉ/iu', $text)) {
            return false;
        }

        if (preg_match('/xe đạp|\bxe\b|phụ kiện|phụ tùng|bộ khung|khung xe|bộ phanh|phanh dầu|phanh đĩa|phanh chữ u|phanh má|bộ truyền động|truyền động|groupset|ghi đông|chọn xe|chọn size|chiều cao|ngân sách|tư vấn|tầm giá|mẫu xe|mẫu nào/iu', $text)) {
            return true;
        }

        // Allow a customer to search using only a brand name without hard-coding the catalog.
        foreach (Brand::query()->pluck('name') as $brandName) {
            $brandName = mb_strtolower(trim((string) $brandName));
            if ($brandName !== '' && mb_strpos($text, $brandName) !== false) {
                return true;
            }
        }

        return false;
    }

    public function recommend(string $message, string $historyText = ''): array
    {
        $constraints = $this->extractConstraints($message);

        $products = Product::query()
            ->where('is_active', true)
            ->whereHas('category', function ($query) use ($constraints) {
                $query->where('is_active', true);
                if ($constraints['category_slug'] !== null) {
                    $query->where('slug', $constraints['category_slug']);
                } elseif ($constraints['type'] !== null) {
                    $query->where('type', $constraints['type']);
                }
            })
            ->with([
                'category',
                'brand',
                'images',
                'variants' => fn ($query) => $query
                    ->where('is_active', true)
                    ->where('stock', '>', 0),
            ])
            ->get();
        $catalogHasProducts = $products->isNotEmpty();

        $terms = $this->searchTerms($message);
        $candidates = [];
        $heightDataAvailable = false;

        foreach ($products as $product) {
            $inStockVariants = $product->variants;
            if ($inStockVariants->isEmpty()) {
                continue;
            }
            if ($constraints['height'] !== null && $inStockVariants->contains(
                fn ($variant) => $variant->min_height !== null && $variant->max_height !== null
            )) {
                $heightDataAvailable = true;
            }

            $price = $product->sale_price !== null
                ? (float) $product->sale_price
                : (float) $product->price;

            if ($constraints['min_price'] !== null && $price < $constraints['min_price']) {
                continue;
            }
            if ($constraints['max_price'] !== null && $price > $constraints['max_price']) {
                continue;
            }

            $matchingVariants = $inStockVariants;
            if ($constraints['height'] !== null) {
                $boundedVariants = $inStockVariants->filter(
                    fn ($variant) => $variant->min_height !== null && $variant->max_height !== null
                );
                // Never claim height fit for variants whose height range is missing.
                $matchingVariants = $boundedVariants->filter(
                    fn ($variant) => $constraints['height'] >= $variant->min_height
                        && $constraints['height'] <= $variant->max_height
                )->values();

                if ($matchingVariants->isEmpty()) {
                    continue;
                }
            }

            $haystack = mb_strtolower(implode(' ', array_filter([
                $product->name,
                $product->description,
                $product->terrain,
                $product->category?->name,
                $product->brand?->name,
                is_array($product->specifications)
                    ? json_encode($product->specifications, JSON_UNESCAPED_UNICODE)
                    : (string) $product->specifications,
            ])));

            $score = 0;
            foreach ($terms as $term) {
                if (mb_strpos($haystack, $term) !== false) {
                    $score += mb_strpos(mb_strtolower((string) $product->name), $term) !== false ? 3 : 1;
                }
            }

            $variantPayload = $matchingVariants->map(fn ($variant) => [
                'size' => $variant->size,
                'color' => $variant->color,
                'stock' => (int) $variant->stock,
                'min_height' => $variant->min_height === null ? null : (int) $variant->min_height,
                'max_height' => $variant->max_height === null ? null : (int) $variant->max_height,
            ])->values()->all();

            $candidates[] = [
                '_score' => $score,
                'id' => $product->id,
                'name' => $product->name,
                'slug' => $product->slug,
                'brand' => $product->brand?->name,
                'category' => $product->category?->name,
                'category_type' => $product->category?->type,
                'description' => $product->description,
                'terrain' => $product->terrain,
                'specifications' => $product->specifications,
                'effective_price' => $price,
                'image' => $product->images->first()?->url,
                'available_sizes' => $matchingVariants->pluck('size')->filter()->unique()->values()->all(),
                'available_variants' => $variantPayload,
                'stock' => (int) $matchingVariants->sum('stock'),
                'height_match' => $constraints['height'] === null ? null : true,
                'requested_height' => $constraints['height'],
            ];
        }

        usort($candidates, function (array $left, array $right) use ($constraints) {
            if ($left['_score'] !== $right['_score']) {
                return $right['_score'] <=> $left['_score'];
            }
            if ($constraints['max_price'] !== null || $constraints['min_price'] !== null) {
                return $left['effective_price'] <=> $right['effective_price'];
            }
            return $right['stock'] <=> $left['stock'];
        });

        $recommendations = array_slice($candidates, 0, self::RESULT_LIMIT);
        foreach ($recommendations as &$recommendation) {
            unset($recommendation['_score']);
        }
        unset($recommendation);

        if ($recommendations === []) {
            return [
                'reply' => $this->notFoundReply($constraints, $heightDataAvailable, $catalogHasProducts),
                'products' => [],
            ];
        }

        return [
            'reply' => $this->generateAdvice($message, $recommendations, $constraints, $historyText),
            'products' => $recommendations,
        ];
    }

    private function extractConstraints(string $message): array
    {
        $text = mb_strtolower($message);
        $minPrice = null;
        $maxPrice = null;

        if (preg_match('/(?:từ\s*)?(\d+(?:[.,]\d+)?)\s*(?:(triệu|trđ|tr)\s*)?(?:đến|tới|[-–])\s*(\d+(?:[.,]\d+)?)\s*(triệu|trđ|tr)/iu', $text, $range)) {
            $minPrice = $this->amountToVnd($range[1], $range[2] ?: $range[4]);
            $maxPrice = $this->amountToVnd($range[3], $range[4]);
        } elseif (preg_match('/(dưới|tối đa|không quá|trên|từ)\s*(\d{1,3}(?:[.,]\d{3})+)\s*(?:đồng|vnđ|vnd|đ)/iu', $text, $boundCurrency)) {
            $amount = (float) preg_replace('/\D/', '', $boundCurrency[2]);
            if (in_array(mb_strtolower($boundCurrency[1]), ['trên', 'từ'], true)) {
                $minPrice = $amount;
            } else {
                $maxPrice = $amount;
            }
        } elseif (preg_match('/(dưới|tối đa|không quá|trên|từ)\s*(\d+(?:[.,]\d+)?)\s*(triệu|trđ|tr|triệu đồng|đồng|vnđ|vnd|đ)?/iu', $text, $bound)) {
            $amount = $this->amountToVnd($bound[2], $bound[3] ?? '');
            if (in_array(mb_strtolower($bound[1]), ['trên', 'từ'], true)) {
                $minPrice = $amount;
            } else {
                $maxPrice = $amount;
            }
        } elseif (preg_match('/(\d+(?:[.,]\d+)?)\s*(triệu|trđ|tr)\b/iu', $text, $amount)) {
            $maxPrice = $this->millionAmount($amount[1]);
        } elseif (preg_match('/(\d{1,3}(?:[.,]\d{3})+)\s*(?:đồng|vnđ|vnd|đ)\b/iu', $text, $amount)) {
            $maxPrice = (float) preg_replace('/\D/', '', $amount[1]);
        }

        $height = $this->extractHeight($text);
        $categorySlug = $this->extractCategorySlug($text);
        $type = null;
        if ($categorySlug !== null) {
            $type = in_array($categorySlug, ['bo-khung', 'bo-phanh', 'bo-truyen-dong', 'ghi-dong'], true)
                ? 'accessory'
                : 'bicycle';
        } elseif (preg_match('/phụ kiện|phụ tùng|bộ khung|khung xe|bộ phanh|phanh dầu|phanh đĩa|phanh chữ u|phanh má|bộ truyền động|truyền động|groupset|ghi đông|đèn xe|mũ bảo hiểm|khóa xe/iu', $text)) {
            $type = 'accessory';
        } elseif (preg_match('/(?:^|[^\p{L}\p{N}])xe(?:[^\p{L}\p{N}]|$)|xe đạp|xe địa hình|xe đua|xe đường phố|xe gấp|chọn xe/iu', $text)) {
            $type = 'bicycle';
        }

        return [
            'min_price' => $minPrice,
            'max_price' => $maxPrice,
            'height' => $height,
            'type' => $type,
            'category_slug' => $categorySlug,
        ];
    }

    private function extractCategorySlug(string $text): ?string
    {
        $map = [
            'bo-khung' => '/bộ khung|khung sườn|khung carbon/iu',
            'bo-phanh' => '/bộ phanh|phanh dầu|phanh đĩa|phanh chữ u|phanh má/iu',
            'bo-truyen-dong' => '/bộ truyền động|truyền động|groupset/iu',
            'ghi-dong' => '/ghi đông|tay lái/iu',
            'xe-dap-dia-hinh' => '/xe(?:\s+đạp)?\s+địa hình|\bmtb\b/iu',
            'xe-dap-dua' => '/xe(?:\s+đạp)?\s+đua|\broad\b/iu',
            'xe-dap-duong-pho' => '/xe(?:\s+đạp)?\s+(?:đường\s+)?phố|touring|city/iu',
            'xe-dap-gap' => '/xe(?:\s+đạp)?\s+gấp|folding/iu',
        ];

        foreach ($map as $slug => $pattern) {
            if (preg_match($pattern, $text)) {
                return $slug;
            }
        }

        return null;
    }

    private function extractHeight(string $text): ?int
    {
        if (preg_match('/(?<!\d)(\d)\s*m\s*(\d{2})(?!\d)/iu', $text, $mixed)) {
            return ((int) $mixed[1] * 100) + (int) $mixed[2];
        }

        if (!preg_match('/(?:cao|chiều cao)\s*(?:là\s*)?(\d+(?:[.,]\d+)?)\s*(cm|m)?/iu', $text, $match)) {
            return null;
        }

        $value = (float) str_replace(',', '.', $match[1]);
        $unit = mb_strtolower($match[2] ?? '');
        if ($unit === 'm' || ($unit === '' && $value > 0 && $value <= 2.5)) {
            $value *= 100;
        }
        $height = (int) round($value);

        return $height >= 80 && $height <= 230 ? $height : null;
    }

    private function millionAmount(string $value): float
    {
        return (float) str_replace(',', '.', $value) * 1_000_000;
    }

    private function amountToVnd(string $value, string $unit): float
    {
        if (preg_match('/triệu|trđ|^tr$/iu', $unit)) {
            return $this->millionAmount($value);
        }
        return (float) preg_replace('/\D/', '', $value);
    }

    private function searchTerms(string $message): array
    {
        $normalized = mb_strtolower($message);
        preg_match_all('/[\p{L}]{2,}/u', $normalized, $matches);
        $stopWords = [
            'mình', 'tôi', 'em', 'anh', 'chị', 'bạn', 'muốn', 'cần', 'tìm', 'giúp', 'với',
            'cho', 'một', 'chiếc', 'cái', 'nào', 'nhé', 'ạ', 'là', 'có', 'đang', 'để', 'và',
            'xe', 'đạp', 'phù', 'hợp', 'tư', 'vấn', 'ngân', 'sách', 'chiều', 'cao', 'tầm',
            'dưới', 'trên', 'khoảng', 'triệu', 'đồng', 'size', 'cm', 'mình',
        ];
        return array_values(array_unique(array_filter(
            $matches[0] ?? [],
            fn ($term) => !in_array($term, $stopWords, true)
        )));
    }

    private function notFoundReply(array $constraints, bool $heightDataAvailable, bool $catalogHasProducts): string
    {
        if (!$catalogHasProducts) {
            $itemType = $constraints['type'] === 'accessory' ? 'phụ kiện' : 'xe đạp';
            return "Catalog hiện chưa có {$itemType} đang hoạt động để gợi ý. Bạn thử lại sau khi cửa hàng cập nhật sản phẩm nhé.";
        }
        if ($constraints['height'] !== null && !$heightDataAvailable) {
            return 'Catalog hiện chưa có dữ liệu chiều cao phù hợp để xác nhận size. Bạn cho mình biết ngân sách hoặc muốn xem mẫu nào để mình tư vấn thêm nhé.';
        }
        if ($constraints['height'] !== null) {
            return 'Mình chưa tìm thấy mẫu còn hàng có khoảng chiều cao phù hợp trong catalog. Bạn muốn xem thêm mẫu chưa có dữ liệu size theo chiều cao không?';
        }
        if ($constraints['max_price'] !== null || $constraints['min_price'] !== null) {
            return 'Mình chưa tìm thấy sản phẩm còn hàng phù hợp với khoảng giá đó. Bạn muốn thử ngân sách khác không?';
        }
        return 'Mình chưa tìm thấy sản phẩm phù hợp trong catalog hiện tại. Bạn cho mình thêm ngân sách hoặc nhu cầu sử dụng nhé.';
    }

    private function generateAdvice(string $question, array $products, array $constraints, string $historyText = ''): string
    {
        $fallback = $constraints['height'] !== null
            ? "Mình đã lọc các mẫu còn hàng có variant ghi nhận phù hợp chiều cao {$constraints['height']} cm. Xem size và giá hiện tại trên từng thẻ sản phẩm nhé."
            : 'Dựa trên catalog và nhu cầu bạn nêu, đây là một số mẫu còn hàng để bạn tham khảo. Giá và size hiện có được hiển thị trên từng thẻ.';

        $key = config('services.gemini.api_key');
        if (!$key) {
            return $fallback;
        }

        $catalogContext = json_encode($products, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $heightNote = $constraints['height'] !== null
            ? "Chiều cao khách: {$constraints['height']} cm. Chỉ dựa vào available_variants đã lọc để nói về độ vừa size."
            : 'Khách chưa cung cấp chiều cao; không kết luận size nào vừa.';
        $historySection = $historyText !== '' ? "\n\nLỊCH SỬ HỘI THOẠI GẦN ĐÂY:\n{$historyText}" : '';
        $prompt = "Bạn là nhân viên tư vấn xe đạp và phụ kiện của cửa hàng. Trả lời ngắn gọn bằng tiếng Việt dựa DUY NHẤT trên catalog JSON bên dưới. Giải thích mẫu nào hợp nhu cầu trong câu hỏi và vì sao, chỉ khi description, terrain hoặc specifications có dữ liệu chứng minh. Không bịa sản phẩm, giá, tồn kho, size hoặc thông số; không tự kết luận phụ kiện tương thích nếu catalog không ghi rõ. Không lặp giá/size nếu không cần vì thẻ sản phẩm sẽ hiển thị dữ liệu chính xác. Nếu thiếu dữ liệu để kết luận, nói rõ giới hạn và hỏi thêm một câu phù hợp. {$heightNote} Answer in at most 3 short sentences. Do not use Markdown, asterisks, numbered lists, or repeat product names, prices, or sizes already shown on product cards.{$historySection}\n\nCÂU HỎI: {$question}\n\nCATALOG JSON:\n{$catalogContext}";

        try {
            $response = Http::connectTimeout(5)->timeout(20)->post(
                'https://generativelanguage.googleapis.com/v1beta/models/'.config('services.gemini.chat_model').':generateContent?key='.urlencode($key),
                [
                    'contents' => [['parts' => [['text' => $prompt]]]],
                    'generationConfig' => ['temperature' => 0.15, 'maxOutputTokens' => 500],
                ]
            );
            if (!$response->successful()) {
                return $fallback;
            }
            $candidate = $response->json('candidates.0');
            if (($candidate['finishReason'] ?? null) === 'MAX_TOKENS') {
                return $fallback;
            }
            $reply = trim((string) ($candidate['content']['parts'][0]['text'] ?? ''));
            $reply = str_replace(['\\*\\*', '**', '\\*', '*'], '', $reply);
            return $reply !== '' ? $reply : $fallback;
        } catch (\Throwable) {
            // Do not log the exception: the request URL contains the Gemini API key.
            return $fallback;
        }
    }
}
