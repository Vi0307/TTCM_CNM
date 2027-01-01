<?php

// Danh sách người dùng cho trang quản trị, có tìm kiếm và phân trang.

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class UserController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'search' => 'nullable|string|max:255',
            'page' => 'nullable|integer|between:1,1000000',
            'per_page' => 'nullable|integer|between:1,50',
        ], [
            'search.string' => 'Từ khóa tìm kiếm phải là chuỗi ký tự.',
            'search.max' => 'Từ khóa tìm kiếm không được vượt quá 255 ký tự.',
            'page.*' => 'Số trang phải là số nguyên từ 1 đến 1.000.000.',
            'per_page.*' => 'Số người dùng mỗi trang phải là số nguyên từ 1 đến 50.',
        ]);

        // Tài khoản mạng xã hội cũng có email. Chỉ đánh dấu đăng nhập bằng email khi đã có mật khẩu.
        $query = User::query()
            ->select(['id', 'name', 'email', 'phone', 'role', 'is_locked', 'email_verified_at'])
            ->selectRaw('CASE WHEN password IS NULL THEN 0 ELSE 1 END AS has_password')
            ->with('socialAccounts:user_id,provider');

        $term = trim($filters['search'] ?? '');
        if ($term !== '') {
            // Tìm đúng cả các ký tự đặc biệt của LIKE trong tên và email.
            $pattern = '%'.strtr(mb_strtolower($term), ['!' => '!!', '%' => '!%', '_' => '!_']).'%';
            $query->where(function ($q) use ($pattern) {
                $q->whereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("LOWER(email) LIKE ? ESCAPE '!'", [$pattern]);
            });
        }

        $users = $query->orderByDesc('id')->paginate((int) ($filters['per_page'] ?? 10));
        $users->through(function (User $user) {
            $methods = $user->socialAccounts->pluck('provider')->unique()->sort()->values();
            if ($user->has_password) {
                $methods->prepend('email');
            }

            return [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'phone' => $user->phone,
                'role' => $user->role,
                'is_locked' => $user->is_locked,
                'email_verified' => $user->email_verified_at !== null,
                'login_methods' => $methods,
            ];
        });

        return response()->json([
            'data' => $users->items(),
            'meta' => [
                'current_page' => $users->currentPage(),
                'last_page' => $users->lastPage(),
                'per_page' => $users->perPage(),
                'total' => $users->total(),
                'from' => $users->firstItem(),
                'to' => $users->lastItem(),
            ],
        ]);
    }
}
