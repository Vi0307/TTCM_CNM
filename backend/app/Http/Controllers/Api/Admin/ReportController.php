<?php

// Báo cáo chỉ đọc. Mốc ngày nhập theo giờ Việt Nam, dữ liệu Laravel lưu UTC.
namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

class ReportController extends Controller
{
    public function index(Request $request): JsonResponse|StreamedResponse
    {
        $validator = Validator::make($request->all(), [
            'tab' => 'sometimes|in:revenue,orders,payments,stock',
            'from' => 'bail|required_unless:tab,stock|date_format:Y-m-d|after_or_equal:0001-01-01',
            'to' => 'bail|required_unless:tab,stock|date_format:Y-m-d|after_or_equal:from',
            'format' => 'sometimes|in:csv',
            'brand_id' => 'bail|sometimes|integer|min:1',
            'category_id' => 'bail|sometimes|integer|min:1',
            'type' => 'sometimes|in:bicycle,accessory',
            'page' => 'bail|sometimes|integer|min:1|max:1000000',
            'search' => 'bail|nullable|string|max:100',
            'method' => 'sometimes|in:cod,stripe',
            'status' => match ($request->query('tab')) {
                'payments' => 'sometimes|in:pending,paid,failed,cancelled,refunded',
                'stock' => 'sometimes|in:low,out,available',
                default => 'sometimes|in:pending,confirmed,shipping,completed,cancelled',
            },
        ], [
            'tab.in' => 'Loại báo cáo không hợp lệ.',
            'from.date_format' => 'Ngày bắt đầu không hợp lệ.',
            'from.after_or_equal' => 'Ngày bắt đầu không hợp lệ.',
            'to.date_format' => 'Ngày kết thúc không hợp lệ.',
            'to.after_or_equal' => 'Ngày kết thúc phải từ ngày bắt đầu trở đi.',
            'from.required_unless' => 'Vui lòng chọn ngày bắt đầu.',
            'to.required_unless' => 'Vui lòng chọn ngày kết thúc.',
            'format.in' => 'Định dạng xuất không hợp lệ.',
            'brand_id.*' => 'Hãng không hợp lệ.',
            'category_id.*' => 'Danh mục không hợp lệ.',
            'type.in' => 'Loại sản phẩm không hợp lệ.',
            'page.*' => 'Số trang phải là số nguyên từ 1 đến 1000000.',
            'search.string' => 'Từ khóa phải là chuỗi ký tự.',
            'search.max' => 'Từ khóa không được quá 100 ký tự.',
            'method.in' => 'Phương thức thanh toán không hợp lệ.',
            'status.in' => 'Trạng thái không hợp lệ.',
        ]);

        // Tránh phần tóm tắt tiếng Anh mặc định khi URL có nhiều lỗi cùng lúc.
        if ($validator->fails()) {
            return response()->json(['message' => $validator->errors()->first(), 'errors' => $validator->errors()], 422);
        }
        $filters = $validator->validated();
        $tab = $filters['tab'] ?? 'revenue';
        $term = trim($filters['search'] ?? '');
        $status = $filters['status'] ?? null;
        $export = isset($filters['format']);
        $options = [];
        $summary = [];
        $series = [];

        if ($tab === 'stock') {
            // Tồn kho là số hiện tại, không suy diễn tồn kho quá khứ từ đơn hàng.
            $query = DB::table('product_variants as v')
                ->join('products as p', 'p.id', '=', 'v.product_id')
                ->join('brands as b', 'b.id', '=', 'p.brand_id')
                ->join('categories as c', 'c.id', '=', 'p.category_id')
                ->whereNull('p.deleted_at')
                ->select('v.id', 'p.name', 'b.name as brand', 'c.name as category', 'c.type', 'v.size', 'v.color', 'v.stock', 'v.is_active', 'p.is_active as product_active')
                ->orderBy('v.stock')->orderBy('v.id');
            if (!$export) {
                $options['brands'] = DB::table('brands')->orderBy('name')->get(['id', 'name']);
                $options['categories'] = DB::table('categories')->orderBy('name')->get(['id', 'name', 'type']);
            }
            foreach (['brand_id' => 'p.brand_id', 'category_id' => 'p.category_id', 'type' => 'c.type'] as $filter => $column) {
                if (isset($filters[$filter])) {
                    $query->where($column, $filters[$filter]);
                }
            }
            if ($term !== '') {
                $pattern = '%'.strtr(mb_strtolower($term), ['!' => '!!', '%' => '!%', '_' => '!_']).'%';
                $query->where(function ($q) use ($pattern) {
                    foreach (['p.name', 'v.size', 'v.color'] as $column) {
                        $q->orWhereRaw("LOWER($column) LIKE ? ESCAPE '!'", [$pattern]);
                    }
                });
            }
            match ($status) {
                'out' => $query->where('v.stock', '<=', 0),
                'low' => $query->whereBetween('v.stock', [1, 5]),
                'available' => $query->where('v.stock', '>', 0),
                default => null,
            };
            if (!$export) {
                $summary['units'] = (clone $query)->sum('v.stock');
            }
        } else {
            $from = CarbonImmutable::parse($filters['from'], 'Asia/Ho_Chi_Minh')->startOfDay();
            $until = CarbonImmutable::parse($filters['to'], 'Asia/Ho_Chi_Minh')->startOfDay()->addDay();
            $query = DB::table('orders as o')
                ->select('o.id as order_id', 'o.receiver_name', 'o.payment_method', 'o.status as order_status', 'o.total');
            if (isset($filters['method'])) {
                $query->where('o.payment_method', $filters['method']);
            }

            $time = 'o.created_at';
            if ($tab === 'payments') {
                $query->join('payments as p', 'p.order_id', '=', 'o.id')
                    ->addSelect('p.id', 'p.status', 'p.amount', 'p.paid_at', 'p.created_at');
                $time = 'COALESCE(p.paid_at, p.created_at)';
            } elseif ($tab === 'revenue') {
                // Một đơn có thể thử thanh toán nhiều lần. Chọn lần thu đầu tiên trước khi lọc ngày.
                $paid = DB::table('payments')->select('order_id')
                    ->selectRaw('MIN(paid_at) as collected_at')
                    ->where('status', 'paid')->whereNotNull('paid_at')
                    ->groupBy('order_id');
                $query->joinSub($paid, 'r', 'r.order_id', '=', 'o.id')
                    ->where('o.status', '!=', 'cancelled')
                    ->whereNotExists(function ($q) {
                        $q->selectRaw('1')->from('payments as refund')
                            ->whereColumn('refund.order_id', 'o.id')->where('refund.status', 'refunded');
                    });
                $time = 'r.collected_at';
            }
            $query->whereRaw("$time >= ? AND $time < ?", [$from->utc(), $until->utc()]);
            if ($term !== '') {
                $id = ltrim($term, '#');
                $query->where(function ($q) use ($id, $tab, $term) {
                    $q->whereRaw('CAST(o.id AS TEXT) = ?', [$id]);
                    if ($tab === 'payments') {
                        $q->orWhereRaw('CAST(p.id AS TEXT) = ?', [$id])
                            ->orWhere('p.stripe_session_id', $term)->orWhere('p.payment_intent_id', $term);
                    }
                });
            }

            // Tổng theo kỳ giữ nguyên khi bấm vào một trạng thái để xem các đơn tương ứng.
            if ($tab === 'orders' && !$export) {
                $summary['counts'] = (clone $query)->select('o.status')->selectRaw('COUNT(*) as count')
                    ->groupBy('o.status')->pluck('count', 'status');
            }
            if ($status) {
                $query->where($tab === 'payments' ? 'p.status' : 'o.status', $status);
            }

            if ($tab === 'revenue' && !$export) {
                $localTime = DB::getDriverName() === 'sqlite'
                    ? "date($time, '+7 hours')"
                    : "CAST($time + INTERVAL '7 hours' AS DATE)";
                $series = (clone $query)->select([])->selectRaw("$localTime as day, SUM(o.total) as amount")
                    ->groupByRaw($localTime)->orderBy('day')->get();
                $byMethod = (clone $query)->select('o.payment_method')->selectRaw('SUM(o.total) as amount')
                    ->groupBy('o.payment_method')->pluck('amount', 'payment_method');
                $summary = ['amount' => $series->sum('amount'), 'cod' => $byMethod['cod'] ?? 0,
                    'stripe' => $byMethod['stripe'] ?? 0];
            }
            $query->selectRaw("$time as occurred_at")->orderByRaw("$time DESC")
                ->orderByDesc($tab === 'payments' ? 'p.id' : 'o.id');
        }

        if ($export) {
            return $this->exportCsv($query, $tab);
        }

        $rows = $query->paginate(10);
        return response()->json([
            'data' => $rows->items(), 'summary' => $summary, 'series' => $series, 'options' => $options,
            'meta' => [
                'total' => $rows->total(), 'current_page' => $rows->currentPage(),
                'last_page' => $rows->lastPage(), 'from' => $rows->firstItem(), 'to' => $rows->lastItem(),
            ],
        ]);
    }

