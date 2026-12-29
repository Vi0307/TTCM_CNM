<?php

use App\Http\Controllers\Api\Chatbot\DocumentController;
use Illuminate\Support\Facades\Route;

// TODO: Gỡ cơ chế bỏ qua xác thực tạm thời này ngay khi Hải hoàn thành đăng nhập Sanctum cho Admin.
$bypassAdminAuth = app()->environment('local')
    && !app()->runningInConsole()
    && filter_var(env('ADMIN_AUTH_BYPASS', false), FILTER_VALIDATE_BOOLEAN);

$adminMiddleware = $bypassAdminAuth ? [] : ['auth:sanctum', 'admin'];

Route::middleware($adminMiddleware)->group(function () {
    // Quản lý tài liệu cho chatbot
    Route::get('/documents', [DocumentController::class, 'index']);
    Route::post('/documents', [DocumentController::class, 'store']);
    Route::get('/documents/{document}', [DocumentController::class, 'show']);
    Route::delete('/documents/{document}', [DocumentController::class, 'destroy']);
});
