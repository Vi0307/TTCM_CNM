<?php

// API và form dùng chung quy tắc size theo slug, không phụ thuộc tên hiển thị.

namespace App\Http\Controllers\Api\Admin;

use App\Models\Category;

final class VariantSize
{
    public static function rule(Category $category): array
    {
        return match ($category->slug) {
            'xe-dap-dia-hinh' => [
                'numeric' => true, 'pattern' => '1[3-9]|2[0-2]',
                'choices' => array_map('strval', range(13, 22)),
                'hint' => 'Cỡ khung tính bằng inch. Ví dụ: 16, 17',
                'message' => 'Xe địa hình dùng size số nguyên từ 13 đến 22, ví dụ 16 hoặc 17.',
            ],
            'xe-dap-duong-pho' => [
                'numeric' => true, 'pattern' => '[45][0-9]|6[0-2]',
                'choices' => array_map('strval', range(40, 62)),
                'hint' => 'Cỡ khung tính bằng cm. Ví dụ: 45, 47, 48',
                'message' => 'Xe đường phố dùng size số nguyên từ 40 đến 62, ví dụ 45 hoặc 47.',
            ],
            'xe-dap-dua' => [
                'pattern' => '[45][0-9]|6[0-2]|XXS|3XS',
                'choices' => ['3XS', 'XXS', ...array_map('strval', range(40, 62))],
                'hint' => 'Cỡ khung (cm) hoặc cỡ chữ. Ví dụ: 49, 51, XXS',
                'message' => 'Xe đua dùng size số nguyên từ 40 đến 62 hoặc XXS, 3XS.',
            ],
            'xe-dap-gap' => [
                'options' => ['14 inch', '16 inch', '20 inch'],
                'hint' => 'Cỡ bánh. Ví dụ: 16 inch, 20 inch',
                'message' => 'Xe đạp gấp dùng cỡ bánh 14, 16 hoặc 20 inch.',
            ],
            'bo-khung' => [
                'options' => ['XS', 'S', 'M', 'L', 'XL'],
                'hint' => 'Cỡ khung theo chữ. Ví dụ: S, M, L',
                'message' => 'Bộ khung dùng size XS, S, M, L hoặc XL.',
            ],
            'bo-phanh', 'bo-truyen-dong' => [
                'locked' => true, 'pattern' => '',
                'hint' => 'Sản phẩm này không chia size',
                'message' => 'Danh mục này không chia size. Hãy xóa size cũ hoặc đổi danh mục.',
            ],
            'ghi-dong' => [
                'pattern' => '[1-9][0-9]*cm|[1-9][0-9]*x[1-9][0-9]*mm',
                'hint' => 'Chiều rộng ghi đông. Ví dụ: 42cm, 380x100mm',
                'message' => 'Nhập kích thước ghi đông theo mẫu 42cm hoặc 380x100mm.',
            ],
            default => $category->type === Category::TYPE_BICYCLE
                ? ['pattern' => '.+', 'hint' => 'Bắt buộc nhập size xe. Ví dụ: 16, S', 'message' => 'Vui lòng nhập size xe.']
                : ['pattern' => '.*', 'hint' => 'Size tùy chọn. Ví dụ: M, 42cm', 'message' => 'Size phụ kiện không hợp lệ.'],
        };
    }

    public static function accepts(array $rule, string $size): bool
    {
        return isset($rule['options'])
            ? in_array($size, $rule['options'], true)
            : preg_match('~^(?:'.$rule['pattern'].')$~D', $size) === 1;
    }
}
