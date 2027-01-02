// Gọi API chỉ đọc cho trang Tổng quan (/admin).

import axiosClient from './axiosClient.js';

export async function getAdminDashboard(params = {}, config = {}) {
  const response = await axiosClient.get('/admin/dashboard', {
    params,
    ...config,
  });
  return response.data;
}
