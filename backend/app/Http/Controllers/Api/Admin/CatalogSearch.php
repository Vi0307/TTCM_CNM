<?php

// Tìm theo tên và slug cho danh mục, thương hiệu và sản phẩm.

namespace App\Http\Controllers\Api\Admin;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;

final class CatalogSearch
{
    public static function apply(Builder $query, Request $request): void
    {
        $filters = $request->validate([
            'search' => 'nullable|string|max:255',
        ], [
            'search.string' => 'Từ khóa tìm kiếm phải là chuỗi ký tự.',
            'search.max' => 'Từ khóa tìm kiếm không được vượt quá 255 ký tự.',
        ]);
        $term = trim($filters['search'] ?? '');
        if ($term === '') {
            return;
        }

        // LIKE dùng % và _ làm ký tự đại diện. Dùng ! để tìm đúng ký tự người dùng nhập.
        $pattern = '%'.strtr(mb_strtolower($term), ['!' => '!!', '%' => '!%', '_' => '!_']).'%';
        $query->where(function ($q) use ($pattern) {
            $q->whereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$pattern])
                ->orWhereRaw("LOWER(slug) LIKE ? ESCAPE '!'", [$pattern]);
        });
    }
}
