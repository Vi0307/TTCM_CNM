<?php

namespace App\Http\Controllers\Api\User;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use RuntimeException;
use Throwable;

class OrderController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $userId = $this->resolveUserId($request);

        $orders = DB::table('orders')
            ->where('user_id', $userId)
            ->orderByDesc('id')
            ->get();

        $orderIds = $orders->pluck('id')->all();

        $itemsByOrder = [];
        $paymentsByOrder = [];

        if (!empty($orderIds)) {
            $items = DB::table('order_items')
                ->whereIn('order_id', $orderIds)
                ->orderBy('id')
                ->get();

            foreach ($items as $item) {
                $itemsByOrder[$item->order_id][] = [
                    'id' => (int) $item->id,
                    'product_variant_id' => (int) $item->product_variant_id,
                    'product_name' => $item->product_name,
                    'size' => $item->size,
                    'color' => $item->color,
                    'price' => (float) $item->price,
                    'quantity' => (int) $item->quantity,
                ];
            }

            $payments = DB::table('payments')
                ->whereIn('order_id', $orderIds)
                ->get();

            foreach ($payments as $payment) {
                $paymentsByOrder[$payment->order_id] = [
                    'id' => (int) $payment->id,
                    'amount' => (float) $payment->amount,
                    'status' => $payment->status,
                    'stripe_session_id' => $payment->stripe_session_id,
                    'paid_at' => $payment->paid_at,
                ];
            }
        }

        $data = $orders->map(function ($order) use ($itemsByOrder, $paymentsByOrder) {
            return [
                'id' => (int) $order->id,
                'receiver_name' => $order->receiver_name,
                'phone' => $order->phone,
                'address' => $order->address,
                'note' => $order->note,
                'payment_method' => $order->payment_method,
                'status' => $order->status,
                'total' => (float) $order->total,
                'created_at' => $order->created_at,
                'items' => $itemsByOrder[$order->id] ?? [],
                'payment' => $paymentsByOrder[$order->id] ?? null,
            ];
        })->values()->all();

        return response()->json(['data' => $data]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'receiver_name' => ['required', 'string', 'max:255'],
            'phone' => ['required', 'string', 'max:30'],
            'address' => ['required', 'string', 'max:1000'],
            'note' => ['nullable', 'string', 'max:1000'],
            'payment_method' => ['required', 'in:cod,stripe'],
        ], [
            'receiver_name.required' => 'Vui lòng nhập họ và tên người nhận.',
            'phone.required' => 'Vui lòng nhập số điện thoại.',
            'address.required' => 'Vui lòng nhập địa chỉ nhận hàng.',
            'payment_method.in' => 'Phương thức thanh toán không hợp lệ.',
        ]);

        $userId = $this->resolveUserId($request);

        $cart = DB::table('carts')->where('user_id', $userId)->first();
        if (!$cart) {
            return response()->json([
                'message' => 'Giỏ hàng của bạn đang trống.',
            ], 422);
        }

        $cartItems = DB::table('cart_items')
            ->join('product_variants', 'product_variants.id', '=', 'cart_items.product_variant_id')
            ->join('products', 'products.id', '=', 'product_variants.product_id')
            ->where('cart_items.cart_id', $cart->id)
            ->whereNull('products.deleted_at')
            ->select([
                'cart_items.id as cart_item_id',
                'cart_items.product_variant_id',
                'cart_items.quantity',
                'product_variants.size',
                'product_variants.color',
                'product_variants.stock',
                'products.name as product_name',
                'products.price',
                'products.sale_price',
            ])
            ->get();

        if ($cartItems->isEmpty()) {
            return response()->json([
                'message' => 'Giỏ hàng của bạn đang trống.',
            ], 422);
        }

        foreach ($cartItems as $item) {
            if ((int) $item->stock < (int) $item->quantity) {
                return response()->json([
                    'message' => "Sản phẩm \"{$item->product_name}\" chỉ còn {$item->stock} sản phẩm trong kho.",
                ], 422);
            }
        }

        $now = now();
        $total = 0;
        $preparedItems = [];

        foreach ($cartItems as $item) {
            $price = (float) $item->price;
            $salePrice = $item->sale_price !== null ? (float) $item->sale_price : null;
            $unitPrice = ($salePrice !== null && $salePrice > 0 && $salePrice < $price)
                ? $salePrice
                : $price;
            $qty = (int) $item->quantity;
            $total += $unitPrice * $qty;

            $preparedItems[] = [
                'product_variant_id' => (int) $item->product_variant_id,
                'product_name' => $item->product_name,
                'size' => $item->size ?? '',
                'color' => $item->color ?? '',
                'price' => $unitPrice,
                'quantity' => $qty,
            ];
        }

        try {
            $result = DB::transaction(function () use ($request, $userId, $validated, $total, $preparedItems, $cart, $now) {
                $orderId = DB::table('orders')->insertGetId([
                    'user_id' => $userId,
                    'receiver_name' => trim($validated['receiver_name']),
                    'phone' => trim($validated['phone']),
                    'address' => trim($validated['address']),
                    'note' => !empty($validated['note']) ? trim($validated['note']) : null,
                    'payment_method' => $validated['payment_method'],
                    'status' => 'pending',
                    'total' => $total,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);

                foreach ($preparedItems as $orderItem) {
                    DB::table('order_items')->insert([
                        'order_id' => $orderId,
                        'product_variant_id' => $orderItem['product_variant_id'],
                        'product_name' => $orderItem['product_name'],
                        'size' => $orderItem['size'],
                        'color' => $orderItem['color'],
                        'price' => $orderItem['price'],
                        'quantity' => $orderItem['quantity'],
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]);

                    DB::table('product_variants')
                        ->where('id', $orderItem['product_variant_id'])
                        ->decrement('stock', $orderItem['quantity']);
                }

                $stripeSessionId = null;
                $checkoutUrl = null;

                // Nếu user chọn thanh toán bằng thẻ (stripe), gọi StripePaymentController để tạo Checkout Session
                if ($validated['payment_method'] === 'stripe') {
                    $frontendUrl = (string) ($request->header('Origin') ?: env('FRONTEND_URL', 'http://localhost:5173'));
                    $stripeSession = app(StripePaymentController::class)->createCheckoutSession(
                        (int) $orderId,
                        $preparedItems,
                        $frontendUrl
                    );
                    $stripeSessionId = $stripeSession['session_id'];
                    $checkoutUrl = $stripeSession['checkout_url'];
                }

                $paymentId = DB::table('payments')->insertGetId([
                    'order_id' => $orderId,
                    'stripe_session_id' => $stripeSessionId,
                    'payment_intent_id' => null,
                    'amount' => $total,
                    'status' => 'pending',
                    'paid_at' => null,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);

                // Xóa giỏ hàng sau khi đơn và phiên Stripe (nếu có) đã được tạo thành công
                DB::table('cart_items')->where('cart_id', $cart->id)->delete();

                return [
                    'id' => (int) $orderId,
                    'receiver_name' => trim($validated['receiver_name']),
                    'phone' => trim($validated['phone']),
                    'address' => trim($validated['address']),
                    'note' => !empty($validated['note']) ? trim($validated['note']) : null,
                    'payment_method' => $validated['payment_method'],
                    'status' => 'pending',
                    'total' => (float) $total,
                    'created_at' => $now->toISOString(),
                    'checkout_url' => $checkoutUrl,
                    'items' => $preparedItems,
                    'payment' => [
                        'id' => (int) $paymentId,
                        'stripe_session_id' => $stripeSessionId,
                        'amount' => (float) $total,
                        'status' => 'pending',
                    ],
                ];
            });
        } catch (RuntimeException $e) {
            // Lỗi cấu hình Stripe (ví dụ chưa điền STRIPE_SECRET thật) -> rollback transaction, giữ nguyên giỏ hàng
            return response()->json([
                'message' => $e->getMessage(),
            ], 422);
        } catch (Throwable $e) {
            // Lỗi kết nối Stripe API -> rollback transaction để không mất giỏ hàng của khách
            return response()->json([
                'message' => 'Không thể khởi tạo phiên thanh toán Stripe: ' . $e->getMessage(),
            ], 502);
        }

        return response()->json([
            'data' => $result,
        ], 201);
    }

    private function resolveUserId(Request $request): int
    {
        if ($request->user()?->id) {
            return (int) $request->user()->id;
        }

        $demoUser = DB::table('users')
            ->where('email', 'guest@velotech.local')
            ->first();

        if ($demoUser) {
            return (int) $demoUser->id;
        }

        $now = now();
        return DB::table('users')->insertGetId([
            'name' => 'Khách VeloTech',
            'email' => 'guest@velotech.local',
            'password' => Hash::make('velotech-guest'),
            'role' => 'user',
            'is_locked' => false,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }
}
