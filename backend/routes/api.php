<?php

use App\Http\Controllers\Api\User\CartController;
use App\Http\Controllers\Api\User\HomeController;
use App\Http\Controllers\Api\User\OrderController;
use App\Http\Controllers\Api\User\StripePaymentController;
use App\Http\Controllers\Api\User\ProductController;
use Illuminate\Support\Facades\Route;

Route::get('/health', fn () => response()->json(['status' => 'ok']));
Route::get('/home', [HomeController::class, 'index']);
Route::get('/navigation', [HomeController::class, 'navigation']);
Route::get('/products', [ProductController::class, 'index']);
Route::get('/products/{slug}', [ProductController::class, 'show']);

Route::get('/cart', [CartController::class, 'index']);
Route::post('/cart/items', [CartController::class, 'store']);
Route::patch('/cart/items/{id}', [CartController::class, 'update']);
Route::delete('/cart/items/{id}', [CartController::class, 'destroy']);
Route::delete('/cart', [CartController::class, 'clear']);
Route::post('/cart/seed-demo', [CartController::class, 'seedDemo']);

Route::get('/orders', [OrderController::class, 'index']);
Route::post('/orders', [OrderController::class, 'store']);

// Route xác nhận kết quả thanh toán Stripe và nhận Webhook từ Stripe
Route::get('/payments/stripe/verify', [StripePaymentController::class, 'verify']);
Route::post('/payments/stripe/webhook', [StripePaymentController::class, 'webhook']);
