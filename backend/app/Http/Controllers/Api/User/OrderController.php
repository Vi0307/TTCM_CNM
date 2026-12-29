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
        $statusFilter = $request->query('status');
        $allowedStatuses = ['pending', 'confirmed', 'shipping', 'completed', 'cancelled'];

        $allOrders = DB::table('orders')
            ->where('user_id', $userId)
            ->orderByDesc('id')
            ->get();

        $statusCounts = [
            'all' => $allOrders->count(),
            'pending' => 0,
            'confirmed' => 0,
            'shipping' => 0,
            'completed' => 0,
            'cancelled' => 0,
        ];

        foreach ($allOrders as $o) {
            if (isset($statusCounts[$o->status])) {
                $statusCounts[$o->status]++;
            }
        }

        $orders = ($statusFilter && in_array($statusFilter, $allowedStatuses, true))
            ? $allOrders->where('status', $statusFilter)->values()
            : $allOrders->values();

        $orderIds = $orders->pluck('id')->all();

        $itemsByOrder = [];
        $paymentsByOrder = [];

        if (!empty($orderIds)) {
            $items = DB::table('order_items')
                ->join('product_variants', 'product_variants.id', '=', 'order_items.product_variant_id')
                ->join('products', 'products.id', '=', 'product_variants.product_id')
                ->whereIn('order_items.order_id', $orderIds)
                ->orderBy('order_items.id')
                ->select([
                    'order_items.*',
                    'products.id as product_id',
                    'products.slug as product_slug',
                ])
                ->get();

            $productIds = $items->pluck('product_id')->unique()->values()->all();
            $imagesByProduct = [];
            if (!empty($productIds)) {
                $images = DB::table('product_images')
                    ->whereIn('product_id', $productIds)
                    ->orderBy('sort_order')
                    ->orderBy('id')
                    ->get();
                foreach ($images as $img) {
                    if (!isset($imagesByProduct[$img->product_id])) {
                        $imagesByProduct[$img->product_id] = $img->url;
                    }
                }
            }

            $orderItemIds = $items->pluck('id')->all();
            $reviewsByItem = [];
            if (!empty($orderItemIds)) {
                $reviews = DB::table('reviews')
                    ->whereIn('order_item_id', $orderItemIds)
                    ->get();
                foreach ($reviews as $rev) {
                    $reviewsByItem[$rev->order_item_id] = [
                        'id' => (int) $rev->id,
                        'rating' => (int) $rev->rating,
                        'comment' => $rev->comment,
                        'created_at' => $rev->created_at,
                    ];
                }
            }

            foreach ($items as $item) {
                $itemsByOrder[$item->order_id][] = [
                    'id' => (int) $item->id,
                    'product_id' => (int) $item->product_id,
                    'product_slug' => $item->product_slug,
                    'product_variant_id' => (int) $item->product_variant_id,
                    'product_name' => $item->product_name,
                    'size' => $item->size,
                    'color' => $item->color,
                    'price' => (float) $item->price,
                    'quantity' => (int) $item->quantity,
                    'image_url' => $imagesByProduct[$item->product_id] ?? null,
                    'review' => $reviewsByItem[$item->id] ?? null,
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
            $payment = $paymentsByOrder[$order->id] ?? null;
            $returnRequested = ($payment && $payment['status'] === 'refunded')
                || (is_string($order->note) && str_contains($order->note, '[Yêu cầu hoàn hàng]'));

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
                'return_requested' => $returnRequested,
                'items' => $itemsByOrder[$order->id] ?? [],
                'payment' => $payment,
            ];
        })->values()->all();

        return response()->json([
            'data' => $data,
            'meta' => [
                'status_counts' => $statusCounts,
            ],
        ]);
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

    /**
     * Hủy đơn hàng: chỉ cho phép khi đơn ở trạng thái `pending` (Chờ xác nhận).
     */
    public function cancel(Request $request, int $id): JsonResponse
    {
        $userId = $this->resolveUserId($request);

        $order = DB::table('orders')
            ->where('id', $id)
            ->where('user_id', $userId)
            ->first();

        if (!$order) {
            return response()->json(['message' => 'Không tìm thấy đơn hàng.'], 404);
        }

        if ($order->status !== 'pending') {
            return response()->json([
                'message' => 'Chỉ có thể hủy đơn hàng đang ở trạng thái Chờ xác nhận.',
            ], 422);
        }

        $now = now();
        DB::transaction(function () use ($order, $now) {
            DB::table('orders')
                ->where('id', $order->id)
                ->update([
                    'status' => 'cancelled',
                    'updated_at' => $now,
                ]);

            $items = DB::table('order_items')->where('order_id', $order->id)->get();
            foreach ($items as $item) {
                DB::table('product_variants')
                    ->where('id', $item->product_variant_id)
                    ->increment('stock', (int) $item->quantity);
            }

            DB::table('payments')
                ->where('order_id', $order->id)
                ->where('status', 'pending')
                ->update([
                    'status' => 'cancelled',
                    'updated_at' => $now,
                ]);
        });

        return response()->json([
            'message' => 'Đã hủy đơn hàng thành công.',
        ]);
    }

    /**
     * Yêu cầu hoàn hàng: chỉ cho phép khi đơn ở trạng thái `completed` (Hoàn thành / Giao thành công).
     */
    public function returnOrder(Request $request, int $id): JsonResponse
    {
        $validated = $request->validate([
            'reason' => ['required', 'string', 'max:500'],
        ], [
            'reason.required' => 'Vui lòng nhập lý do hoàn hàng.',
        ]);

        $userId = $this->resolveUserId($request);

        $order = DB::table('orders')
            ->where('id', $id)
            ->where('user_id', $userId)
            ->first();

        if (!$order) {
            return response()->json(['message' => 'Không tìm thấy đơn hàng.'], 404);
        }

        if ($order->status !== 'completed') {
            return response()->json([
                'message' => 'Chỉ có thể yêu cầu hoàn hàng khi đơn đã giao thành công.',
            ], 422);
        }

        $now = now();
        $reasonText = trim($validated['reason']);
        $updatedNote = trim(($order->note ? $order->note . "\n" : '') . "[Yêu cầu hoàn hàng]: {$reasonText}");

        DB::transaction(function () use ($order, $updatedNote, $now) {
            DB::table('orders')
                ->where('id', $order->id)
                ->update([
                    'note' => $updatedNote,
                    'updated_at' => $now,
                ]);

            DB::table('payments')
                ->where('order_id', $order->id)
                ->where('status', 'paid')
                ->update([
                    'status' => 'refunded',
                    'updated_at' => $now,
                ]);
        });

        return response()->json([
            'message' => 'Đã gửi yêu cầu hoàn hàng.',
        ]);
    }

    /**
     * Đánh giá sản phẩm trong đơn: chỉ cho phép khi đơn đã `completed`.
     */
    public function reviewItem(Request $request, int $orderId, int $itemId): JsonResponse
    {
        $validated = $request->validate([
            'rating' => ['required', 'integer', 'min:1', 'max:5'],
            'comment' => ['nullable', 'string', 'max:1000'],
        ]);

        $userId = $this->resolveUserId($request);

        $orderItem = DB::table('order_items')
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->join('product_variants', 'product_variants.id', '=', 'order_items.product_variant_id')
            ->where('order_items.id', $itemId)
            ->where('orders.id', $orderId)
            ->where('orders.user_id', $userId)
            ->select([
                'order_items.id',
                'orders.status as order_status',
                'product_variants.product_id',
            ])
            ->first();

        if (!$orderItem) {
            return response()->json(['message' => 'Không tìm thấy sản phẩm trong đơn hàng.'], 404);
        }

        if ($orderItem->order_status !== 'completed') {
            return response()->json([
                'message' => 'Chỉ có thể đánh giá sản phẩm sau khi đơn hàng hoàn thành.',
            ], 422);
        }

        $now = now();
        $existing = DB::table('reviews')->where('order_item_id', $itemId)->first();

        if ($existing) {
            DB::table('reviews')
                ->where('id', $existing->id)
                ->update([
                    'rating' => (int) $validated['rating'],
                    'comment' => !empty($validated['comment']) ? trim($validated['comment']) : null,
                    'updated_at' => $now,
                ]);
        } else {
            DB::table('reviews')->insert([
                'user_id' => $userId,
                'product_id' => $orderItem->product_id,
                'order_item_id' => $itemId,
                'rating' => (int) $validated['rating'],
                'comment' => !empty($validated['comment']) ? trim($validated['comment']) : null,
                'is_hidden' => false,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }

        return response()->json([
            'message' => 'Cảm ơn bạn đã đánh giá sản phẩm.',
        ], 201);
    }

    private function resolveUserId(Request $request): int
    {
        $sanctumUser = auth('sanctum')->user();
        if ($sanctumUser?->id) {
            return (int) $sanctumUser->id;
        }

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
