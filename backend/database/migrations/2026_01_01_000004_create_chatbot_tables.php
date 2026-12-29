<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('documents', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('filename');
            $table->string('content_type', 100)->nullable();
            $table->string('file_hash')->unique();
            $table->string('storage_path');
            $table->string('status', 20)->default('processing'); // processing, ready, failed
            $table->text('error_message')->nullable();
            $table->integer('chunk_count')->default(0);
            $table->timestamp('created_at')->useCurrent();
        });

        Schema::create('document_chunks', function (Blueprint $table) {
            $table->id();
            $table->foreignUuid('document_id')->constrained('documents')->cascadeOnDelete();
            $table->integer('chunk_index');
            $table->text('content');
            $table->integer('page_number')->nullable();
            $table->string('section_title')->nullable();
            $table->jsonb('metadata')->default('{}');

            $table->unique(['document_id', 'chunk_index']);
        });

        if (config('database.default') === 'pgsql') {
            DB::statement('ALTER TABLE document_chunks ADD COLUMN embedding vector(1536)');
            DB::statement('ALTER TABLE document_chunks ADD COLUMN search_vector tsvector');
            DB::statement('CREATE INDEX idx_document_chunks_search_vector ON document_chunks USING GIN (search_vector)');
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('document_chunks');
        Schema::dropIfExists('documents');
    }
};
