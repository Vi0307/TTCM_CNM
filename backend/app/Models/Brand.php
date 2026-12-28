<?php

// Model đại diện cho bảng brands (thương hiệu xe đạp và phụ kiện).

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Brand extends Model
{
    protected $fillable = [
        'name',
        'slug',
        'logo',
    ];

    protected function casts(): array
    {
        return [
            'products_count' => 'integer',
        ];
    }
}
