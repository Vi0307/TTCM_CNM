<?php

namespace App\Http\Middleware;

use App\Enums\UserRole;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AdminMiddleware
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if (!$user || $user->role !== UserRole::Admin->value) {
            return response()->json(['message' => 'Forbidden'], Response::HTTP_FORBIDDEN);
        }

        // Tài khoản có thể bị khóa sau khi đăng nhập.
        if ($user->is_locked) {
            return response()->json([
                'code' => 'account_locked',
                'message' => 'Tài khoản của bạn đã bị khóa.',
            ], Response::HTTP_FORBIDDEN);
        }

        return $next($request);
    }
}
