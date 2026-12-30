<?php

// Service dùng chung cho khách hàng và admin khi hủy đơn hàng:
// kiểm tra trạng thái, kiểm tra/đóng phiên Stripe (nếu còn mở), khóa dòng đơn và cộng lại tồn kho an toàn.

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Stripe\Exception\InvalidRequestException;
use Stripe\StripeClient;
use Throwable;

class OrderCancellationService
{
    /**
     * Hủy đơn hàng theo danh sách trạng thái được phép và cộng lại tồn kho đúng 1 lần.
     *
     * @param  int          $orderId               ID đơn hàng cần hủy
     * @param  string[]     $allowedStatuses       Trạng thái cho phép (khách: ['pending']; admin: ['pending', 'confirmed'])
     * @param  string|null  $invalidStatusMessage  Thông báo lỗi riêng khi đơn sai trạng thái (nếu muốn giữ nguyên câu báo cũ)
     * @return array{ok: bool, status_code: int, message: string}
     */
    public function cancel(
        int $orderId,
        array $allowedStatuses,
        ?string $invalidStatusMessage = null
    ): array {
        // 1. Kiểm tra nhanh đơn hàng trước khi gọi ra ngoài (Stripe) hay mở transaction khóa dòng.
        $order = DB::table('orders')->where('id', $orderId)->first();

        if (!$order) {
            return $this->fail(404, 'Không tìm thấy đơn hàng.');
        }

        if (!in_array($order->status, $allowedStatuses, true)) {
            return $this->fail(422, $this->buildInvalidStatusMessage($allowedStatuses, $invalidStatusMessage));
        }

        if ($this->hasPaidPayment($orderId)) {
            return $this->fail(422, 'Đơn hàng đã thanh toán thành công, hiện không thể hủy.');
        }

        // 2. Với đơn Stripe còn giao dịch pending có mã phiên, kiểm tra & đóng phiên trên Stripe TRƯỚC KHI mở transaction
        // để không giữ khóa database trong lúc chờ phản hồi mạng từ Stripe.
        if ($order->payment_method === 'stripe') {
            $pendingStripePayments = DB::table('payments')
                ->where('order_id', $orderId)
                ->where('status', 'pending')
                ->whereNotNull('stripe_session_id')
                ->where('stripe_session_id', '!=', '')
                ->get();

            foreach ($pendingStripePayments as $payment) {
                $stripeResult = $this->handlePendingStripeSession((string) $payment->stripe_session_id);
                if (!$stripeResult['ok']) {
                    return $stripeResult;
                }
            }
        }

        // 3. Thực hiện hủy đơn và cộng kho trong transaction kèm lockForUpdate để chặn hủy trùng lặp (race condition).
        return DB::transaction(function () use ($orderId, $allowedStatuses, $invalidStatusMessage) {
            $lockedOrder = DB::table('orders')
                ->where('id', $orderId)
                ->lockForUpdate()
                ->first();

            if (!$lockedOrder) {
                return $this->fail(404, 'Không tìm thấy đơn hàng.');
            }

            // Kiểm tra lại trạng thái sau khi đã khóa dòng (tránh request khác vừa hủy xong trước đó).
            if (!in_array($lockedOrder->status, $allowedStatuses, true)) {
                return $this->fail(422, $this->buildInvalidStatusMessage($allowedStatuses, $invalidStatusMessage));
            }

            // Kiểm tra lại giao dịch thanh toán sau khi đã khóa dòng (tránh webhook vừa xác nhận paid).
            if ($this->hasPaidPayment($lockedOrder->id)) {
                return $this->fail(422, 'Đơn hàng đã thanh toán thành công, hiện không thể hủy.');
            }

            $now = now();

            DB::table('orders')
                ->where('id', $lockedOrder->id)
                ->update([
                    'status' => 'cancelled',
                    'updated_at' => $now,
                ]);

            // Cộng lại tồn kho cho từng biến thể trong đơn.
            $items = DB::table('order_items')
                ->where('order_id', $lockedOrder->id)
                ->get();

            foreach ($items as $item) {
                DB::table('product_variants')
                    ->where('id', $item->product_variant_id)
                    ->increment('stock', (int) $item->quantity, ['updated_at' => $now]);
            }

            // Đổi các giao dịch thanh toán đang chờ (pending) sang đã hủy (cancelled).
            DB::table('payments')
                ->where('order_id', $lockedOrder->id)
                ->where('status', 'pending')
                ->update([
                    'status' => 'cancelled',
                    'updated_at' => $now,
                ]);

            return [
                'ok' => true,
                'status_code' => 200,
                'message' => 'Đã hủy đơn hàng thành công.',
            ];
        });
    }

