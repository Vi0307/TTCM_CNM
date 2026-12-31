import { create } from 'zustand';
import {
  addCartItemApi,
  clearCartApi,
  fetchCartApi,
  removeCartItemApi,
  seedDemoCartApi,
  updateCartItemApi,
} from '../api/cartApi.js';

export function getItemUnitPrice(item) {
  const { price, sale_price: salePrice } = item.product;
  return salePrice != null && Number(salePrice) > 0 && Number(salePrice) < Number(price)
    ? Number(salePrice)
    : Number(price);
}

export function formatVariantLabel(variant) {
  if (!variant) return '';
  const parts = [];
  if (variant.size) parts.push(`Size ${variant.size}`);
  if (variant.color) parts.push(variant.color);
  return parts.join(', ');
}

export const useCartStore = create((set, get) => ({
  items: [],
  isLoading: false,
  hasLoaded: false,
  error: '',

  fetchCart: async (signal) => {
    set({ isLoading: true, error: '' });
    try {
      const data = await fetchCartApi(signal);
      set({
        items: data.items || [],
        isLoading: false,
        hasLoaded: true,
      });
    } catch (err) {
      if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
        return;
      }
      set({
        isLoading: false,
        hasLoaded: true,
        error: 'Không thể tải giỏ hàng từ máy chủ.',
      });
    }
  },

  incrementQuantity: async (itemId) => {
    const current = get().items.find((item) => item.id === itemId);
    if (!current) return;
    const maxStock = current.variant?.stock ?? 99;
    if (current.quantity >= maxStock) return;

    const nextQty = current.quantity + 1;
    set((state) => ({
      items: state.items.map((item) =>
        item.id === itemId ? { ...item, quantity: nextQty } : item
      ),
    }));

    try {
      const data = await updateCartItemApi(itemId, nextQty);
      if (data?.items) set({ items: data.items });
    } catch {
      await get().fetchCart();
    }
  },

  decrementQuantity: async (itemId) => {
    const current = get().items.find((item) => item.id === itemId);
    if (!current || current.quantity <= 1) return;

    // Kho có thể đã giảm nhiều hơn một chiếc từ lần khách thêm hàng.
    const nextQty = Math.min(current.quantity - 1, current.variant?.stock ?? 99, 99);
    if (nextQty < 1) return;
    set((state) => ({
      items: state.items.map((item) =>
        item.id === itemId ? { ...item, quantity: nextQty } : item
      ),
    }));

    try {
      const data = await updateCartItemApi(itemId, nextQty);
      if (data?.items) set({ items: data.items });
    } catch {
      await get().fetchCart();
    }
  },

  removeItem: async (itemId) => {
    set((state) => ({
      items: state.items.filter((item) => item.id !== itemId),
    }));

    try {
      const data = await removeCartItemApi(itemId);
      if (data?.items) set({ items: data.items });
    } catch {
      await get().fetchCart();
    }
  },

  addItem: async (payload) => {
    const requestBody = {};
    if (payload.product_variant_id) {
      requestBody.product_variant_id = payload.product_variant_id;
    } else if (payload.product?.id || payload.product_id) {
      requestBody.product_id = payload.product?.id || payload.product_id;
    }
    requestBody.quantity = payload.quantity || 1;

    try {
      const data = await addCartItemApi(requestBody);
      if (data?.items) {
        set({ items: data.items, hasLoaded: true, error: '' });
      }
      return '';
    } catch (err) {
      const message = err?.response?.data?.message || 'Không thể thêm sản phẩm vào giỏ hàng.';
      set({ error: message });
      return message;
    }
  },

  clearCart: async () => {
    set({ items: [] });
    try {
      const data = await clearCartApi();
      if (data?.items) set({ items: data.items });
    } catch {
      // Giữ trạng thái đã xóa trên UI
    }
  },

  resetDemoCart: async () => {
    set({ isLoading: true, error: '' });
    try {
      const data = await seedDemoCartApi();
      set({
        items: data?.items || [],
        isLoading: false,
        hasLoaded: true,
      });
    } catch {
      set({
        isLoading: false,
        error: 'Không thể khôi phục giỏ hàng mẫu.',
      });
    }
  },
}));
