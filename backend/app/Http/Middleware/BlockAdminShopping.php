<?php

// Kiểm tra phiên và quyền mua hàng trước khi xử lý giỏ, đơn hàng hoặc hồ sơ.

namespace App\Http\Middleware;

use App\Enums\UserRole;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class BlockAdminShopping
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user('sanctum');

        // Không chuyển phiên hết hạn hoặc bị thu hồi sang giỏ hàng dùng chung của khách.
        if (!$user && $request->bearerToken() !== null) {
            return response()->json([
                'message' => 'Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.',
            ], Response::HTTP_UNAUTHORIZED);
        }

        if ($user?->is_locked) {
            return response()->json([
                'code' => 'account_locked',
                'message' => 'Tài khoản của bạn đã bị khóa.',
            ], Response::HTTP_FORBIDDEN);
        }

        if ($user?->role === UserRole::Admin->value) {
            return response()->json([
                'message' => 'Tài khoản quản trị chỉ được xem trang bán hàng.',
            ], Response::HTTP_FORBIDDEN);
        }

        return $next($request);
    }
}
