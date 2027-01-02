<?php

namespace App\Http\Controllers\Api\Chatbot;

use App\Http\Controllers\Controller;
use App\Models\AgentConversation;
use App\Models\AgentConversationMessage;
use App\Services\ChatContextService;
use App\Services\PolicyRagService;
use App\Services\ProductRecommendationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use RuntimeException;

class ChatController extends Controller
{
    public function __invoke(
        Request $request,
        ChatContextService $contextService,
        PolicyRagService $rag,
        ProductRecommendationService $productService
    ): JsonResponse {
        $validated = $request->validate([
            'message' => ['required', 'string', 'max:2000'],
            'conversation_id' => ['nullable', 'uuid'],
        ]);

        $user = $request->user();
        $text = trim($validated['message']);

        if ($text === '') {
            return response()->json(['message' => 'Tin nhắn không được để trống.'], 422);
        }

        if (!empty($validated['conversation_id'])) {
            $conversation = AgentConversation::find($validated['conversation_id']);
            if (!$conversation) {
                return response()->json(['message' => 'Không tìm thấy cuộc hội thoại.'], 404);
            }
            if ((int) $conversation->user_id !== (int) $user->id) {
                return response()->json(['message' => 'Bạn không có quyền truy cập cuộc hội thoại này.'], 403);
            }
        } else {
            $conversation = AgentConversation::create([
                'user_id' => $user->id,
                'title' => Str::limit($text, 80),
            ]);
        }

        $history = $contextService->recentHistory($conversation, 10);
        $historyText = $contextService->formatHistory($history);
        $resolvedQuestion = $contextService->resolveStandaloneQuestion($text, $history);

        AgentConversationMessage::create([
            'conversation_id' => $conversation->id,
            'user_id' => $user->id,
            'role' => 'user',
            'content' => $text,
        ]);

        try {
            $isProduct = $productService->isProductQuestion($resolvedQuestion)
                || $productService->isProductQuestion($text);

            if ($isProduct) {
                $result = $productService->recommend($resolvedQuestion, $historyText);
                $intent = 'product';
            } else {
                $result = $rag->answer($resolvedQuestion, $historyText);
                $intent = 'policy';
            }

            $assistantMessage = AgentConversationMessage::create([
                'conversation_id' => $conversation->id,
                'user_id' => $user->id,
                'role' => 'assistant',
                'content' => $result['reply'] ?? '',
                'metadata' => [
                    'intent' => $intent,
                    'resolved_question' => $resolvedQuestion,
                    'products' => $result['products'] ?? [],
                    'sources' => $result['sources'] ?? [],
                ],
            ]);

            $conversation->touch();

            return response()->json([
                'conversation_id' => $conversation->id,
                'message_id' => $assistantMessage->id,
                'intent' => $intent,
                'reply' => $result['reply'] ?? '',
                'products' => $result['products'] ?? [],
                'sources' => $result['sources'] ?? [],
            ]);
        } catch (RuntimeException $e) {
            return response()->json([
                'conversation_id' => $conversation->id,
                'message' => $e->getMessage(),
            ], 503);
        } catch (\Throwable $e) {
            report($e);
            return response()->json([
                'conversation_id' => $conversation->id,
                'message' => 'Không thể xử lý câu hỏi lúc này.',
            ], 503);
        }
    }
}
