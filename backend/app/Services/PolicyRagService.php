<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use RuntimeException;

class PolicyRagService
{
    public function answer(string $question, string $historyText = ''): array
    {
        $key = config('services.gemini.api_key');
        if (!$key) {
            throw new RuntimeException('Dịch vụ trả lời hiện chưa được cấu hình.');
        }

        $embedding = $this->embed($question, $key);
        $sources = $this->search($question, $embedding);
        if ($sources === []) {
            return ['reply' => 'Tài liệu cửa hàng chưa đề cập thông tin này.', 'sources' => []];
        }

        $context = collect($sources)->map(fn ($source, $index) => "[Nguồn ".($index + 1)." | {$source['filename']} | chunk {$source['chunk_index']}]\n{$source['content']}")->implode("\n\n");
        $historySection = $historyText !== '' ? "\n\nLỊCH SỬ HỘI THOẠI GẦN ĐÂY:\n{$historyText}" : '';
        $prompt = "Bạn là trợ lý chính sách của cửa hàng. Chỉ trả lời dựa trên NGỮ CẢNH bên dưới. Nếu ngữ cảnh không nêu câu trả lời, trả lời chính xác: Tài liệu cửa hàng chưa đề cập thông tin này. Không suy đoán hoặc dùng kiến thức bên ngoài. Trả lời bằng tiếng Việt, ngắn gọn.\n\nNGỮ CẢNH:\n{$context}{$historySection}\n\nCÂU HỎI HIỆN TẠI: {$question}";

        try {
            $response = Http::connectTimeout(5)->timeout(25)->retry(2, 500, null, false)
                ->post('https://generativelanguage.googleapis.com/v1beta/models/'.config('services.gemini.chat_model').':generateContent?key='.urlencode($key), [
                    'contents' => [['parts' => [['text' => $prompt]]]],
                    'generationConfig' => ['temperature' => 0.1, 'maxOutputTokens' => 700],
                ]);
            if (!$response->successful()) {
                throw new RuntimeException('Dịch vụ trả lời đang gặp lỗi.');
            }
            $reply = trim((string) $response->json('candidates.0.content.parts.0.text'));
            if ($reply === '') {
                throw new RuntimeException('Dịch vụ trả lời không trả về nội dung.');
            }
            return ['reply' => $reply, 'sources' => $sources];
        } catch (RuntimeException $e) {
            throw $e;
        } catch (\Throwable $e) {
            // Do not report the raw exception because the request URL contains the Gemini API key.
            throw new RuntimeException('Không thể kết nối dịch vụ trả lời lúc này.');
        }
    }

    private function embed(string $text, string $key): array
    {
        try {
            $response = Http::connectTimeout(5)->timeout(25)->retry(2, 500, null, false)
                ->post('https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent?key='.urlencode($key), [
                    'model' => 'models/gemini-embedding-001',
                    'content' => ['parts' => [['text' => $text]]],
                    'outputDimensionality' => 1536,
                ]);
            $values = $response->json('embedding.values');
            if (!$response->successful() || !is_array($values) || count($values) !== 1536) {
                throw new RuntimeException('Không thể tạo embedding cho câu hỏi.');
            }
            return $values;
        } catch (RuntimeException $e) {
            throw $e;
        } catch (\Throwable) {
            throw new RuntimeException('Không thể kết nối dịch vụ embedding lúc này.');
        }
    }

    private function search(string $question, array $embedding): array
    {
        $vector = '['.implode(',', $embedding).']';
        $rows = DB::select(<<<'SQL'
            SELECT dc.document_id, d.filename, dc.chunk_index, dc.content,
                   (1 - (dc.embedding <=> ?::vector)) AS vector_score,
                   ts_rank(dc.search_vector, plainto_tsquery('english', ?)) AS text_score,
                   (0.75 * (1 - (dc.embedding <=> ?::vector)) + 0.25 * ts_rank(dc.search_vector, plainto_tsquery('english', ?))) AS score
            FROM document_chunks dc
            JOIN documents d ON d.id = dc.document_id
            WHERE d.status = 'ready' AND dc.embedding IS NOT NULL
              AND (1 - (dc.embedding <=> ?::vector)) > 0.60
            ORDER BY score DESC
            LIMIT 5
            SQL, [$vector, $question, $vector, $question, $vector]);

        return array_map(fn ($row) => [
            'document_id' => $row->document_id,
            'filename' => $row->filename,
            'chunk_index' => (int) $row->chunk_index,
            'content' => $row->content,
            'score' => round((float) $row->score, 4),
        ], $rows);
    }
}
