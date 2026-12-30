<?php

namespace App\Http\Controllers\Api\User;

use App\Http\Controllers\Controller;
use App\Services\OrderCancellationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Stripe\Exception\SignatureVerificationException;
use Stripe\StripeClient;
use Stripe\Webhook;
use UnexpectedValueException;

/**
 * Controller xử lý thanh toán qua Stripe Checkout.
 *
 * Luồng hoạt động:
 * 1. User chọn "Thẻ ngân hàng" ở trang /checkout -> Frontend gọi POST /api/orders.
 * 2. OrderController tạo đơn hàng (status = pending) và gọi createCheckoutSession() để tạo phiên thanh toán trên Stripe.
 * 3. Backend trả về `checkout_url` (link trang thanh toán do Stripe host) -> Frontend chuyển hướng user sang link đó.
 * 4. Sau khi user nhập thẻ và thanh toán xong trên Stripe:
 *    - Stripe chuyển hướng user về `success_url` (/checkout?stripe_status=success&session_id=...).
 *    - Frontend gọi GET /api/payments/stripe/verify?session_id=... để kiểm tra trạng thái và cập nhật DB thành `paid`.
 *    - (Song song đó, ở môi trường production/Stripe CLI, Stripe cũng gửi sự kiện về POST /api/payments/stripe/webhook).
 */
class StripePaymentController extends Controller
{
    /**
     * Tạo Stripe Checkout Session cho 1 đơn hàng vừa khởi tạo.
     *
     * @param  int    $orderId       ID đơn hàng trong bảng `orders`
     * @param  array  $items         Danh sách sản phẩm trong đơn (product_name, size, color, price, quantity)
     * @param  string $frontendUrl   URL gốc của Frontend (vd: http://localhost:5173) để Stripe redirect về
     * @return array{session_id: string, checkout_url: string}
     */
    public function createCheckoutSession(int $orderId, array $items, string $frontendUrl): array
    {
        $secret = (string) config('services.stripe.secret');

        // Kiểm tra xem STRIPE_SECRET trong backend/.env đã được điền key thật hay chưa
        if ($secret === '' || str_contains($secret, 'your_secret')) {
            throw new RuntimeException(
                'Chưa cấu hình STRIPE_SECRET hợp lệ trong backend/.env (hiện đang là giá trị mẫu).'
            );
        }

        // Khởi tạo Stripe SDK client bằng Secret Key (sk_test_...)
        $stripe = new StripeClient($secret);

        // Chuyển đổi từng sản phẩm trong đơn sang định dạng `line_items` mà Stripe Checkout yêu cầu.
        // Lưu ý quan trọng: VND là tiền tệ không có phần thập phân (zero-decimal currency) trong Stripe,
        // nên `unit_amount` truyền trực tiếp số tiền VNĐ (KHÔNG nhân 100 như USD).
        $lineItems = array_map(function (array $item) {
            $variantDesc = trim(implode(', ', array_filter([
                !empty($item['size']) ? "Size {$item['size']}" : null,
                $item['color'] ?? null,
            ])));

            $productData = [
                'name' => $item['product_name'],
            ];
            if ($variantDesc !== '') {
                $productData['description'] = $variantDesc;
            }

            return [
                'price_data' => [
                    'currency' => 'vnd',
                    'product_data' => $productData,
                    'unit_amount' => (int) round((float) $item['price']),
                ],
                'quantity' => (int) $item['quantity'],
            ];
        }, $items);

        $baseUrl = rtrim($frontendUrl, '/');

        // Tạo phiên thanh toán (Checkout Session) trên server Stripe
        $session = $stripe->checkout->sessions->create([
            'mode' => 'payment',
            // Stripe API mới dùng `allowed_payment_method_types` thay cho `payment_method_types`
            'allowed_payment_method_types' => ['card'],
            'line_items' => $lineItems,
            // Gắn metadata để khi nhận webhook hoặc verify có thể đối chiếu đúng order_id
            'metadata' => [
                'order_id' => (string) $orderId,
            ],
            // Stripe tự động thay thế {CHECKOUT_SESSION_ID} bằng mã session thật khi redirect về
            'success_url' => "{$baseUrl}/checkout?stripe_status=success&session_id={CHECKOUT_SESSION_ID}&order_id={$orderId}",
            'cancel_url' => "{$baseUrl}/checkout?stripe_status=cancel&order_id={$orderId}",
        ]);

        return [
            'session_id' => $session->id,
            'checkout_url' => $session->url,
        ];
    }

