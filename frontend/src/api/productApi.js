import axiosClient from './axiosClient.js';

const productsCache = new Map();
const detailCache = new Map();

function buildCacheKey(params) {
  const entries = Object.entries(params || {}).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  return JSON.stringify(entries);
}

export function getCachedProducts(params = {}) {
  return productsCache.get(buildCacheKey(params)) || null;
}

export async function fetchProducts(params = {}, signal) {
  const key = buildCacheKey(params);
  const response = await axiosClient.get('/products', { params, signal });
  const data = response.data?.data ?? {
    items: [],
    pagination: { current_page: 1, last_page: 1, per_page: 9, total: 0 },
    filters: { categories: [], brands: [] },
  };
  productsCache.set(key, data);
  return data;
}

export function getCachedProductDetail(slug) {
  return detailCache.get(slug) || null;
}

export async function fetchProductDetail(slug, signal) {
  const response = await axiosClient.get(`/products/${encodeURIComponent(slug)}`, {
    signal,
  });
  const data = response.data?.data ?? null;
  if (data) {
    detailCache.set(slug, data);
  }
  return data;
}
