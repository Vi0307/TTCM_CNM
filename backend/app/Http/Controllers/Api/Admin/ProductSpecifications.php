<?php

// Kiểm tra từng dòng trước khi chuyển sang cặp tên và giá trị dùng trong database.
namespace App\Http\Controllers\Api\Admin;

use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class ProductSpecifications
{
    private const LABELS = [
        'bo_truyen_dong' => 'Bộ truyền động',
        'chainstay' => 'Chiều dài đuôi sau (Chainstay)',
        'chat_lieu' => 'Chất liệu',
        'chat_lieu_khung' => 'Chất liệu khung',
        'chieu_dai_ong' => 'Chiều dài ống',
        'chieu_rong' => 'Chiều rộng',
        'dau_phanh' => 'Dầu phanh',
        'doi_tuong_su_dung' => 'Đối tượng sử dụng',
        'dui_dia' => 'Đùi đĩa',
        'dui_dia_tuong_thich' => 'Đùi đĩa tương thích',
        'duong_kinh_co' => 'Đường kính cổ',
        'duong_kinh_kep' => 'Đường kính kẹp',
        'duong_kinh_tay_nam' => 'Đường kính tay nắm',
        'hang_san_xuat' => 'Hãng sản xuất',
        'he_thong_phanh' => 'Hệ thống phanh',
        'kich_co' => 'Kích cỡ',
        'kich_co_khung' => 'Kích cỡ khung',
        'kich_thuoc' => 'Kích thước',
        'kich_thuoc_banh' => 'Kích thước bánh',
        'kich_thuoc_lop_toi_da' => 'Kích thước lốp tối đa',
        'lip_tuong_thich' => 'Líp tương thích',
        'loai_phu_tung' => 'Loại phụ tùng',
        'loai_xe' => 'Loại xe',
        'mau_sac' => 'Màu sắc',
        'model' => 'Model',
        'nguon' => 'Nguồn tham khảo',
        'phuoc' => 'Phuộc',
        'reach' => 'Độ vươn (Reach)',
        'so_toc_do' => 'Số tốc độ',
        'trong_luong' => 'Trọng lượng',
        'trong_luong_khung' => 'Trọng lượng khung',
        'truc_giua' => 'Trục giữa',
        'tuong_thich' => 'Tương thích',
        'xuat_xu' => 'Xuất xứ',
    ];

    private static function displayName(string $key): string
    {
        return self::LABELS[mb_strtolower($key)] ?? Str::ucfirst(Str::squish(str_replace('_', ' ', $key)));
    }

    public static function labels(array $specifications): array
    {
        $labels = [];
        foreach (array_keys($specifications) as $key) {
            $labels[$key] = self::displayName($key);
        }

        return $labels;
    }

    public static function normalize(?array $specifications): ?array
    {
        if (!$specifications) {
            return null;
        }

        // Form gửi từng dòng để tránh ghi đè trước khi kiểm tra trùng. Vẫn nhận object từ API cũ.
        $isList = array_is_list($specifications);
        $result = [];
        $errors = [];
        $seen = [];
        $index = 0;
        foreach ($specifications as $key => $item) {
            $label = $isList ? ($item['label'] ?? null) : $key;
            $value = $isList ? ($item['value'] ?? null) : $item;
            $name = is_string($label) ? Str::squish($label) : '';
            $raw = mb_strtolower(Str::squish(str_replace('_', ' ', $name)));
            $display = mb_strtolower(self::displayName($name));
            $duplicate = $seen[$raw] ?? $seen[$display] ?? null;
            $prefix = "specifications.$index";

            // Khóa là số nguyên có thể khiến PHP mã hóa thông số thành danh sách mất tên.
            if ($raw === '' || preg_match('/^-?\d+$/D', $raw)) {
                $errors["$prefix.label"] = ['Vui lòng nhập tên thông số, không chỉ nhập số.'];
            } elseif ($duplicate !== null) {
                $errors["$prefix.label"] = ["Tên thông số trùng với dòng $duplicate."];
            } else {
                $seen[$raw] = $index + 1;
                $seen[$display] = $index + 1;
            }

            if (!is_string($value) || Str::squish($value) === '') {
                $errors["$prefix.value"] = ['Vui lòng nhập giá trị thông số dạng văn bản.'];
            } elseif (!$errors) {
                $result[$name] = trim($value);
            }
            $index++;
        }

        if ($errors) {
            throw ValidationException::withMessages($errors);
        }

        return $result;
    }
}
