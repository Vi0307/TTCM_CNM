// Các hằng số và hàm định dạng dùng chung cho khu vực quản lý Đơn hàng (danh sách, panel xem nhanh và trang chi tiết).

export const ORDER_STATUS_TABS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'pending', label: 'Chờ xác nhận' },
  { key: 'confirmed', label: 'Đã xác nhận' },
  { key: 'shipping', label: 'Đang giao' },
  { key: 'completed', label: 'Hoàn thành' },
  { key: 'cancelled', label: 'Đã hủy' },
];

export const VALID_ORDER_STATUS_KEYS = new Set(
  ORDER_STATUS_TABS.map((tab) => tab.key)
);

// 4 bước tiến trình theo đúng thứ tự backend cho phép (không ghi giờ từng bước vì API không có).
export const ORDER_PROGRESS_STEPS = [
  { key: 'pending', label: 'Chờ xác nhận' },
  { key: 'confirmed', label: 'Đã xác nhận' },
  { key: 'shipping', label: 'Đang giao' },
  { key: 'completed', label: 'Hoàn thành' },
];

export const ORDER_STATUS_META = {
  pending: { label: 'Chờ xác nhận', tone: 'pending' },
  confirmed: { label: 'Đã xác nhận', tone: 'confirmed' },
  shipping: { label: 'Đang giao', tone: 'shipping' },
  completed: { label: 'Hoàn thành', tone: 'completed' },
  cancelled: { label: 'Đã hủy', tone: 'cancelled' },
};

export const PAYMENT_STATUS_META = {
  pending: { label: 'Chờ thanh toán', tone: 'pending' },
  paid: { label: 'Đã thanh toán', tone: 'paid' },
  failed: { label: 'Thanh toán thất bại', tone: 'failed' },
  cancelled: { label: 'Giao dịch đã hủy', tone: 'cancelled' },
  refunded: { label: 'Đã hoàn tiền', tone: 'refunded' },
};

export const PAYMENT_METHOD_LABELS = {
  cod: 'COD',
  stripe: 'Stripe',
};

// Nhãn nút chuyển sang bước kế tiếp tương ứng với giá trị next_status backend trả về.
export const NEXT_STATUS_ACTION_LABELS = {
  confirmed: 'Xác nhận đơn',
  shipping: 'Bắt đầu giao hàng',
  completed: 'Hoàn thành đơn',
};

export function formatOrderVnd(amount) {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) {
    return '0 ₫';
  }
  return `${new Intl.NumberFormat('vi-VN').format(Number(amount))} ₫`;
}

// Laravel lưu UTC. Cùng một đơn phải hiển thị cùng ngày, giờ trên báo cáo và chi tiết.
const vietnamTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function formatOrderDateTime(value) {
  if (!value) return '—';
  const stamp = String(value).replace(' ', 'T');
  const date = new Date(/(Z|[+-]\d{2}:?\d{2})$/i.test(stamp) ? stamp : stamp + 'Z');
  return Number.isNaN(date.getTime()) ? String(value) : vietnamTime.format(date).replace(',', '');
}

export function getPaymentMethodLabel(method) {
  return PAYMENT_METHOD_LABELS[method] || method || '—';
}

export function parseOrderApiError(error, fallback) {
  if (!error?.response) {
    return 'Không thể kết nối tới máy chủ. Vui lòng thử lại sau.';
  }
  if (error.response.status === 401) {
    return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
  }
  if (error.response.status === 403) {
    return 'Bạn không có quyền thực hiện thao tác này.';
  }
  if (error.response.status === 404) {
    return error.response.data?.message || 'Không tìm thấy đơn hàng.';
  }

  // Ưu tiên thông báo validation chi tiết (422) nếu có, rồi mới tới message chung.
  const firstValidationError = error.response.data?.errors
    ? Object.values(error.response.data.errors).flat()[0]
    : null;

  return firstValidationError || error.response.data?.message || fallback;
}
