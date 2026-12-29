import axiosClient from './axiosClient.js';

export async function fetchCartApi(signal) {
  const response = await axiosClient.get('/cart', { signal });
  return response.data?.data ?? { items: [], total_quantity: 0, total_amount: 0 };
}

export async function addCartItemApi(payload) {
  const response = await axiosClient.post('/cart/items', payload);
  return response.data?.data;
}

export async function updateCartItemApi(itemId, quantity) {
  const response = await axiosClient.patch(`/cart/items/${itemId}`, { quantity });
  return response.data?.data;
}

export async function removeCartItemApi(itemId) {
  const response = await axiosClient.delete(`/cart/items/${itemId}`);
  return response.data?.data;
}

export async function clearCartApi() {
  const response = await axiosClient.delete('/cart');
  return response.data?.data;
}

export async function seedDemoCartApi() {
  const response = await axiosClient.post('/cart/seed-demo');
  return response.data?.data;
}
