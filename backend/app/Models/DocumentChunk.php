<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class DocumentChunk extends Model
{
    public $timestamps = false;
    protected $fillable = ['document_id', 'chunk_index', 'content', 'page_number', 'section_title', 'metadata', 'embedding', 'search_vector'];

    protected $casts = [
        'metadata' => 'array',
    ];

    public function document(): BelongsTo
    {
        return $this->belongsTo(Document::class);
    }
}
