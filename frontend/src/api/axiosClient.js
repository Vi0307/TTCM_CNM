// Cấu hình Axios dùng chung cho toàn bộ Frontend khi gọi API Laravel.

import axios from 'axios';

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api'
).replace(/\/+$/, '');

// Lấy phần gốc (ví dụ http://localhost:8000) để nối đường dẫn ảnh /storage/... hoặc /images/...
export const API_ORIGIN = API_BASE_URL.replace(/\/api$/, '');

// Không đặt mặc định Content-Type để Axios tự chọn JSON hoặc multipart/form-data (kèm boundary) khi tải file.
// Không bật withCredentials vì CORS mặc định của Laravel trả Access-Control-Allow-Origin: * (dùng Bearer token qua header).
const axiosClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    Accept: 'application/json',
  },
});

axiosClient.interceptors.request.use((config) => {
  // TODO: Đồng bộ tên khóa token sau khi Hải hoàn thiện luồng đăng nhập Sanctum.
  const token =
    localStorage.getItem('auth_token') ||
    localStorage.getItem('token') ||
    localStorage.getItem('access_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Chuẩn hóa đường dẫn ảnh: giữ nguyên link http(s):// ngoài, ghép API_ORIGIN với đường dẫn /storage/... hoặc /images/...
export function resolveAssetUrl(path) {
  if (!path) return '';
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_ORIGIN}${normalized}`;
}

export default axiosClient;
