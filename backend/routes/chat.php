<?php

use App\Http\Controllers\Api\Chatbot\ChatController;
use App\Http\Controllers\Api\Chatbot\ConversationController;
use Illuminate\Support\Facades\Route;

Route::middleware('auth:sanctum')->group(function () {
    Route::post('/chat', ChatController::class)->middleware('throttle:chat');
    Route::get('/chat/conversations', [ConversationController::class, 'index']);
    Route::get('/chat/conversations/{conversation}', [ConversationController::class, 'show']);
    Route::delete('/chat/conversations/{conversation}', [ConversationController::class, 'destroy']);
});
