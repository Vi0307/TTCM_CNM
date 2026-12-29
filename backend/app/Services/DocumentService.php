<?php

namespace App\Services;

use App\Jobs\ProcessDocumentEmbedding;
use App\Models\Document;
use App\Models\DocumentChunk;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class DocumentService
{
    public function uploadAndProcess(UploadedFile $file): Document
    {
        $extension = $file->getClientOriginalExtension();
        $allowedExtensions = ['txt', 'md']; // Support for pdf, docx can be added later

        if (!in_array(strtolower($extension), $allowedExtensions)) {
            throw new \Exception('Chỉ hỗ trợ file .txt và .md');
        }

        $content = $file->get();
        $hash = hash('sha256', $content);

        // Check if file already exists
        $existingDocument = Document::where('file_hash', $hash)->first();
        if ($existingDocument) {
            throw new \Exception('Tài liệu này đã được tải lên trước đó.');
        }

        // Save file
        $filename = Str::uuid() . '.' . $extension;
        $path = $file->storeAs('public/documents', $filename);

        $document = DB::transaction(function () use ($file, $hash, $path, $content) {
            $document = Document::create([
                'filename' => $file->getClientOriginalName(),
                'content_type' => $file->getClientMimeType(),
                'file_hash' => $hash,
                'storage_path' => $path,
                'status' => 'processing',
                'chunk_count' => 0,
            ]);

            $this->chunkDocument($document, $content);

            return $document;
        });

        // Dispatch after transaction commits so the queue worker always sees the committed document & chunks.
        ProcessDocumentEmbedding::dispatch($document);

        return $document;
    }

    protected function chunkDocument(Document $document, string $content): void
    {
        // Simple chunking logic: split by double newlines or fixed size
        // For now, let's split by ~1000 characters with some overlap, or paragraphs
        $chunks = $this->splitIntoChunks($content, 1000, 200);
        $chunkCount = 0;

        foreach ($chunks as $index => $chunkText) {
            DocumentChunk::create([
                'document_id' => $document->id,
                'chunk_index' => $index,
                'content' => $chunkText,
                'metadata' => [
                    'source' => $document->filename,
                    'length' => strlen($chunkText),
                ],
                // We'll update search_vector using raw SQL to use PostgreSQL tsvector
            ]);
            $chunkCount++;
        }

        $document->update(['chunk_count' => $chunkCount]);

        // Update search_vector for all chunks of this document
        if (config('database.default') === 'pgsql') {
            DB::statement("UPDATE document_chunks SET search_vector = to_tsvector('english', content) WHERE document_id = ?", [$document->id]);
        }
    }

    protected function splitIntoChunks(string $text, int $chunkSize, int $overlap): array
    {
        $chunks = [];
        $length = mb_strlen($text);
        
        if ($length <= $chunkSize) {
            return [$text];
        }

        $start = 0;
        while ($start < $length) {
            $end = min($start + $chunkSize, $length);
            $chunks[] = mb_substr($text, $start, $end - $start);
            $start += ($chunkSize - $overlap);
        }

        return $chunks;
    }

    public function deleteDocument(Document $document): bool
    {
        return DB::transaction(function () use ($document) {
            // Delete file
            Storage::delete($document->storage_path);
            
            // Chunks will be deleted by cascade
            return $document->delete();
        });
    }
}
