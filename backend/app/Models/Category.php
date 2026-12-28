<?php

// Model đại diện cho bảng categories (danh mục xe đạp và phụ kiện).

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Category extends Model
{
    public const TYPE_BICYCLE = 'bicycle';
    public const TYPE_ACCESSORY = 'accessory';

    protected $fillable = [
        'name',
        'slug',
        'type',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
            'products_count' => 'integer',
        ];
    }
}
