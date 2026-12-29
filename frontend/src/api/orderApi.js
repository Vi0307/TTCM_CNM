import axiosClient from './axiosClient.js';

// Tạo đơn hàng mới (COD hoặc tạo Stripe Checkout Session)
export async function createOrderApi(payload) {
  const response = await axiosClient.post('/orders', payload);
  return response.data?.data;
}

export async function fetchOrdersApi(signal) {
  const response = await axiosClient.get('/orders', { signal });
  return response.data?.data ?? [];
}

// Xác nhận trạng thái thanh toán với Backend sau khi Stripe redirect về
export async function verifyStripeSessionApi(sessionId, signal) {
  const response = await axiosClient.get('/payments/stripe/verify', {
    params: { session_id: sessionId },
    signal,
  });
  return response.data?.data;
}
