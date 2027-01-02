<?php

namespace App\Services;

use App\Models\AgentConversation;
use Illuminate\Support\Facades\Http;

class ChatContextService
{
    /**
     * Lấy lịch sử tin nhắn gần nhất theo thứ tự thời gian (không tính tin nhắn vừa gửi nếu loại trừ).
     *
     * @return array<int, array{role: string, content: string, products?: array, sources?: array}>
     */
    public function recentHistory(AgentConversation $conversation, int $limit = 10): array
    {
        return $conversation->messages()
            ->reorder('id', 'desc')
            ->limit($limit)
            ->get()
            ->reverse()
            ->values()
            ->map(function ($msg) {
                $entry = [
                    'role' => $msg->role,
                    'content' => (string) $msg->content,
                ];

                if (is_array($msg->metadata)) {
                    if (!empty($msg->metadata['products'])) {
                        $entry['products'] = array_map(fn ($p) => [
                            'name' => $p['name'] ?? '',
                            'brand' => $p['brand'] ?? '',
                            'effective_price' => $p['effective_price'] ?? null,
                            'available_sizes' => $p['available_sizes'] ?? [],
                        ], $msg->metadata['products']);
                    }
                    if (!empty($msg->metadata['intent'])) {
                        $entry['intent'] = $msg->metadata['intent'];
                    }
                }

                return $entry;
            })
            ->all();
    }

    /**
     * Viết lại câu hỏi nối tiếp thành câu truy vấn độc lập đầy đủ ngữ cảnh (chiều cao, ngân sách, loại xe, sản phẩm/chính sách trước đó).
     * Nếu chưa có lịch sử hoặc gọi AI lỗi thì trả lại nguyên câu hỏi gốc.
     */
    public function resolveStandaloneQuestion(string $question, array $history): string
    {
        if ($history === []) {
            return $question;
        }

        $key = config('services.gemini.api_key');
        if (!$key) {
            return $question;
        }

        $historyText = $this->formatHistory($history);
        $prompt = <<<PROMPT
Dựa vào LỊCH SỬ HỘI THOẠI, hãy viết lại CÂU HỎI MỚI thành một câu hỏi tiếng Việt độc lập, đầy đủ ngữ cảnh (giữ lại các ràng buộc như chiều cao, ngân sách, loại xe, tên xe/phụ kiện hoặc chủ đề chính sách nếu câu mới đang hỏi nối tiếp hoặc dùng đại từ như "cái đầu tiên", "mẫu đó", "rẻ hơn", "bảo hành sao").
Nếu câu hỏi mới đã đầy đủ ý hoặc chuyển sang chủ đề hoàn toàn khác, giữ nguyên ý câu hỏi mới.
Chỉ trả về đúng 1 câu hỏi đã viết lại, không giải thích thêm.

LỊCH SỬ HỘI THOẠI:
{$historyText}

CÂU HỎI MỚI: {$question}
PROMPT;

        try {
            $response = Http::connectTimeout(5)->timeout(12)->post(
                'https://generativelanguage.googleapis.com/v1beta/models/'.config('services.gemini.chat_model').':generateContent?key='.urlencode($key),
                [
                    'contents' => [['parts' => [['text' => $prompt]]]],
                    'generationConfig' => ['temperature' => 0.0, 'maxOutputTokens' => 150],
                ]
            );

            if (!$response->successful()) {
                return $question;
            }

            $rewritten = trim((string) $response->json('candidates.0.content.parts.0.text'));
            $rewritten = trim($rewritten, "\"'\n\r ");

            return $rewritten !== '' ? $rewritten : $question;
        } catch (\Throwable) {
            return $question;
        }
    }

    public function formatHistory(array $history): string
    {
        if ($history === []) {
            return '';
        }

        return collect($history)->map(function (array $msg) {
            $speaker = $msg['role'] === 'user' ? 'Khách' : 'Trợ lý';
            $line = "{$speaker}: {$msg['content']}";

            if (!empty($msg['products'])) {
                $names = collect($msg['products'])
                    ->map(fn ($p) => ($p['name'] ?? '').(isset($p['effective_price']) ? ' ('.number_format((float) $p['effective_price'], 0, ',', '.').'đ)' : ''))
                    ->implode('; ');
                if ($names !== '') {
                    $line .= "\n[Sản phẩm đã gợi ý: {$names}]";
                }
            }

            return $line;
        })->implode("\n");
    }
}