    /**
     * Kiểm tra phiên Checkout trên Stripe và đóng phiên nếu còn mở để khách không thể thanh toán sau khi hủy.
     *
     * @return array{ok: bool, status_code: int, message: string}
     */
    private function handlePendingStripeSession(string $sessionId): array
    {
        $secret = trim((string) config('services.stripe.secret', ''));

        if ($secret === '' || str_contains($secret, 'your_secret')) {
            return $this->fail(
                422,
                'Chưa cấu hình STRIPE_SECRET hợp lệ nên không thể kiểm tra phiên thanh toán Stripe để hủy đơn.'
            );
        }

        try {
            $session = $this->retrieveStripeSession($secret, $sessionId);
        } catch (InvalidRequestException $e) {
            // Dữ liệu mẫu hoặc phiên không tồn tại trên Stripe -> cho phép hủy tiếp bình thường.
            if ($this->isStripeSessionNotFound($e)) {
                return $this->ok();
            }

            return $this->fail(
                422,
                'Không thể kiểm tra phiên thanh toán Stripe: ' . $e->getMessage()
            );
        } catch (Throwable) {
            return $this->fail(
                502,
                'Không thể kết nối Stripe để kiểm tra phiên thanh toán, vui lòng thử lại sau.'
            );
        }

        $paymentStatus = $session->payment_status ?? null;
        $sessionStatus = $session->status ?? null;

        // Nếu trên Stripe khách đã thanh toán rồi thì từ chối hủy (tránh hủy nhầm đơn đã thu tiền).
        if ($paymentStatus === 'paid') {
            return $this->fail(422, 'Đơn hàng đã được thanh toán trên Stripe, không thể hủy.');
        }

        // Phiên đã hết hạn -> cho phép hủy tiếp.
        if ($sessionStatus === 'expired') {
            return $this->ok();
        }

        // Phiên còn đang mở -> gọi Stripe đóng phiên trước khi hủy đơn trong database.
        if ($sessionStatus === 'open') {
            try {
                $this->expireStripeSession($secret, $sessionId);

                return $this->ok();
            } catch (InvalidRequestException $e) {
                if ($this->isStripeSessionNotFound($e) || $this->isStripeSessionAlreadyExpired($e)) {
                    return $this->ok();
                }

                return $this->fail(
                    422,
                    'Không thể đóng phiên thanh toán Stripe (có thể khách vừa thanh toán), vui lòng kiểm tra lại đơn hàng.'
                );
            } catch (Throwable) {
                return $this->fail(
                    502,
                    'Không thể kết nối Stripe để đóng phiên thanh toán, vui lòng thử lại sau.'
                );
            }
        }

        // Phiên đã hoàn tất (complete) hoặc trạng thái bất thường -> từ chối hủy để tránh lệch thanh toán.
        return $this->fail(
            422,
            'Phiên thanh toán Stripe không còn ở trạng thái mở nên không thể hủy đơn.'
        );
    }

    /**
     * Gọi Stripe lấy thông tin phiên thanh toán (tách riêng hàm protected để test giả lập mà không gọi Stripe thật).
     */
    protected function retrieveStripeSession(string $secret, string $sessionId): object
    {
        $stripe = new StripeClient($secret);

        return $stripe->checkout->sessions->retrieve($sessionId);
    }

    /**
     * Gọi Stripe đóng phiên thanh toán đang mở (tách riêng hàm protected để test giả lập mà không gọi Stripe thật).
     */
    protected function expireStripeSession(string $secret, string $sessionId): void
    {
        $stripe = new StripeClient($secret);
        $stripe->checkout->sessions->expire($sessionId);
    }

    private function hasPaidPayment(int $orderId): bool
    {
        return DB::table('payments')
            ->where('order_id', $orderId)
            ->where('status', 'paid')
            ->exists();
    }

    private function isStripeSessionNotFound(InvalidRequestException $e): bool
    {
        return $e->getHttpStatus() === 404
            || $e->getStripeCode() === 'resource_missing'
            || str_contains(strtolower($e->getMessage()), 'no such checkout.session');
    }

    private function isStripeSessionAlreadyExpired(InvalidRequestException $e): bool
    {
        return str_contains(strtolower($e->getMessage()), 'expired');
    }

    /**
     * @param  string[]  $allowedStatuses
     */
    private function buildInvalidStatusMessage(array $allowedStatuses, ?string $customMessage): string
    {
        if ($customMessage !== null && $customMessage !== '') {
            return $customMessage;
        }

        $labels = [
            'pending' => 'Chờ xác nhận',
            'confirmed' => 'Đã xác nhận',
            'shipping' => 'Đang giao',
            'completed' => 'Hoàn thành',
            'cancelled' => 'Đã hủy',
        ];

        $allowedLabels = array_map(
            fn (string $status) => $labels[$status] ?? $status,
            $allowedStatuses
        );

        return 'Chỉ có thể hủy đơn hàng đang ở trạng thái ' . implode(' hoặc ', $allowedLabels) . '.';
    }

    /**
     * @return array{ok: bool, status_code: int, message: string}
     */
    private function ok(): array
    {
        return [
            'ok' => true,
            'status_code' => 200,
            'message' => '',
        ];
    }

    /**
     * @return array{ok: bool, status_code: int, message: string}
     */
    private function fail(int $statusCode, string $message): array
    {
        return [
            'ok' => false,
            'status_code' => $statusCode,
            'message' => $message,
        ];
    }
}