    // Cùng truy vấn và thứ tự với bảng, xuất toàn bộ kết quả trước khi phân trang.
    private function exportCsv(Builder $query, string $tab): StreamedResponse
    {
        $headers = match ($tab) {
            'stock' => ['Mã biến thể', 'Sản phẩm', 'Hãng', 'Loại', 'Danh mục', 'Kích thước', 'Màu', 'Kinh doanh', 'Tồn kho'],
            'payments' => ['Mã giao dịch', 'Mã đơn', 'Người nhận', 'Phương thức', 'Giao dịch', 'Ngày tạo (VN)', 'Ngày thanh toán (VN)', 'Số tiền (VND)'],
            default => ['Mã đơn', 'Người nhận', 'Phương thức', 'Trạng thái đơn',
                $tab === 'orders' ? 'Ngày đặt (VN)' : 'Ngày thu (VN)', $tab === 'orders' ? 'Giá trị đơn (VND)' : 'Đã thu (VND)'],
        };

        return response()->streamDownload(function () use ($headers, $query, $tab) {
            $orders = ['pending' => 'Chờ xác nhận', 'confirmed' => 'Đã xác nhận', 'shipping' => 'Đang giao',
                'completed' => 'Hoàn thành', 'cancelled' => 'Đã hủy'];
            $payments = ['pending' => 'Chờ thanh toán', 'paid' => 'Đã thanh toán', 'failed' => 'Thanh toán thất bại',
                'cancelled' => 'Giao dịch đã hủy', 'refunded' => 'Đã hoàn tiền'];
            $date = fn ($value) => $value
                ? CarbonImmutable::parse($value, 'UTC')->setTimezone('Asia/Ho_Chi_Minh')->format('d/m/Y H:i') : '';
            $file = fopen('php://output', 'w');
            fwrite($file, "\xEF\xBB\xBF"); // Giữ dấu tiếng Việt khi mở bằng Excel.
            // Excel trên máy demo dùng dấu chấm phẩy khi mở trực tiếp file CSV.
            $separator = ';';
            fputcsv($file, $headers, $separator, '"', '');
            foreach ($query->cursor() as $row) {
                $values = match ($tab) {
                    'stock' => [$row->id, $row->name, $row->brand, $row->type === 'bicycle' ? 'Xe đạp' : 'Phụ kiện',
                        $row->category, $row->size, $row->color,
                        $row->product_active && $row->is_active ? 'Đang bán' : 'Ngừng bán', $row->stock],
                    'payments' => [$row->id, $row->order_id, $row->receiver_name, strtoupper($row->payment_method),
                        $payments[$row->status] ?? $row->status, $date($row->created_at), $date($row->paid_at), $row->amount],
                    default => [$row->order_id, $row->receiver_name, strtoupper($row->payment_method),
                        $orders[$row->order_status] ?? $row->order_status, $date($row->occurred_at), $row->total],
                };
                // Dữ liệu nhập từ khách hoặc sản phẩm phải được đọc như chữ, tránh công thức bảng tính.
                foreach ($values as $i => $value) {
                    if (is_string($value) && preg_match('/^[\s\p{Z}\x{FEFF}]*[=+\-@]/u', $value)) {
                        $values[$i] = "'".$value;
                    }
                }
                fputcsv($file, $values, $separator, '"', '');
            }
            fclose($file);
        }, "bao-cao-$tab.csv", ['Content-Type' => 'text/csv; charset=UTF-8', 'Cache-Control' => 'private, no-store']);
    }
}
