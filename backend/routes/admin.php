<?php

// Khai báo toàn bộ route API dành cho trang Quản trị (được nạp với tiền tố /api/admin trong bootstrap/app.php).

use App\Http\Controllers\Api\Admin\BrandController;
use App\Http\Controllers\Api\Admin\CategoryController;
use App\Http\Controllers\Api\Admin\DashboardController;
use App\Http\Controllers\Api\Admin\OrderController;
use App\Http\Controllers\Api\Admin\ProductController;
use App\Http\Controllers\Api\Admin\ProductImageController;
use App\Http\Controllers\Api\Admin\ReportController;
use App\Http\Controllers\Api\Admin\UserController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth:sanctum', 'admin'])->group(function () {
    // Tổng quan quản trị
    Route::get('/dashboard', [DashboardController::class, 'index']);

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
    Route::get('/users', [UserController::class, 'index']);
    Route::patch('/users/{id}/lock', [UserController::class, 'updateLock'])->whereNumber('id');

    // Quản lý đơn hàng (danh sách, chi tiết kèm lịch sử thanh toán, đổi trạng thái, hủy đơn)
    Route::get('/orders', [OrderController::class, 'index']);
    Route::get('/orders/{id}', [OrderController::class, 'show'])->whereNumber('id');
    Route::patch('/orders/{id}/status', [OrderController::class, 'updateStatus'])->whereNumber('id');
    Route::post('/orders/{id}/cancel', [OrderController::class, 'cancel'])->whereNumber('id');
});
