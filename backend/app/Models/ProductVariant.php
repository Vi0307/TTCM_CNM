<?php

// Model đại diện cho bảng product_variants (biến thể size, màu, tồn kho và chiều cao phù hợp của sản phẩm).

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProductVariant extends Model
{
    protected $fillable = [
        'product_id',
        'size',
        'color',
        'stock',
        'min_height',
        'max_height',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'product_id' => 'integer',
            'stock' => 'integer',
            'min_height' => 'integer',
            'max_height' => 'integer',
            'is_active' => 'boolean',
        ];
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}
