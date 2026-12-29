import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/**
 * Dữ liệu giỏ hàng mẫu đồng bộ theo schema PostgreSQL:
 * - cart_items (id, cart_id, product_variant_id, quantity)
 * - product_variants (id, product_id, size, color, stock, is_active)
 * - products (id, name, slug, price, sale_price, category_id, brand_id)
 * - categories (type: 'bicycle' | 'accessory')
 * - product_images (url, sort_order)
 */
export const INITIAL_CART_ITEMS = [
  {
    id: 1,
    product_variant_id: 101,
    quantity: 1,
    product: {
      id: 3,
      name: 'Gió R2',
      slug: 'gio-r2',
      price: 12900000,
      sale_price: null,
      category_type: 'bicycle',
      illustration: 'road',
      frame_color: '#1440e0',
      image_url: null,
    },
    variant: {
      id: 101,
      size: 'M',
      color: 'xanh dương',
      stock: 5,
    },
  },
  {
    id: 2,
    product_variant_id: 205,
    quantity: 1,
    product: {
      id: 12,
      name: 'Mũ bảo hiểm Lướt',
      slug: 'mu-bao-hiem-luot',
      price: 450000,
      sale_price: null,
      category_type: 'accessory',
      illustration: 'helmet',
      frame_color: '#1440e0',
      image_url: null,
    },
    variant: {
      id: 205,
      size: 'M',
      color: 'xanh dương',
      stock: 12,
    },
  },
];

export function getItemUnitPrice(item) {
  const { price, sale_price: salePrice } = item.product;
  return salePrice != null && Number(salePrice) > 0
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

export const useCartStore = create(
  persist(
    (set) => ({
      items: INITIAL_CART_ITEMS,

      incrementQuantity: (itemId) =>
        set((state) => ({
          items: state.items.map((item) => {
            if (item.id !== itemId) return item;
            const maxStock = item.variant?.stock ?? 99;
            if (item.quantity >= maxStock) return item;
            return { ...item, quantity: item.quantity + 1 };
          }),
        })),

      decrementQuantity: (itemId) =>
        set((state) => ({
          items: state.items.map((item) => {
            if (item.id !== itemId) return item;
            if (item.quantity <= 1) return item;
            return { ...item, quantity: item.quantity - 1 };
          }),
        })),

      removeItem: (itemId) =>
        set((state) => ({
          items: state.items.filter((item) => item.id !== itemId),
        })),

      addItem: (newItem) =>
        set((state) => {
          const existing = state.items.find(
            (item) => item.product_variant_id === newItem.product_variant_id
          );
          if (existing) {
            const maxStock = existing.variant?.stock ?? 99;
            return {
              items: state.items.map((item) =>
                item.product_variant_id === newItem.product_variant_id
                  ? {
                      ...item,
                      quantity: Math.min(
                        maxStock,
                        item.quantity + (newItem.quantity || 1)
                      ),
                    }
                  : item
              ),
            };
          }
          return {
            items: [
              ...state.items,
              {
                ...newItem,
                id: newItem.id || Date.now(),
                quantity: newItem.quantity || 1,
              },
            ],
          };
        }),

      clearCart: () => set({ items: [] }),

      resetDemoCart: () => set({ items: INITIAL_CART_ITEMS }),
    }),
    {
      name: 'velotech-cart-storage',
    }
  )
);
