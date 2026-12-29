import axiosClient from './axiosClient.js';

// Tạo đơn hàng mới (COD hoặc tạo Stripe Checkout Session)
export async function createOrderApi(payload) {
  const response = await axiosClient.post('/orders', payload);
  return response.data?.data;
}

// Lấy danh sách đơn hàng của user (hỗ trợ lọc theo status)
export async function fetchOrdersApi(status = '', signal) {
  const params = {};
  if (status && status !== 'all') {
    params.status = status;
  }
  const response = await axiosClient.get('/orders', { params, signal });
  return {
    orders: response.data?.data ?? [],
    statusCounts: response.data?.meta?.status_counts ?? null,
  };
}

// Hủy đơn hàng (chỉ khi đơn ở trạng thái Chờ xác nhận)
export async function cancelOrderApi(orderId) {
  const response = await axiosClient.post(`/orders/${orderId}/cancel`);
  return response.data;
}

// Yêu cầu hoàn hàng (chỉ khi đơn đã Giao thành công / Hoàn thành)
export async function returnOrderApi(orderId, reason) {
  const response = await axiosClient.post(`/orders/${orderId}/return`, { reason });
  return response.data;
}

// Đánh giá sản phẩm trong đơn hàng đã hoàn thành
export async function reviewOrderItemApi(orderId, itemId, payload) {
  const response = await axiosClient.post(
    `/orders/${orderId}/items/${itemId}/review`,
    payload
  );
  return response.data;
}

// Xác nhận trạng thái thanh toán với Backend sau khi Stripe redirect về
export async function verifyStripeSessionApi(sessionId, signal) {
  const response = await axiosClient.get('/payments/stripe/verify', {
    params: { session_id: sessionId },
    signal,
  });
  return response.data?.data;
}
