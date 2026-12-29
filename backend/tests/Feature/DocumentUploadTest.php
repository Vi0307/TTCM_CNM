<?php

namespace Tests\Feature;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DocumentUploadTest extends TestCase
{
    use RefreshDatabase;

    public function test_can_upload_document()
    {
        $this->withoutMiddleware();
        Storage::fake('public');
        
        $file = UploadedFile::fake()->create('policy.txt', 100, 'text/plain');

        $response = $this->postJson('/api/admin/chatbot/documents', [
            'file' => $file,
        ]);

        if ($response->status() !== 201) {
            fwrite(STDERR, print_r($response->json(), TRUE));
        }

        $response->assertStatus(201);
        $this->assertDatabaseHas('documents', ['filename' => 'policy.txt']);
        
        $document = \App\Models\Document::where('filename', 'policy.txt')->first();
        $this->assertGreaterThan(0, $document->chunks()->count());
    }
}
