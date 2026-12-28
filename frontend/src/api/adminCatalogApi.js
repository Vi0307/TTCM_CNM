// Các hàm gọi API quản lý Danh mục và Thương hiệu của khu vực Admin (/api/admin/categories, /api/admin/brands).

import axiosClient from './axiosClient.js';

// ---------- Danh mục ----------

export async function getAdminCategories(params = {}) {
  const response = await axiosClient.get('/admin/categories', { params });
  return response.data?.data ?? [];
}

export async function createAdminCategory(payload) {
  const response = await axiosClient.post('/admin/categories', payload);
  return response.data;
}

export async function updateAdminCategory(id, payload) {
  const response = await axiosClient.put(`/admin/categories/${id}`, payload);
  return response.data;
}

export async function deleteAdminCategory(id) {
  const response = await axiosClient.delete(`/admin/categories/${id}`);
  return response.data;
}

// ---------- Thương hiệu ----------

export async function getAdminBrands(params = {}) {
  const response = await axiosClient.get('/admin/brands', { params });
  return response.data?.data ?? [];
}

export async function createAdminBrand({ name, slug, logoFile }) {
  const formData = new FormData();
  formData.append('name', name);
  if (slug) {
    formData.append('slug', slug);
  }
  if (logoFile) {
    formData.append('logo', logoFile);
  }

  const response = await axiosClient.post('/admin/brands', formData);
  return response.data;
}

export async function updateAdminBrand(id, { name, slug, logoFile, removeLogo }) {
  const formData = new FormData();
  // PHP không đọc được file tải lên khi gửi bằng HTTP PUT thật,
  // nên dùng POST kèm _method=PUT để Laravel xử lý đúng cả file logo lẫn route PUT.
  formData.append('_method', 'PUT');
  formData.append('name', name);
  if (slug !== undefined) {
    formData.append('slug', slug);
  }
  if (logoFile) {
    formData.append('logo', logoFile);
  }
  if (removeLogo) {
    formData.append('remove_logo', '1');
  }

  const response = await axiosClient.post(`/admin/brands/${id}`, formData);
  return response.data;
}

export async function deleteAdminBrand(id) {
  const response = await axiosClient.delete(`/admin/brands/${id}`);
  return response.data;
}
