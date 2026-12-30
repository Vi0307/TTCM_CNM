<?php

namespace App\Jobs;

use App\Models\Document;
use App\Models\DocumentChunk;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class ProcessDocumentEmbedding implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function __construct(public Document $document)
    {
    }

    public function handle(): void
    {
        $openaiKey = $this->validKey(env('OPENAI_API_KEY'));
        $geminiKey = $this->validKey(env('GEMINI_API_KEY'));

        if (!$openaiKey && !$geminiKey) {
            Log::warning("No valid API Key found for document embedding (Document ID: {$this->document->id}).");
            $this->document->update(['status' => 'failed', 'error_message' => 'Không có API key embedding hợp lệ.']);
            throw new \RuntimeException('Không có API key embedding hợp lệ.');
        }

        try {
            $provider = env('EMBEDDING_PROVIDER');

            foreach ($this->document->chunks as $chunk) {
                if ($provider === 'openai' && $openaiKey) {
                    $this->getOpenAIEmbedding($chunk, $openaiKey);
                } elseif ($geminiKey) {
                    $this->getGeminiEmbedding($chunk, $geminiKey);
                } else {
                    $this->getOpenAIEmbedding($chunk, $openaiKey);
                }
            }

            $this->document->update([
                'status' => 'ready',
                'error_message' => null,
            ]);
        } catch (\Exception $e) {
            Log::error("Embedding failed for Document {$this->document->id}: " . $e->getMessage());
            $this->document->update([
                'status' => 'failed',
                'error_message' => $e->getMessage(),
            ]);
        }
    }

    protected function validKey(?string $key): ?string
    {
        if (!$key || str_starts_with($key, 'your_')) {
            return null;
        }

        return $key;
    }

    protected function getOpenAIEmbedding(DocumentChunk $chunk, string $key): void
    {
        $response = Http::withToken($key)
            ->timeout(30)
            ->post('https://api.openai.com/v1/embeddings', [
                'model' => 'text-embedding-3-small', // 1536 dims
                'input' => $chunk->content,
            ]);

        if ($response->successful()) {
            $embedding = $response->json('data.0.embedding');
            $this->updateChunkEmbedding($chunk, $embedding);
        } else {
            throw new \Exception("OpenAI API error: " . $response->body());
        }
    }

    protected function getGeminiEmbedding(DocumentChunk $chunk, string $key): void
    {
        $response = Http::timeout(30)
            ->post("https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent?key={$key}", [
                'model' => 'models/gemini-embedding-001',
                'content' => [
                    'parts' => [
                        ['text' => $chunk->content],
                    ],
                ],
                'outputDimensionality' => 1536,
            ]);

        if ($response->successful()) {
            $embedding = $response->json('embedding.values');
            if (!is_array($embedding) || count($embedding) !== 1536) {
                throw new \Exception('Gemini embedding trả về số chiều không hợp lệ.');
            }
            $this->updateChunkEmbedding($chunk, $embedding);
        } else {
            throw new \Exception('Gemini API error: ' . ($response->json('error.message') ?? $response->body()));
        }
    }

    protected function updateChunkEmbedding(DocumentChunk $chunk, array $embedding): void
    {
        $embeddingString = '[' . implode(',', $embedding) . ']';
        \Illuminate\Support\Facades\DB::statement(
            "UPDATE document_chunks SET embedding = ?::vector WHERE id = ?",
            [$embeddingString, $chunk->id]
        );
    }
}
