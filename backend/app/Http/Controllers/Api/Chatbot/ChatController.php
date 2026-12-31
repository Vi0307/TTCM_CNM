<?php

namespace App\Http\Controllers\Api\Chatbot;

use App\Http\Controllers\Controller;
use App\Services\PolicyRagService;
use App\Services\ProductRecommendationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;

class ChatController extends Controller
{
    public function __invoke(
        Request $request,
        PolicyRagService $rag,
        ProductRecommendationService $productService
    ): JsonResponse
    {
        $validated = $request->validate([
            'message' => ['required', 'string', 'max:2000'],
        ]);

        $text = trim($validated['message']);

        try {
            if ($productService->isProductQuestion($text)) {
                return response()->json($productService->recommend($text));
            }

            return response()->json($rag->answer($text));
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 503);
        } catch (\Throwable $e) {
            report($e);
            return response()->json(['message' => 'Không thể xử lý câu hỏi lúc này.'], 503);
        }
    }
}
