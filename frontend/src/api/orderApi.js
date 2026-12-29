import axiosClient from './axiosClient.js';

export async function createOrderApi(payload) {
  const response = await axiosClient.post('/orders', payload);
  return response.data?.data;
}

export async function fetchOrdersApi(signal) {
  const response = await axiosClient.get('/orders', { signal });
  return response.data?.data ?? [];
}
