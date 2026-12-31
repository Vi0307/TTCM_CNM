// Các hàm gọi API quản lý tài liệu chatbot trong khu vực Admin.

import axiosClient from './axiosClient.js';

export async function getAdminDocuments() {
  const response = await axiosClient.get('/admin/chatbot/documents');
  return Array.isArray(response.data) ? response.data : response.data?.data ?? [];
}

export async function uploadAdminDocument(file) {
  const formData = new FormData();
  formData.append('file', file);
  const response = await axiosClient.post('/admin/chatbot/documents', formData);
  return response.data;
}

export async function getAdminDocument(id) {
  const response = await axiosClient.get(`/admin/chatbot/documents/${id}`);
  return response.data;
}

export async function deleteAdminDocument(id) {
  const response = await axiosClient.delete(`/admin/chatbot/documents/${id}`);
  return response.data;
}