    /**
     * GET /api/payments/stripe/verify?session_id=cs_test_...
     *
     * Được Frontend gọi ngay sau khi Stripe redirect về `success_url`.
     * Hàm này hỏi trực tiếp Stripe xem phiên thanh toán đã `paid` chưa, rồi cập nhật DB.
     */
    public function verify(Request $request): JsonResponse
    {
        $sessionId = (string) $request->query('session_id', '');
        if ($sessionId === '') {
            return response()->json(['message' => 'Thiếu tham số session_id.'], 422);
        }

        $secret = (string) config('services.stripe.secret');
        if ($secret === '' || str_contains($secret, 'your_secret')) {
            return response()->json(['message' => 'Chưa cấu hình STRIPE_SECRET trong backend/.env.'], 422);
        }

        $stripe = new StripeClient($secret);

        // Truy vấn thông tin phiên thanh toán mới nhất từ Stripe
        $session = $stripe->checkout->sessions->retrieve($sessionId);

        $payment = DB::table('payments')
            ->where('stripe_session_id', $sessionId)
            ->first();

        if (!$payment) {
            return response()->json(['message' => 'Không tìm thấy giao dịch thanh toán tương ứng.'], 404);
        }

        // Nếu Stripe xác nhận đã thanh toán thành công (`payment_status === 'paid'`)
        if ($session->payment_status === 'paid') {
            DB::transaction(function () use ($payment, $session) {
                $this->markSessionPaid((int) $payment->id, $session);
            });
        }

        $order = DB::table('orders')->where('id', $payment->order_id)->first();
        $updatedPayment = DB::table('payments')->where('id', $payment->id)->first();

        return response()->json([
            'data' => [
                'order_id' => (int) $payment->order_id,
                'order_status' => $order?->status,
                'payment_status' => $updatedPayment?->status,
                'stripe_payment_status' => $session->payment_status,
                'amount' => (float) ($updatedPayment?->amount ?? 0),
                'paid_at' => $updatedPayment?->paid_at,
            ],
        ]);
    }

    /**
     * POST /api/payments/stripe/webhook
     *
     * Endpoint nhận Webhook bất đồng bộ từ Stripe (dùng khi chạy production hoặc `stripe listen`).
     * Dùng bảng `stripe_events` để đảm bảo mỗi event_id chỉ xử lý 1 lần (idempotency).
     */
    public function webhook(Request $request): JsonResponse
    {
        $payload = $request->getContent();
        $sigHeader = (string) $request->header('Stripe-Signature', '');
        $webhookSecret = (string) config('services.stripe.webhook_secret');

        if ($webhookSecret === '' || str_contains($webhookSecret, 'your_webhook_secret')) {
            return response()->json(['message' => 'Chưa cấu hình STRIPE_WEBHOOK_SECRET.'], 400);
        }

        try {
            // Xác thực chữ ký để đảm bảo request thực sự đến từ Stripe
            $event = Webhook::constructEvent($payload, $sigHeader, $webhookSecret);
        } catch (UnexpectedValueException|SignatureVerificationException $e) {
            return response()->json(['message' => 'Chữ ký Webhook không hợp lệ.'], 400);
        }

        // Chống xử lý trùng lặp nếu Stripe gửi lại cùng một sự kiện
        $alreadyProcessed = DB::table('stripe_events')
            ->where('event_id', $event->id)
            ->exists();

        if ($alreadyProcessed) {
            return response()->json(['received' => true]);
        }

        $now = now();
        $expiredOrderId = null;

        DB::transaction(function () use ($event, $now, &$expiredOrderId) {
            DB::table('stripe_events')->insert([
                'event_id' => $event->id,
                'type' => $event->type,
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            if ($event->type === 'checkout.session.completed') {
                $session = $event->data->object;
                $payment = DB::table('payments')
                    ->where('stripe_session_id', $session->id)
                    ->first();

                if ($payment && $session->payment_status === 'paid') {
                    $this->markSessionPaid((int) $payment->id, $session);
                }
            } elseif ($event->type === 'checkout.session.expired') {
                $session = $event->data->object;
                $payment = DB::table('payments')
                    ->where('stripe_session_id', $session->id)
                    ->where('status', 'pending')
                    ->first();

                if ($payment) {
                    $expiredOrderId = (int) $payment->order_id;
                }
            }
        });

        // Gọi OrderCancellationService ngoài transaction để hủy đơn, đổi payment -> cancelled và cộng lại tồn kho an toàn
        if ($expiredOrderId !== null) {
            app(OrderCancellationService::class)->cancel($expiredOrderId, ['pending']);
        }

        return response()->json(['received' => true]);
    }

    /**
     * Đánh dấu giao dịch đã thanh toán và xác nhận đơn hàng.
     * Khóa dòng payment và giữ nguyên `paid_at` đầu tiên nếu giao dịch đã `paid`
     * (tránh ghi đè ngày doanh thu khi khách F5 hoặc webhook đến sau verify).
     */
    private function markSessionPaid(int $paymentId, object $session): void
    {
        $lockedPayment = DB::table('payments')
            ->where('id', $paymentId)
            ->lockForUpdate()
            ->first();

        if (!$lockedPayment) {
            return;
        }

        // Nếu giao dịch đã ở trạng thái `paid` và đã có `paid_at`, giữ nguyên thời điểm thanh toán đầu tiên
        if ($lockedPayment->status === 'paid' && $lockedPayment->paid_at !== null) {
            return;
        }

        $now = now();
        $paymentIntentId = is_string($session->payment_intent)
            ? $session->payment_intent
            : ($session->payment_intent->id ?? null);

        DB::table('payments')
            ->where('id', $lockedPayment->id)
            ->update([
                'status' => 'paid',
                'payment_intent_id' => $paymentIntentId ?? $lockedPayment->payment_intent_id,
                'paid_at' => $lockedPayment->paid_at ?? $now,
                'updated_at' => $now,
            ]);

        // Cập nhật trạng thái đơn hàng từ `pending` -> `confirmed`
        DB::table('orders')
            ->where('id', $lockedPayment->order_id)
            ->where('status', 'pending')
            ->update([
                'status' => 'confirmed',
                'updated_at' => $now,
            ]);
    }
}
