<?php

// Quản lý danh sách người dùng và trạng thái khóa tài khoản trên trang quản trị.

namespace App\Http\Controllers\Api\Admin;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class UserController extends Controller
{
    // Giỏ hàng và đơn hàng dùng chung tài khoản này cho khách chưa đăng nhập.
    private const GUEST_EMAIL = 'guest@velotech.local';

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
            ->select(['id', 'name', 'email', 'phone', 'role', 'is_locked', 'email_verified_at', 'created_at'])
            ->selectSub(
                DB::table('orders')->selectRaw('COUNT(*)')->whereColumn('orders.user_id', 'users.id'),
                'orders_count'
            )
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
                'is_guest' => $user->email === self::GUEST_EMAIL,
                'created_at' => $user->created_at?->toDateTimeString(),
                'orders_count' => (int) $user->orders_count,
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

    public function updateLock(Request $request, string $id): JsonResponse
    {
        $locked = $request->validate([
            'is_locked' => 'required|boolean:strict',
        ], [
            'is_locked.required' => 'Vui lòng chọn trạng thái khóa tài khoản.',
            'is_locked.boolean' => 'Trạng thái khóa tài khoản phải là true hoặc false.',
        ])['is_locked'];

        return DB::transaction(function () use ($request, $id, $locked) {
            // Kiểm tra giới hạn trước khi truy vấn để ID quá lớn không gây lỗi PostgreSQL.
            $userId = filter_var($id, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
            $user = $userId ? User::lockForUpdate()->find($userId, ['id', 'role', 'email', 'is_locked']) : null;
            if (!$user) {
                return response()->json(['message' => 'Không tìm thấy người dùng.'], 404);
            }
            if ($user->is($request->user())) {
                return response()->json(['message' => 'Bạn không thể tự khóa tài khoản của mình.'], 403);
            }
            if ($user->role !== UserRole::User->value) {
                return response()->json(['message' => 'Chỉ được khóa hoặc mở khóa tài khoản khách hàng.'], 403);
            }
            if ($user->email === self::GUEST_EMAIL) {
                return response()->json(['message' => 'Không thể thay đổi tài khoản khách vãng lai dùng chung.'], 403);
            }

            // Gửi lại cùng yêu cầu không đảo ngược trạng thái. Mở khóa không khôi phục phiên cũ.
            if ($user->is_locked !== $locked) {
                $user->is_locked = $locked;
                $user->save();
            }
            if ($locked) {
                $user->tokens()->delete();
            }

            return response()->json([
                'message' => $locked ? 'Đã khóa tài khoản.' : 'Đã mở khóa tài khoản.',
                'data' => ['id' => $user->id, 'is_locked' => $user->is_locked],
            ]);
        });
    }
}
