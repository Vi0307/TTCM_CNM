import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { resolveAssetUrl } from '../../api/axiosClient.js';
import {
  AccessorySvg,
  BikeSvg,
} from '../../components/product/BikeIllustrations.jsx';
import {
  formatVariantLabel,
  getItemUnitPrice,
  useCartStore,
} from '../../stores/cartStore.js';
import './CartPage.css';

function formatVnd(amount) {
  return `${new Intl.NumberFormat('vi-VN').format(amount)} ₫`;
}

function CartItemThumbnail({ product }) {
  if (product.image_url) {
    return (
      <img
        src={resolveAssetUrl(product.image_url)}
        alt={product.name}
        className="cart-item-img"
      />
    );
  }

  if (product.category_type === 'accessory') {
    return (
      <AccessorySvg
        type={product.illustration || 'helmet'}
        className="cart-item-svg cart-item-svg--accessory"
      />
    );
  }

  return (
    <BikeSvg
      variant={product.illustration || 'road'}
      frameColor={product.frame_color || '#1440e0'}
      className="cart-item-svg"
    />
  );
}

function CartPage() {
  const items = useCartStore((state) => state.items);
  const isLoading = useCartStore((state) => state.isLoading);
  const hasLoaded = useCartStore((state) => state.hasLoaded);
  const error = useCartStore((state) => state.error);
  const fetchCart = useCartStore((state) => state.fetchCart);
  const incrementQuantity = useCartStore((state) => state.incrementQuantity);
  const decrementQuantity = useCartStore((state) => state.decrementQuantity);
  const removeItem = useCartStore((state) => state.removeItem);
  const resetDemoCart = useCartStore((state) => state.resetDemoCart);

  const navigate = useNavigate();

  useEffect(() => {
    // UserLayout tải giỏ lần đầu. Khi quay lại trang, kiểm tra lại hàng đã lưu trong bộ nhớ.
    if (useCartStore.getState().hasLoaded) fetchCart();
  }, [fetchCart]);

  const checkoutBlocked = isLoading || !items.length || items.some((item) => item.unavailable_reason);
  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const totalAmount = items.reduce(
    (sum, item) => sum + getItemUnitPrice(item) * item.quantity,
    0
  );

  function handleCheckout() {
    if (checkoutBlocked) return;
    navigate('/checkout');
  }

  return (
    <section className="cart-page">
      <div className="shop-container">
        <div className="cart-layout">
          <div className="cart-main-col">
            <h1 className="cart-title">Giỏ hàng</h1>

            {error && (
              <p className="cart-empty-text" role="alert">
                {error}
              </p>
            )}

            {isLoading && !hasLoaded ? (
              <div className="cart-empty">
                <p className="cart-empty-text">Đang tải giỏ hàng...</p>
              </div>
            ) : items.length === 0 ? (
              <div className="cart-empty">
                <p className="cart-empty-text">
                  Giỏ hàng của bạn hiện đang trống.
                </p>
                <div className="cart-empty-actions">
                  <Link to="/products" className="cart-empty-shop-btn">
                    Khám phá xe đạp
                  </Link>
                  <button
                    type="button"
                    className="cart-empty-reset-btn"
                    onClick={resetDemoCart}
                  >
                    Khôi phục giỏ hàng mẫu
                  </button>
                </div>
              </div>
            ) : (
              <ul className="cart-item-list">
                {items.map((item) => {
                  const unitPrice = getItemUnitPrice(item);
                  const lineTotal = unitPrice * item.quantity;
                  const variantLabel = formatVariantLabel(item.variant);
                  const maxStock = Math.min(item.variant?.stock ?? 99, 99);

                  return (
                    <li key={item.id} className="cart-item-row">
                      <div className="cart-item-media">
                        <CartItemThumbnail product={item.product} />
                      </div>

                      <div className="cart-item-info">
                        <h2 className="cart-item-name">{item.product.name}</h2>
                        {item.unavailable_reason && <p role="alert">{item.unavailable_reason}</p>}
                        {variantLabel && (
                          <p className="cart-item-variant">{variantLabel}</p>
                        )}
                        <p className="cart-item-unit-price">
                          {formatVnd(unitPrice)}
                        </p>
                      </div>

                      <div
                        className="cart-qty-control"
                        aria-label={`Số lượng ${item.product.name}`}
                      >
                        <button
                          type="button"
                          className="cart-qty-btn"
                          aria-label="Giảm số lượng"
                          disabled={!item.can_change_quantity || item.quantity <= 1}
                          onClick={() => decrementQuantity(item.id)}
                        >
                          −
                        </button>
                        <span className="cart-qty-value">{item.quantity}</span>
                        <button
                          type="button"
                          className="cart-qty-btn"
                          aria-label="Tăng số lượng"
                          disabled={!item.can_change_quantity || item.quantity >= maxStock}
                          onClick={() => incrementQuantity(item.id)}
                        >
                          +
                        </button>
                      </div>

                      <div className="cart-item-right">
                        <span className="cart-item-subtotal">
                          {formatVnd(lineTotal)}
                        </span>
                        <button
                          type="button"
                          className="cart-item-remove"
                          onClick={() => removeItem(item.id)}
                        >
                          Xóa
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <aside className="cart-summary-col" aria-label="Tóm tắt đơn hàng">
            <div className="cart-summary-card">
              <h2 className="cart-summary-title">Tổng cộng</h2>

              <div className="cart-summary-row">
                <span className="cart-summary-count">
                  {totalCount} sản phẩm
                </span>
                <span className="cart-summary-total">
                  {formatVnd(totalAmount)}
                </span>
              </div>

              <button
                type="button"
                className="cart-checkout-btn"
                disabled={checkoutBlocked}
                onClick={handleCheckout}
              >
                Đặt hàng
              </button>

              <Link to="/products" className="cart-continue-link">
                Mua thêm
              </Link>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}

export default CartPage;
