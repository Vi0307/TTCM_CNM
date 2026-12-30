// Các hàm gọi API quản lý Đơn hàng của khu vực Admin (/api/admin/orders).

import axiosClient from './axiosClient.js';

const DEFAULT_STATUS_COUNTS = {
  all: 0,
  pending: 0,
  confirmed: 0,
  shipping: 0,
  completed: 0,
  cancelled: 0,
};

export async function getAdminOrders(params = {}, options = {}) {
  const response = await axiosClient.get('/admin/orders', {
    params,
    signal: options.signal,
  });

  const meta = response.data?.meta ?? {};

  return {
    data: response.data?.data ?? [],
    meta: {
      current_page: meta.current_page ?? 1,
      last_page: meta.last_page ?? 1,
      per_page: meta.per_page ?? 10,
      total: meta.total ?? 0,
      from: meta.from ?? null,
      to: meta.to ?? null,
      status_counts: {
        ...DEFAULT_STATUS_COUNTS,
        ...(meta.status_counts ?? {}),
      },
    },
  };
}

export async function getAdminOrder(id, options = {}) {
  const response = await axiosClient.get(`/admin/orders/${id}`, {
    signal: options.signal,
  });
  return response.data?.data ?? null;
}

export async function updateAdminOrderStatus(id, status) {
  const response = await axiosClient.patch(`/admin/orders/${id}/status`, {
    status,
  });
  return response.data;
}

export async function cancelAdminOrder(id) {
  const response = await axiosClient.post(`/admin/orders/${id}/cancel`);
  return response.data;
}
