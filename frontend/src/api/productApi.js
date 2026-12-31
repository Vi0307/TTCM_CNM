import axiosClient from './axiosClient.js';

// Hỏi lại API khi khách quay lại trang vì Admin có thể vừa ẩn hoặc hiện danh mục.
export async function fetchProducts(params = {}, signal) {
  const response = await axiosClient.get('/products', { params, signal });
  return response.data?.data ?? {
    items: [],
    pagination: { current_page: 1, last_page: 1, per_page: 9, total: 0 },
    filters: { categories: [], brands: [] },
  };
}

export async function fetchProductDetail(slug, signal) {
  const response = await axiosClient.get(`/products/${encodeURIComponent(slug)}`, {
    signal,
  });
  return response.data?.data ?? null;
}
