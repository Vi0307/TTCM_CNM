<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Document extends Model
{
    use HasUuids;

    public $timestamps = false;
    protected $fillable = ['filename', 'content_type', 'file_hash', 'storage_path', 'status', 'error_message', 'chunk_count', 'created_at'];

    public function chunks(): HasMany
    {
        return $this->hasMany(DocumentChunk::class);
    }
}
