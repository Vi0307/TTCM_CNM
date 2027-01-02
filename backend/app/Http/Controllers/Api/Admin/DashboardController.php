<?php

// API chỉ đọc cho trang Tổng quan (/admin). Quy tắc lọc giờ Việt Nam (UTC+7), doanh thu,
// trạng thái đơn, tồn kho và khách hàng đồng bộ hoàn toàn với ReportController, OrderController và UserController.

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

class DashboardController extends Controller
{
    private const TIMEZONE = 'Asia/Ho_Chi_Minh';
    private const GUEST_EMAIL = 'guest@velotech.local';
    private const MAX_RANGE_DAYS = 92;

    /**
     * @var string[]
     */
    private const ORDER_STATUSES = [
        'pending',
        'confirmed',
        'shipping',
        'completed',
        'cancelled',
    ];

    public function index(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'from' => 'bail|required_with:to|filled|date_format:Y-m-d|after_or_equal:0001-01-01',
            'to' => 'bail|required_with:from|filled|date_format:Y-m-d|after_or_equal:from',
        ], [
            'from.required_with' => 'Vui lòng chọn đủ ngày bắt đầu và ngày kết thúc.',
            'to.required_with' => 'Vui lòng chọn đủ ngày bắt đầu và ngày kết thúc.',
            'from.filled' => 'Vui lòng chọn đủ ngày bắt đầu và ngày kết thúc.',
            'to.filled' => 'Vui lòng chọn đủ ngày bắt đầu và ngày kết thúc.',
            'from.date_format' => 'Ngày bắt đầu không hợp lệ.',
            'from.after_or_equal' => 'Ngày bắt đầu không hợp lệ.',
            'to.date_format' => 'Ngày kết thúc không hợp lệ.',
            'to.after_or_equal' => 'Ngày kết thúc phải từ ngày bắt đầu trở đi.',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'message' => $validator->errors()->first(),
                'errors' => $validator->errors(),
            ], 422);
        }

        $validated = $validator->validated();
        $todayVn = CarbonImmutable::now(self::TIMEZONE)->startOfDay();

        if (!empty($validated['from']) && !empty($validated['to'])) {
            $fromDate = CarbonImmutable::parse($validated['from'], self::TIMEZONE)->startOfDay();
            $toDate = CarbonImmutable::parse($validated['to'], self::TIMEZONE)->startOfDay();
        } else {
            // Mặc định 7 ngày gần nhất tính cả hôm nay (UTC+7).
            $fromDate = $todayVn->subDays(6);
            $toDate = $todayVn;
        }

        $rangeDays = (int) $fromDate->diffInDays($toDate) + 1;
        if ($rangeDays > self::MAX_RANGE_DAYS) {
            $message = 'Khoảng thời gian tối đa là 92 ngày. Vui lòng xem khoảng dài hơn tại trang Báo cáo.';

            return response()->json([
                'message' => $message,
                'errors' => ['to' => [$message]],
            ], 422);
        }

        $fromUtc = $fromDate->utc();
        $untilUtc = $toDate->addDay()->utc();
        $previousStart = $fromDate->subDays($rangeDays);

        // 1. Doanh thu trong kỳ, biểu đồ theo ngày và tỷ trọng COD / Stripe (khớp ReportController tab revenue).
        $paidSubquery = DB::table('payments')
            ->select('order_id')
            ->selectRaw('MIN(paid_at) as collected_at')
            ->where('status', 'paid')
            ->whereNotNull('paid_at')
            ->groupBy('order_id');

        $revenueBase = DB::table('orders as o')
            ->joinSub($paidSubquery, 'r', 'r.order_id', '=', 'o.id')
            ->where('o.status', '!=', 'cancelled')
            ->whereNotExists(function ($q) {
                $q->selectRaw('1')
                    ->from('payments as refund')
                    ->whereColumn('refund.order_id', 'o.id')
                    ->where('refund.status', 'refunded');
            });

        $previousRevenue = (float) (clone $revenueBase)
            ->whereRaw('r.collected_at >= ? AND r.collected_at < ?', [$previousStart->utc(), $fromUtc])
            ->sum('o.total');
        $revenueBase->whereRaw('r.collected_at >= ? AND r.collected_at < ?', [$fromUtc, $untilUtc]);

        $localDayExpr = $this->vietnamDay('r.collected_at');

        $rawSeries = (clone $revenueBase)
            ->selectRaw("$localDayExpr as day, SUM(o.total) as amount, COUNT(*) as orders_count")
            ->groupByRaw($localDayExpr)
            ->orderBy('day')
            ->get()
            ->keyBy(fn ($row) => (string) $row->day);

        $revenueSeries = [];
        $revenueTotal = 0.0;
        $paidOrdersCount = 0;

        for ($cursor = $fromDate; $cursor->lessThanOrEqualTo($toDate); $cursor = $cursor->addDay()) {
            $dayKey = $cursor->format('Y-m-d');
            $row = $rawSeries->get($dayKey);
            $amount = $row ? (float) $row->amount : 0.0;
            $ordersCount = $row ? (int) $row->orders_count : 0;

            $revenueTotal += $amount;
            $paidOrdersCount += $ordersCount;
            $revenueSeries[] = [
                'day' => $dayKey,
                'amount' => $amount,
                'orders_count' => $ordersCount,
            ];
        }

        $methodRows = (clone $revenueBase)
            ->select('o.payment_method')
            ->selectRaw('SUM(o.total) as amount, COUNT(*) as orders_count')
            ->groupBy('o.payment_method')
            ->get()
            ->keyBy('payment_method');

        $revenueByMethod = [
            'cod' => [
                'amount' => isset($methodRows['cod']) ? (float) $methodRows['cod']->amount : 0.0,
                'orders_count' => isset($methodRows['cod']) ? (int) $methodRows['cod']->orders_count : 0,
            ],
            'stripe' => [
                'amount' => isset($methodRows['stripe']) ? (float) $methodRows['stripe']->amount : 0.0,
                'orders_count' => isset($methodRows['stripe']) ? (int) $methodRows['stripe']->orders_count : 0,
            ],
        ];

        // 2. Số đơn và phân bổ theo trạng thái trong kỳ (theo ngày đặt, khớp ReportController tab orders).
        $orderDay = $this->vietnamDay('created_at');
        $dailyCounts = DB::table('orders')
            ->whereRaw('created_at >= ? AND created_at < ?', [$fromUtc, $untilUtc])
            ->select('status')
            ->selectRaw("$orderDay as day, COUNT(*) as count")
            ->groupByRaw("$orderDay, status")
            ->get();

        // Cột đơn và thẻ tổng dùng chung một lần đếm. Mượn trục ngày đã bù ngày trống của doanh thu.
        $ordersByStatus = array_fill_keys(self::ORDER_STATUSES, 0);
        $ordersSeries = [];
        foreach ($revenueSeries as $point) {
            $day = $point['day'];
            $ordersSeries[$day] = ['day' => $day, 'active' => 0, 'cancelled' => 0];
        }
        foreach ($dailyCounts as $row) {
            $count = (int) $row->count;
            $ordersByStatus[$row->status] += $count;
            $segment = $row->status === 'cancelled' ? 'cancelled' : 'active';
            $ordersSeries[$row->day][$segment] += $count;
        }
        $ordersInPeriod = array_sum($ordersByStatus);
        $previousOrders = DB::table('orders')
            ->whereRaw('created_at >= ? AND created_at < ?', [$previousStart->utc(), $fromUtc])
            ->count();

        // 3. Đơn chờ xác nhận hiện tại và 5 đơn chờ mới nhất (không lọc theo kỳ).
        $pendingOrdersCurrent = (int) DB::table('orders')
            ->where('status', 'pending')
            ->count();

        $rawPendingOrders = DB::table('orders')
            ->where('status', 'pending')
            ->select(['id', 'receiver_name', 'phone', 'payment_method', 'total', 'created_at'])
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->limit(5)
            ->get();

        $pendingOrderIds = $rawPendingOrders->pluck('id')->map(fn ($id) => (int) $id)->all();
        $paymentsByOrder = $this->loadPaymentsByOrderIds($pendingOrderIds);

        $latestPendingOrders = $rawPendingOrders->map(function ($order) use ($paymentsByOrder) {
            $orderPayments = $paymentsByOrder[(int) $order->id] ?? collect();

            return [
                'id' => (int) $order->id,
                'receiver_name' => $order->receiver_name,
                'phone' => $order->phone,
                'payment_method' => $order->payment_method,
                'payment_status' => $this->resolvePaymentStatus($orderPayments),
                'total' => (float) $order->total,
                'created_at' => $order->created_at,
            ];
        })->values()->all();

        // 4. Khách hàng (không tính admin và tài khoản khách vãng lai dùng chung).
        $customerBase = DB::table('users')
            ->where('role', 'user')
            ->where('email', '!=', self::GUEST_EMAIL);

        $customersTotal = (int) (clone $customerBase)->count();
        $customersNewInPeriod = (int) (clone $customerBase)
            ->whereRaw('created_at >= ? AND created_at < ?', [$fromUtc, $untilUtc])
            ->count();

        // 5. Phân loại sắp hết (1–5) / đã hết (<= 0) hiện tại (khớp ReportController tab stock).
        $stockBase = DB::table('product_variants as v')
            ->join('products as p', 'p.id', '=', 'v.product_id')
            ->whereNull('p.deleted_at');

        $lowStockCount = (int) (clone $stockBase)->whereBetween('v.stock', [1, 5])->count();
        $outOfStockCount = (int) (clone $stockBase)->where('v.stock', '<=', 0)->count();

        $lowStockVariants = (clone $stockBase)
            ->where('v.stock', '<=', 5)
            ->select([
                'v.id as variant_id',
                'p.id as product_id',
                'p.name as product_name',
                'v.size',
                'v.color',
                'v.stock',
                'v.is_active',
                'p.is_active as product_active',
            ])
            ->orderBy('v.stock')
            ->orderBy('v.id')
            ->limit(5)
            ->get()
            ->map(fn ($row) => [
                'variant_id' => (int) $row->variant_id,
                'product_id' => (int) $row->product_id,
                'product_name' => $row->product_name,
                'size' => $row->size ?? '',
                'color' => $row->color ?? '',
                'stock' => (int) $row->stock,
                'is_active' => (bool) $row->is_active,
                'product_active' => (bool) $row->product_active,
            ])
            ->values()
            ->all();

        // 6. Top 5 sản phẩm bán chạy trong kỳ (đơn đặt trong kỳ, trừ đơn đã hủy).
        $soldItems = DB::table('order_items as oi')
            ->join('orders as o', 'o.id', '=', 'oi.order_id')
            ->leftJoin('product_variants as pv', 'pv.id', '=', 'oi.product_variant_id')
            ->leftJoin('products as p', 'p.id', '=', 'pv.product_id')
            ->leftJoin('categories as c', 'c.id', '=', 'p.category_id')
            ->whereRaw('o.created_at >= ? AND o.created_at < ?', [$fromUtc, $untilUtc])
            ->where('o.status', '!=', 'cancelled');

        // Nhóm trên tất cả dòng đã bán, trước khi giới hạn Top 5 sản phẩm.
        $categories = (clone $soldItems)
            ->select('c.name')
            ->selectRaw('SUM(oi.quantity) as quantity_sold')
            ->groupBy('c.id', 'c.name')
            ->orderByDesc('quantity_sold')
            ->orderBy('c.id')
            ->get();
        $salesByCategory = $categories->take(5)->map(fn ($row) => [
            'name' => $row->name ?? 'Chưa phân loại',
            'quantity_sold' => (int) $row->quantity_sold,
        ])->all();
        if ($categories->count() > 5) {
            $salesByCategory[] = ['name' => 'Khác', 'quantity_sold' => (int) $categories->skip(5)->sum('quantity_sold')];
        }

        $rawTopProducts = $soldItems
            ->select([
                'p.id as product_id',
                'p.name as current_product_name',
                'p.deleted_at as product_deleted_at',
                'c.name as category_name',
            ])
            ->selectRaw('MAX(oi.product_name) as snapshot_product_name')
            ->selectRaw('SUM(oi.quantity) as quantity_sold')
            ->selectRaw('SUM(oi.price * oi.quantity) as gross_amount')
            ->groupBy('p.id', 'p.name', 'p.deleted_at', 'c.name')
            ->orderByDesc('quantity_sold')
            ->orderByDesc('gross_amount')
            ->orderBy('p.id')
            ->limit(5)
            ->get();

        $topProductIds = $rawTopProducts
            ->pluck('product_id')
            ->filter(fn ($id) => $id !== null)
            ->map(fn ($id) => (int) $id)
            ->unique()
            ->values()
            ->all();

        $imagesByProduct = $this->loadFirstImagesByProductIds($topProductIds);

        $topProducts = $rawTopProducts->map(function ($row) use ($imagesByProduct) {
            $productId = $row->product_id !== null ? (int) $row->product_id : null;

            return [
                'product_id' => $productId,
                'product_name' => $row->current_product_name ?: $row->snapshot_product_name,
                'category_name' => $row->category_name ?: '',
                'image_url' => $productId !== null ? ($imagesByProduct[$productId] ?? null) : null,
                'quantity_sold' => (int) $row->quantity_sold,
                'is_deleted' => $productId === null || $row->product_deleted_at !== null,
            ];
        })->values()->all();

        return response()->json([
            'period' => [
                'from' => $fromDate->format('Y-m-d'),
                'to' => $toDate->format('Y-m-d'),
                'timezone' => self::TIMEZONE,
            ],
            'previous_period' => [
                'from' => $previousStart->format('Y-m-d'),
                'to' => $fromDate->subDay()->format('Y-m-d'),
                'revenue' => $previousRevenue,
                'orders' => $previousOrders,
                'revenue_change_pct' => $this->changePercent($revenueTotal, $previousRevenue),
                'orders_change_pct' => $this->changePercent($ordersInPeriod, $previousOrders),
            ],
            'generated_at' => CarbonImmutable::now('UTC')->toIso8601String(),
            'kpis' => [
                'revenue' => [
                    'total' => $revenueTotal,
                    'paid_orders_count' => $paidOrdersCount,
                ],
                'orders_in_period' => $ordersInPeriod,
                'pending_orders_current' => $pendingOrdersCurrent,
                'customers' => [
                    'total' => $customersTotal,
                    'new_in_period' => $customersNewInPeriod,
                ],
                'stock_alerts_current' => [
                    'low_stock_count' => $lowStockCount,
                    'out_of_stock_count' => $outOfStockCount,
                ],
            ],
            'revenue_series' => $revenueSeries,
            'revenue_by_method' => $revenueByMethod,
            'orders_series' => array_values($ordersSeries),
            'sales_by_category' => $salesByCategory,
            'orders_by_status' => $ordersByStatus,
            'top_products' => $topProducts,
            'low_stock_variants' => $lowStockVariants,
            'latest_pending_orders' => $latestPendingOrders,
        ]);
    }

    private function changePercent(float $current, float $previous): ?float
    {
        return $previous > 0 ? round(($current - $previous) * 100 / $previous, 1) : null;
    }

    // Chỉ dùng các tên cột cố định trong controller, không lấy tên cột từ request.
    private function vietnamDay(string $column): string
    {
        return DB::getDriverName() === 'sqlite'
            ? "date($column, '+7 hours')"
            : "CAST($column + INTERVAL '7 hours' AS DATE)";
    }

    /**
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
            ->get(['order_id', 'status']);

        foreach ($rows as $row) {
            $grouped[(int) $row->order_id][] = $row;
        }

        return array_map(fn (array $items) => collect($items), $grouped);
    }

    /**
     * Xác định trạng thái thanh toán đại diện giống OrderController::resolvePaymentStatus.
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
     * @param  int[]  $productIds
     * @return array<int, string>
     */
    private function loadFirstImagesByProductIds(array $productIds): array
    {
        if (empty($productIds)) {
            return [];
        }

        $images = DB::table('product_images')
            ->whereIn('product_id', $productIds)
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get(['product_id', 'url']);

        $byProduct = [];
        foreach ($images as $image) {
            $productId = (int) $image->product_id;
            if (!isset($byProduct[$productId])) {
                $byProduct[$productId] = $image->url;
            }
        }

        return $byProduct;
    }
}
