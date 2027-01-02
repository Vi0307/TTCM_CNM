<?php

namespace App\Http\Controllers\Api\Chatbot;

use App\Http\Controllers\Controller;
use App\Models\AgentConversation;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ConversationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $conversations = AgentConversation::query()
            ->where('user_id', $request->user()->id)
            ->withCount('messages')
            ->orderByDesc('updated_at')
            ->get(['id', 'user_id', 'title', 'created_at', 'updated_at']);

        return response()->json([
            'data' => $conversations,
        ]);
    }

    public function show(Request $request, AgentConversation $conversation): JsonResponse
    {
        if ((int) $conversation->user_id !== (int) $request->user()->id) {
            return response()->json(['message' => 'Bạn không có quyền xem cuộc hội thoại này.'], 403);
        }

        $conversation->load('messages');

        return response()->json([
            'data' => $conversation,
        ]);
    }

    public function destroy(Request $request, AgentConversation $conversation): JsonResponse
    {
        if ((int) $conversation->user_id !== (int) $request->user()->id) {
            return response()->json(['message' => 'Bạn không có quyền xóa cuộc hội thoại này.'], 403);
        }

        $conversation->delete();

        return response()->json([
            'message' => 'Xóa cuộc hội thoại thành công.',
        ]);
    }
}
