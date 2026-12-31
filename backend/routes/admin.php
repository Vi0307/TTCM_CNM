<?php

// Khai báo toàn bộ route API dành cho trang Quản trị (được nạp với tiền tố /api/admin trong bootstrap/app.php).

use App\Http\Controllers\Api\Admin\BrandController;
use App\Http\Controllers\Api\Admin\CategoryController;
use App\Http\Controllers\Api\Admin\OrderController;
use App\Http\Controllers\Api\Admin\ProductController;
use App\Http\Controllers\Api\Admin\ProductImageController;
use App\Http\Controllers\Api\Admin\ReportController;
use Illuminate\Support\Facades\Route;

// TODO: Gỡ cơ chế bỏ qua xác thực tạm thời này ngay khi Hải hoàn thành đăng nhập Sanctum cho Admin.
// Mặc định mọi route admin đều khóa bằng auth:sanctum + admin;
// chỉ mở tạm cho HTTP request cục bộ (APP_ENV=local, không chạy trong CLI/PHPUnit) VÀ bật ADMIN_AUTH_BYPASS=true trong backend/.env.
$bypassAdminAuth = app()->environment('local')
    && !app()->runningInConsole()
    && filter_var(env('ADMIN_AUTH_BYPASS', false), FILTER_VALIDATE_BOOLEAN);

$adminMiddleware = $bypassAdminAuth ? [] : ['auth:sanctum', 'admin'];

Route::middleware($adminMiddleware)->group(function () {
    // Quản lý danh mục xe đạp & phụ kiện
    Route::get('/categories', [CategoryController::class, 'index']);
    Route::post('/categories', [CategoryController::class, 'store']);
    Route::put('/categories/{category}', [CategoryController::class, 'update']);
    Route::delete('/categories/{category}', [CategoryController::class, 'destroy']);

    // Quản lý thương hiệu (kèm tải logo)
    Route::get('/brands', [BrandController::class, 'index']);
    Route::post('/brands', [BrandController::class, 'store']);
    Route::put('/brands/{brand}', [BrandController::class, 'update']);
    Route::delete('/brands/{brand}', [BrandController::class, 'destroy']);

    // Quản lý sản phẩm (xe đạp & phụ kiện) và biến thể size/màu/tồn kho
    Route::get('/products', [ProductController::class, 'index']);
    Route::get('/products/colors', [ProductController::class, 'colors']);
    Route::post('/products', [ProductController::class, 'store']);
    Route::get('/products/{product}', [ProductController::class, 'show']);
    Route::put('/products/{product}', [ProductController::class, 'update']);
    Route::delete('/products/{product}', [ProductController::class, 'destroy']);

    // Quản lý ảnh sản phẩm (tải nhiều ảnh, đổi thứ tự, xóa ảnh)
    Route::post('/products/{product}/images', [ProductImageController::class, 'store']);
    Route::patch('/products/{product}/images', [ProductImageController::class, 'reorder']);
    Route::patch('/images/{image}/color', [ProductImageController::class, 'updateColor']);
    Route::delete('/images/{image}', [ProductImageController::class, 'destroy']);

    Route::get('/reports', [ReportController::class, 'index']);

    // Quản lý đơn hàng (danh sách, chi tiết kèm lịch sử thanh toán, đổi trạng thái, hủy đơn)
    Route::get('/orders', [OrderController::class, 'index']);
    Route::get('/orders/{id}', [OrderController::class, 'show'])->whereNumber('id');
    Route::patch('/orders/{id}/status', [OrderController::class, 'updateStatus'])->whereNumber('id');
    Route::post('/orders/{id}/cancel', [OrderController::class, 'cancel'])->whereNumber('id');
});
