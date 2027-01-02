<?php

// Controller API quản lý Đơn hàng cho trang Admin:
// xem danh sách (tìm mã đơn/SĐT, lọc trạng thái, phân trang), xem chi tiết kèm lịch sử thanh toán,
// chuyển trạng thái đúng thứ tự từng bước và hủy đơn qua service dùng chung.

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Services\OrderCancellationService;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class OrderController extends Controller
{
    /**
     * Thứ tự chuyển trạng thái hợp lệ (mỗi lần chỉ được tiến đúng 1 bước).
     *
     * @var array<string, string>
     */
    private const NEXT_STATUS_MAP = [
        'pending' => 'confirmed',
        'confirmed' => 'shipping',
        'shipping' => 'completed',
    ];

    /**
     * Danh sách các trạng thái đơn hàng hợp lệ trong hệ thống.
     *
     * @var string[]
     */
    private const ALLOWED_STATUSES = [
        'pending',
        'confirmed',
        'shipping',
        'completed',
        'cancelled',
    ];

    /**
     * Nhãn tiếng Việt tương ứng với từng trạng thái đơn để ghép thông báo lỗi dễ hiểu.
     *
     * @var array<string, string>
     */
    private const STATUS_LABELS = [
        'pending' => 'Chờ xác nhận',
        'confirmed' => 'Đã xác nhận',
        'shipping' => 'Đang giao',
        'completed' => 'Hoàn thành',
        'cancelled' => 'Đã hủy',
    ];

    /**
     * GET /api/admin/orders
     * Danh sách đơn hàng có tìm kiếm theo mã đơn (12 hoặc #12) hoặc SĐT, lọc theo trạng thái và phân trang.
     */
    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'status' => ['nullable', 'string', Rule::in(array_merge(['all'], self::ALLOWED_STATUSES))],
            'from' => 'bail|required_with:to|filled|date_format:Y-m-d|after_or_equal:0001-01-01',
            'to' => 'bail|required_with:from|filled|date_format:Y-m-d|after_or_equal:from',
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:50'],
        ], [
            'search.string' => 'Từ khóa tìm kiếm phải là chuỗi ký tự.',
            'search.max' => 'Từ khóa tìm kiếm không được vượt quá 100 ký tự.',
            'status.string' => 'Trạng thái lọc đơn hàng phải là chuỗi hợp lệ.',
            'status.in' => 'Trạng thái lọc đơn hàng không hợp lệ.',
            'from.required_with' => 'Vui lòng chọn đủ ngày bắt đầu và ngày kết thúc.',
            'to.required_with' => 'Vui lòng chọn đủ ngày bắt đầu và ngày kết thúc.',
            'from.filled' => 'Vui lòng chọn ngày bắt đầu.',
            'to.filled' => 'Vui lòng chọn ngày kết thúc.',
            'from.date_format' => 'Ngày bắt đầu không hợp lệ.',
            'from.after_or_equal' => 'Ngày bắt đầu không hợp lệ.',
            'to.date_format' => 'Ngày kết thúc không hợp lệ.',
            'to.after_or_equal' => 'Ngày kết thúc không được trước ngày bắt đầu.',
            'page.integer' => 'Số trang phải là số nguyên dương.',
            'page.min' => 'Số trang phải lớn hơn hoặc bằng 1.',
            'per_page.integer' => 'Số lượng đơn mỗi trang phải là số nguyên.',
            'per_page.min' => 'Số lượng đơn mỗi trang phải từ 1 đến 50.',
            'per_page.max' => 'Số lượng đơn mỗi trang phải từ 1 đến 50.',
        ]);

        $page = isset($validated['page']) ? (int) $validated['page'] : 1;
        $perPage = isset($validated['per_page']) ? (int) $validated['per_page'] : 10;
        $rawKeyword = isset($validated['search']) ? trim($validated['search']) : '';
        $statusFilter = isset($validated['status']) ? trim($validated['status']) : '';

        $query = DB::table('orders');
        if (isset($validated['from'], $validated['to'])) {
            // Mốc cuối là 00:00 ngày kế tiếp ở Việt Nam để tính đủ cả ngày kết thúc.
            $from = CarbonImmutable::parse($validated['from'], 'Asia/Ho_Chi_Minh')->utc();
            $until = CarbonImmutable::parse($validated['to'], 'Asia/Ho_Chi_Minh')->addDay()->utc();
            $query->where('orders.created_at', '>=', $from)->where('orders.created_at', '<', $until);
        }

        // Số trên các tab chỉ phụ thuộc kỳ, không phụ thuộc tab, từ khóa hay trang đang xem.
        $statusCounts = $this->buildStatusCounts(clone $query);
        $query->select([
            'orders.id',
            'orders.user_id',
            'orders.receiver_name',
            'orders.phone',
            'orders.payment_method',
            'orders.status',
            'orders.total',
            'orders.note',
            'orders.created_at',
            'orders.updated_at',
        ]);

        // Tìm theo mã đơn ("12" hoặc "#12") hoặc theo số điện thoại người nhận (escape wildcard LIKE).
        if ($rawKeyword !== '') {
            if (str_starts_with($rawKeyword, '#')) {
                $idPart = ltrim($rawKeyword, '#');
                if ($idPart !== '' && ctype_digit($idPart) && strlen($idPart) <= 9) {
                    $query->where('orders.id', (int) $idPart);
                } else {
                    $query->whereRaw('1 = 0');
                }
            } elseif (ctype_digit($rawKeyword) && strlen($rawKeyword) <= 9) {
                $orderId = (int) $rawKeyword;
                $phonePattern = '%' . $this->escapeLikeKeyword($rawKeyword) . '%';
                $query->where(function ($subQuery) use ($orderId, $phonePattern) {
                    $subQuery->where('orders.id', $orderId)
                        ->orWhereRaw("orders.phone LIKE ? ESCAPE '!'", [$phonePattern]);
                });
            } else {
                $phonePattern = '%' . $this->escapeLikeKeyword(mb_strtolower($rawKeyword)) . '%';
                $query->whereRaw("LOWER(orders.phone) LIKE ? ESCAPE '!'", [$phonePattern]);
            }
        }

        // Lọc theo trạng thái đơn nếu có truyền và khác "all".
        if ($statusFilter !== '' && $statusFilter !== 'all') {
            $query->where('orders.status', $statusFilter);
        }

        $paginator = $query
            ->orderByDesc('orders.id')
            ->paginate($perPage, ['*'], 'page', $page);

        $orders = collect($paginator->items());
        $orderIds = $orders->pluck('id')->map(fn ($id) => (int) $id)->all();

        // Nạp trạng thái thanh toán theo lô cho các đơn trong trang hiện tại để tránh truy vấn N+1.
        $paymentsByOrder = $this->loadPaymentsByOrderIds($orderIds);

        $data = $orders->map(function ($order) use ($paymentsByOrder) {
            $orderPayments = $paymentsByOrder[(int) $order->id] ?? collect();

            return [
                'id' => (int) $order->id,
                'user_id' => (int) $order->user_id,
                'receiver_name' => $order->receiver_name,
                'phone' => $order->phone,
                'payment_method' => $order->payment_method,
                'payment_status' => $this->resolvePaymentStatus($orderPayments),
                'status' => $order->status,
                'total' => (float) $order->total,
                'return_requested' => $this->hasReturnRequest($order->note),
                'created_at' => $order->created_at,
                'updated_at' => $order->updated_at,
            ];
        })->values()->all();

        return response()->json([
            'data' => $data,
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
                'from' => $paginator->firstItem(),
                'to' => $paginator->lastItem(),
                'status_counts' => $statusCounts,
            ],
        ]);
    }

    /**
     * GET /api/admin/orders/{id}
     * Chi tiết 1 đơn hàng: người nhận, sản phẩm kèm ảnh/size/màu, lịch sử thanh toán mới nhất trước và cờ thao tác.
     */
    public function show(int $id): JsonResponse
    {
        $detail = $this->buildOrderDetail($id);

        if ($detail === null) {
            return response()->json(['message' => 'Không tìm thấy đơn hàng.'], 404);
        }

        return response()->json([
            'data' => $detail,
        ]);
    }

    /**
     * PATCH /api/admin/orders/{id}/status
     * Chuyển trạng thái đơn đúng 1 bước: pending -> confirmed -> shipping -> completed.
     */
    public function updateStatus(Request $request, int $id): JsonResponse
    {
        $validated = $request->validate([
            'status' => ['required', 'string', Rule::in(self::ALLOWED_STATUSES)],
        ], [
            'status.required' => 'Vui lòng chọn trạng thái mới cho đơn hàng.',
            'status.string' => 'Trạng thái đơn hàng phải là chuỗi hợp lệ.',
            'status.in' => 'Trạng thái đơn hàng không hợp lệ.',
        ]);

        $targetStatus = $validated['status'];

        $result = DB::transaction(function () use ($id, $targetStatus) {
            // Khóa dòng đơn hàng để tránh 2 quản trị viên cập nhật trạng thái cùng lúc gây sai thứ tự.
            $lockedOrder = DB::table('orders')
                ->where('id', $id)
                ->lockForUpdate()
                ->first();

            if (!$lockedOrder) {
                return [
                    'ok' => false,
                    'status_code' => 404,
                    'message' => 'Không tìm thấy đơn hàng.',
                ];
            }

            if ($targetStatus === 'cancelled') {
                return [
                    'ok' => false,
                    'status_code' => 422,
                    'message' => 'Không thể hủy đơn bằng API đổi trạng thái, vui lòng dùng chức năng Hủy đơn.',
                ];
            }

            $expectedNext = self::NEXT_STATUS_MAP[$lockedOrder->status] ?? null;

            if ($expectedNext === null) {
                return [
                    'ok' => false,
                    'status_code' => 422,
                    'message' => 'Đơn hàng đã kết thúc, không thể chuyển sang trạng thái khác.',
                ];
            }

            if ($targetStatus !== $expectedNext) {
                $currentLabel = self::STATUS_LABELS[$lockedOrder->status] ?? $lockedOrder->status;
                $expectedLabel = self::STATUS_LABELS[$expectedNext] ?? $expectedNext;

                return [
                    'ok' => false,
                    'status_code' => 422,
                    'message' => "Chỉ được chuyển đúng 1 bước theo thứ tự: từ {$currentLabel} sang {$expectedLabel}.",
                ];
            }

            // Đơn Stripe phải có ít nhất 1 giao dịch đã thanh toán (paid) mới được xác nhận/giao/hoàn thành.
            if ($lockedOrder->payment_method === 'stripe') {
                $hasPaidPayment = DB::table('payments')
                    ->where('order_id', $lockedOrder->id)
                    ->where('status', 'paid')
                    ->exists();

                if (!$hasPaidPayment) {
                    return [
                        'ok' => false,
                        'status_code' => 422,
                        'message' => 'Đơn thanh toán qua Stripe chưa được thanh toán, chưa thể chuyển trạng thái.',
                    ];
                }
            }

            $now = now();

            DB::table('orders')
                ->where('id', $lockedOrder->id)
                ->update([
                    'status' => $targetStatus,
                    'updated_at' => $now,
                ]);

            // Đơn COD khi giao thành công (completed) thì chỉ ghi nhận đúng 1 giao dịch đã trả tiền (paid).
            if ($lockedOrder->payment_method === 'cod' && $targetStatus === 'completed') {
                $hasPaidCod = DB::table('payments')
                    ->where('order_id', $lockedOrder->id)
                    ->where('status', 'paid')
                    ->exists();

                if (!$hasPaidCod) {
                    // Chỉ chọn đúng 1 giao dịch pending mới nhất để tránh ghi nhận thanh toán trùng.
                    $latestPendingPayment = DB::table('payments')
                        ->where('order_id', $lockedOrder->id)
                        ->where('status', 'pending')
                        ->orderByDesc('created_at')
                        ->orderByDesc('id')
                        ->first();

                    if ($latestPendingPayment) {
                        DB::table('payments')
                            ->where('id', $latestPendingPayment->id)
                            ->update([
                                'status' => 'paid',
                                'paid_at' => $now,
                                'updated_at' => $now,
                            ]);
                    } else {
                        DB::table('payments')->insert([
                            'order_id' => $lockedOrder->id,
                            'stripe_session_id' => null,
                            'payment_intent_id' => null,
                            'amount' => $lockedOrder->total,
                            'status' => 'paid',
                            'paid_at' => $now,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]);
                    }
                }
            }

            return [
                'ok' => true,
                'status_code' => 200,
                'message' => 'Đã cập nhật trạng thái đơn hàng thành công.',
            ];
        });

        if (!$result['ok']) {
            return response()->json([
                'message' => $result['message'],
            ], $result['status_code']);
        }

        return response()->json([
            'message' => $result['message'],
            'data' => $this->buildOrderDetail($id),
        ]);
    }

    /**
     * POST /api/admin/orders/{id}/cancel
     * Hủy đơn hàng từ trang Admin bằng service dùng chung (chỉ cho phép khi pending hoặc confirmed).
     */
    public function cancel(int $id): JsonResponse
    {
        $result = app(OrderCancellationService::class)->cancel(
            $id,
            ['pending', 'confirmed']
        );

        if (!$result['ok']) {
            return response()->json([
                'message' => $result['message'],
            ], $result['status_code']);
        }

        return response()->json([
            'message' => $result['message'],
            'data' => $this->buildOrderDetail($id),
        ]);
    }

    /**
     * Tổng hợp dữ liệu chi tiết 1 đơn hàng để trả thống nhất cho show, updateStatus và cancel.
     *
     * @return array<string, mixed>|null
     */
    private function buildOrderDetail(int $orderId): ?array
    {
        $order = DB::table('orders')
            ->leftJoin('users', 'users.id', '=', 'orders.user_id')
            ->where('orders.id', $orderId)
            ->select([
                'orders.*',
                'users.name as customer_name',
                'users.email as customer_email',
            ])
            ->first();

        if (!$order) {
            return null;
        }

        // Dùng leftJoin để vẫn hiển thị đủ dòng sản phẩm kể cả khi sản phẩm đã bị xóa mềm về sau.
        $rawItems = DB::table('order_items')
            ->leftJoin('product_variants', 'product_variants.id', '=', 'order_items.product_variant_id')
            ->leftJoin('products', 'products.id', '=', 'product_variants.product_id')
            ->where('order_items.order_id', $order->id)
            ->orderBy('order_items.id')
            ->select([
                'order_items.id',
                'order_items.product_variant_id',
                'order_items.product_name',
                'order_items.size',
                'order_items.color',
                'order_items.price',
                'order_items.quantity',
                'products.id as product_id',
                'products.slug as product_slug',
            ])
            ->get();

        $productIds = $rawItems->pluck('product_id')->filter()->unique()->values()->all();
        $imagesByProduct = [];

        if (!empty($productIds)) {
            $images = DB::table('product_images')
                ->whereIn('product_id', $productIds)
                ->orderBy('sort_order')
                ->orderBy('id')
                ->get();

            foreach ($images as $image) {
                if (!isset($imagesByProduct[$image->product_id])) {
                    $imagesByProduct[$image->product_id] = $image->url;
                }
            }
        }

        $items = $rawItems->map(function ($item) use ($imagesByProduct) {
            $price = (float) $item->price;
            $quantity = (int) $item->quantity;

            return [
                'id' => (int) $item->id,
                'product_id' => $item->product_id !== null ? (int) $item->product_id : null,
                'product_slug' => $item->product_slug,
                'product_variant_id' => (int) $item->product_variant_id,
                'product_name' => $item->product_name,
                'size' => $item->size ?? '',
                'color' => $item->color ?? '',
                'price' => $price,
                'quantity' => $quantity,
                'subtotal' => $price * $quantity,
                'image_url' => $item->product_id !== null ? ($imagesByProduct[$item->product_id] ?? null) : null,
            ];
        })->values()->all();

        // Lấy toàn bộ lịch sử thanh toán theo thứ tự mới nhất trước.
        $rawPayments = DB::table('payments')
            ->where('order_id', $order->id)
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->get();

        $payments = $rawPayments->map(fn ($payment) => [
            'id' => (int) $payment->id,
            'amount' => (float) $payment->amount,
            'status' => $payment->status,
            'stripe_session_id' => $payment->stripe_session_id,
            'payment_intent_id' => $payment->payment_intent_id,
            'paid_at' => $payment->paid_at,
            'created_at' => $payment->created_at,
        ])->values()->all();

        $hasPaidPayment = $rawPayments->contains(fn ($payment) => $payment->status === 'paid');
        $nextStatus = self::NEXT_STATUS_MAP[$order->status] ?? null;

        // Tính trạng thái bật/tắt nút chuyển bước tiếp theo cùng lý do để giao diện hiển thị rõ.
        $canAdvance = false;
        $advanceDisabledReason = null;

        if ($nextStatus !== null) {
            if ($order->payment_method === 'stripe' && !$hasPaidPayment) {
                $canAdvance = false;
                $advanceDisabledReason = 'Đơn thanh toán qua Stripe chưa được thanh toán, chưa thể chuyển trạng thái.';
            } else {
                $canAdvance = true;
            }
        }

        // Tính trạng thái bật/tắt nút Hủy đơn cùng lý do.
        $canCancel = false;
        $cancelDisabledReason = null;

        if ($order->status === 'cancelled') {
            $cancelDisabledReason = 'Đơn hàng đã ở trạng thái Đã hủy.';
        } elseif ($hasPaidPayment) {
            $cancelDisabledReason = 'Đơn hàng đã thanh toán thành công, hiện không thể hủy (chức năng hoàn tiền chưa được hỗ trợ).';
        } elseif (!in_array($order->status, ['pending', 'confirmed'], true)) {
            $cancelDisabledReason = 'Chỉ có thể hủy đơn hàng khi chưa giao (Chờ xác nhận hoặc Đã xác nhận).';
        } else {
            $canCancel = true;
        }

        return [
            'id' => (int) $order->id,
            'user_id' => (int) $order->user_id,
            'customer_name' => $order->customer_name,
            'customer_email' => $order->customer_email,
            'receiver_name' => $order->receiver_name,
            'phone' => $order->phone,
            'address' => $order->address,
            'note' => $order->note,
            'return_requested' => $this->hasReturnRequest($order->note),
            'payment_method' => $order->payment_method,
            'payment_status' => $this->resolvePaymentStatus($rawPayments),
            'status' => $order->status,
            'total' => (float) $order->total,
            'created_at' => $order->created_at,
            'updated_at' => $order->updated_at,
            'items' => $items,
            'payments' => $payments,
            'next_status' => $nextStatus,
            'can_advance' => $canAdvance,
            'advance_disabled_reason' => $advanceDisabledReason,
            'can_cancel' => $canCancel,
            'cancel_disabled_reason' => $cancelDisabledReason,
        ];
    }

    /**
     * Đếm số lượng đơn hàng theo từng trạng thái cho 6 tab lọc ở đầu trang quản trị.
     *
     * @return array<string, int>
     */
    private function buildStatusCounts(Builder $query): array
    {
        $counts = [
            'all' => 0,
            'pending' => 0,
            'confirmed' => 0,
            'shipping' => 0,
            'completed' => 0,
            'cancelled' => 0,
        ];

        $rows = $query
            ->selectRaw('status, COUNT(*) as aggregate')
            ->groupBy('status')
            ->get();

        foreach ($rows as $row) {
            $total = (int) $row->aggregate;
            $counts['all'] += $total;

            if (array_key_exists($row->status, $counts)) {
                $counts[$row->status] = $total;
            }
        }

        return $counts;
    }

    /**
     * Nạp danh sách giao dịch thanh toán (mới nhất trước) gom nhóm theo order_id.
     *
     * @param  int[]  $orderIds
     * @return array<int, Collection<int, object>>
     */
    private function loadPaymentsByOrderIds(array $orderIds): array
    {
        if (empty($orderIds)) {
            return [];
        }

        $grouped = [];
        $rows = DB::table('payments')
            ->whereIn('order_id', $orderIds)
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->get();

        foreach ($rows as $row) {
            $grouped[(int) $row->order_id][] = $row;
        }

        return array_map(fn (array $items) => collect($items), $grouped);
    }

    /**
     * Xác định trạng thái thanh toán đại diện của đơn hàng từ danh sách payments (đã sắp mới nhất trước).
     *
     * @param  Collection<int, object>  $payments
     */
    private function resolvePaymentStatus(Collection $payments): string
    {
        if ($payments->isEmpty()) {
            return 'pending';
        }

        $latestStatus = (string) $payments->first()->status;

        if ($latestStatus === 'refunded') {
            return 'refunded';
        }

        if ($payments->contains(fn ($payment) => $payment->status === 'paid')) {
            return 'paid';
        }

        return $latestStatus;
    }

    /**
     * Thoát các ký tự đại diện LIKE (!, %, _) để tìm đúng ký tự người dùng nhập trên cả PostgreSQL và SQLite.
     */
    private function escapeLikeKeyword(string $value): string
    {
        return str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $value);
    }

    private function hasReturnRequest(?string $note): bool
    {
        return is_string($note) && str_contains($note, '[Yêu cầu hoàn hàng]');
    }
}
