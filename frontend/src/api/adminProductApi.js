// Các hàm gọi API quản lý Sản phẩm, Phân loại (variants) và Ảnh của khu vực Admin (/api/admin/products).

import axiosClient from './axiosClient.js';

export async function getAdminProducts(params = {}) {
  const response = await axiosClient.get('/admin/products', { params });
  return {
    data: response.data?.data ?? [],
    meta: response.data?.meta ?? {
      current_page: 1,
      last_page: 1,
      per_page: 10,
      total: 0,
      from: null,
      to: null,
    },
  };
}

export async function getAdminProduct(id) {
  const response = await axiosClient.get(`/admin/products/${id}`);
  return response.data?.data ?? null;
}

export async function createAdminProduct(payload) {
  const response = await axiosClient.post('/admin/products', payload);
  return response.data;
}

export async function updateAdminProduct(id, payload) {
  const response = await axiosClient.put(`/admin/products/${id}`, payload);
  return response.data;
}

export async function deleteAdminProduct(id) {
  const response = await axiosClient.delete(`/admin/products/${id}`);
  return response.data;
}

// Tải từng ảnh một (tối đa 2MB/ảnh) để không bao giờ vượt giới hạn post_max_size=8MB mặc định của PHP.
export async function uploadAdminProductImage(productId, file, color = '') {
  const formData = new FormData();
  formData.append('image', file);
  if (color) formData.append('color', color);

  const response = await axiosClient.post(
    `/admin/products/${productId}/images`,
    formData
  );
  return response.data;
}

export async function updateAdminImageColor(imageId, color) {
  const response = await axiosClient.patch(`/admin/images/${imageId}/color`, { color: color || null });
  return response.data.data;
}

export async function reorderAdminProductImages(productId, imageIds) {
  const response = await axiosClient.patch(
    `/admin/products/${productId}/images`,
    { image_ids: imageIds }
  );
  return response.data;
}

export async function deleteAdminProductImage(imageId) {
  const response = await axiosClient.delete(`/admin/images/${imageId}`);
  return response.data;
}
