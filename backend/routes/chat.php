<?php

use App\Http\Controllers\Api\Chatbot\ChatController;
use Illuminate\Support\Facades\Route;

Route::post('/chat', ChatController::class);
