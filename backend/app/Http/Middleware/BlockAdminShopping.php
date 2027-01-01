<?php

namespace App\Http\Middleware;

use App\Enums\UserRole;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class BlockAdminShopping
{
    public function handle(Request $request, Closure $next): Response
    {
        // Giỏ hàng vẫn cho phép khách chưa đăng nhập.
        if ($request->user('sanctum')?->role === UserRole::Admin->value) {
            return response()->json([
                'message' => 'Tài khoản quản trị chỉ được xem trang bán hàng.',
            ], Response::HTTP_FORBIDDEN);
        }

        return $next($request);
    }
}
