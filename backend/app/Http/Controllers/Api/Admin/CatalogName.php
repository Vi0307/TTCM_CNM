<?php

// Kiểm tra tên trong từng danh sách danh mục hoặc thương hiệu của Admin.

namespace App\Http\Controllers\Api\Admin;

use App\Models\Brand;
use App\Models\Category;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class CatalogName
{
    public static function ensureAvailable(Category|Brand $item, string $name): void
    {
        if ($item->exists && $item->name === $name) {
            return;
        }

        // So sánh bằng PHP vì LOWER của SQLite không xử lý đầy đủ chữ hoa tiếng Việt.
        $normalized = Str::lower(Str::squish($name));
        $others = $item->newQuery();
        if ($item->exists) {
            $others->whereKeyNot($item->getKey());
        }

        foreach ($others->pluck('name') as $other) {
            if (Str::lower(Str::squish($other)) === $normalized) {
                $label = $item instanceof Category ? 'danh mục' : 'thương hiệu';
                throw ValidationException::withMessages(['name' => "Tên {$label} đã tồn tại."]);
            }
        }
    }
}
