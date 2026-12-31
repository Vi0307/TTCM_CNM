import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { resolveAssetUrl } from '../../api/axiosClient.js';
import {
  createOrderApi,
  verifyStripeSessionApi,
} from '../../api/orderApi.js';
import {
  AccessorySvg,
  BikeSvg,
} from '../../components/product/BikeIllustrations.jsx';
import {
  formatVariantLabel,
  getItemUnitPrice,
  useCartStore,
} from '../../stores/cartStore.js';
import './CheckoutPage.css';

function formatVnd(amount) {
  return `${new Intl.NumberFormat('vi-VN').format(amount)} ₫`;
}

const ORDER_STATUS_LABEL = {
  pending: 'Chờ xác nhận',
  confirmed: 'Đã xác nhận',
  shipping: 'Đang giao',
  completed: 'Hoàn thành',
  cancelled: 'Đã hủy',
};

const PAYMENT_STATUS_LABEL = {
  pending: 'Chờ thanh toán',
  paid: 'Đã thanh toán',
  failed: 'Thanh toán thất bại',
  cancelled: 'Đã hủy',
  refunded: 'Đã hoàn tiền',
};

function formatDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function CheckoutPage() {
  const items = useCartStore((state) => state.items);
  const isLoading = useCartStore((state) => state.isLoading);
  const hasLoaded = useCartStore((state) => state.hasLoaded);
  const fetchCart = useCartStore((state) => state.fetchCart);
  const resetDemoCart = useCartStore((state) => state.resetDemoCart);

  const [form, setForm] = useState({
    receiver_name: '',
    phone: '',
    address: '',
    note: '',
    payment_method: 'stripe', // 'stripe' | 'cod'
  });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedOrder, setSubmittedOrder] = useState(null);
  const [stripeResult, setStripeResult] = useState(null);
  const [isVerifyingStripe, setIsVerifyingStripe] = useState(false);

  const [searchParams] = useSearchParams();
  const stripeStatus = searchParams.get('stripe_status');
  const stripeSessionId = searchParams.get('session_id');
  const returnedOrderId = searchParams.get('order_id');

  // Khi Stripe chuyển hướng người dùng quay lại trang /checkout kèm query params:
  // - stripe_status=success&session_id=... -> Gọi Backend xác nhận giao dịch đã paid
  // - stripe_status=cancel -> Báo người dùng đã hủy thanh toán trên Stripe
  useEffect(() => {
    if (stripeStatus !== 'success' || !stripeSessionId) return;

    const controller = new AbortController();
    async function verifyPayment() {
      setIsVerifyingStripe(true);
      setSubmitError('');
      try {
        const result = await verifyStripeSessionApi(
          stripeSessionId,
          controller.signal
        );
        setStripeResult(result);
        await fetchCart();
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return;
        }
        setSubmitError(
          err?.response?.data?.message ||
            'Không thể xác minh trạng thái thanh toán Stripe.'
        );
      } finally {
        setIsVerifyingStripe(false);
      }
    }

    verifyPayment();
    return () => controller.abort();
  }, [stripeStatus, stripeSessionId, fetchCart]);

  useEffect(() => {
    // Khi truy cập trực tiếp, UserLayout đã tải giỏ lần đầu.
    if (useCartStore.getState().hasLoaded) fetchCart();
  }, [fetchCart]);

  const blockedItem = items.find((item) => item.unavailable_reason);
  const totalAmount = items.reduce(
    (sum, item) => sum + getItemUnitPrice(item) * item.quantity,
    0
  );

  function handleChange(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: '' }));
    }
  }

  function validate() {
    const nextErrors = {};
    if (!form.receiver_name.trim()) {
      nextErrors.receiver_name = 'Vui lòng nhập họ và tên người nhận.';
    }
    if (!form.phone.trim()) {
      nextErrors.phone = 'Vui lòng nhập số điện thoại.';
    } else if (!/^[0-9+\s.-]{9,15}$/.test(form.phone.trim())) {
      nextErrors.phone = 'Số điện thoại chưa đúng định dạng.';
    }
    if (!form.address.trim()) {
      nextErrors.address = 'Vui lòng nhập địa chỉ nhận hàng.';
    }
    return nextErrors;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (items.length === 0 || isSubmitting || isLoading || blockedItem) return;

    const nextErrors = validate();
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setIsSubmitting(true);
    setSubmitError('');

    try {
      const createdOrder = await createOrderApi({
        receiver_name: form.receiver_name.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
        note: form.note.trim() || null,
        payment_method: form.payment_method,
      });

      // Nếu chọn thanh toán bằng thẻ (Stripe) và Backend trả về link Checkout của Stripe
      // -> Chuyển hướng trình duyệt sang trang thanh toán an toàn do Stripe host
      if (form.payment_method === 'stripe' && createdOrder?.checkout_url) {
        window.location.href = createdOrder.checkout_url;
        return;
      }

      await fetchCart();
      setSubmittedOrder(createdOrder);
    } catch (err) {
      const serverErrors = err?.response?.data?.errors;
      if (serverErrors) {
        const mapped = {};
        for (const [key, msgs] of Object.entries(serverErrors)) {
          if (Array.isArray(msgs) && msgs.length > 0) mapped[key] = msgs[0];
        }
        setErrors((prev) => ({ ...prev, ...mapped }));
      }
      setSubmitError(
        err?.response?.data?.message ||
          'Không thể tạo đơn hàng. Vui lòng thử lại.'
      );
      if (err?.response?.status === 422 && !serverErrors) await fetchCart();
    } finally {
      setIsSubmitting(false);
    }
  }

  // Trường hợp 1: Đang xác minh hoặc vừa thanh toán Stripe thành công khi quay về từ Stripe Checkout
  if (isVerifyingStripe) {
    return (
      <section className="checkout-page">
        <div className="shop-container">
          <div className="checkout-success-card checkout-success-card--center">
            <div className="checkout-status-icon checkout-status-icon--loading" aria-hidden="true">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
              </svg>
            </div>
            <h1 className="checkout-success-title">
              Đang xác nhận thanh toán Stripe...
            </h1>
            <p className="checkout-success-desc">
              Vui lòng đợi trong giây lát, hệ thống đang đồng bộ trạng thái đơn hàng.
            </p>
          </div>
        </div>
      </section>
    );
  }

  if (stripeResult) {
    const orderStatusText =
      ORDER_STATUS_LABEL[stripeResult.order_status] || stripeResult.order_status;
    const paymentStatusText =
      PAYMENT_STATUS_LABEL[stripeResult.payment_status] ||
      stripeResult.payment_status;
    const paidAtText = formatDateTime(stripeResult.paid_at);

    return (
      <section className="checkout-page">
        <div className="shop-container">
          <div className="checkout-success-card">
            <div className="checkout-success-head">
              <div className="checkout-status-icon" aria-hidden="true">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </div>
              <h1 className="checkout-success-title">
                Thanh toán thành công
              </h1>
              <p className="checkout-success-desc">
                Giao dịch qua thẻ ngân hàng (Stripe) cho đơn hàng{' '}
                <strong>#{stripeResult.order_id}</strong> đã được xác nhận.
              </p>
            </div>

            <div className="checkout-success-meta">
              <div className="checkout-success-row">
                <span>Mã đơn hàng</span>
                <strong>#{stripeResult.order_id}</strong>
              </div>
              <div className="checkout-success-row">
                <span>Trạng thái đơn hàng</span>
                <span className="checkout-pill checkout-pill--blue">
                  {orderStatusText}
                </span>
              </div>
              <div className="checkout-success-row">
                <span>Trạng thái thanh toán</span>
                <span className="checkout-pill checkout-pill--green">
                  {paymentStatusText}
                </span>
              </div>
              {paidAtText && (
                <div className="checkout-success-row">
                  <span>Thời gian thanh toán</span>
                  <span>{paidAtText}</span>
                </div>
              )}
              <div className="checkout-success-row checkout-success-row--total">
                <span>Số tiền đã thanh toán</span>
                <strong>{formatVnd(stripeResult.amount)}</strong>
              </div>
            </div>

            <div className="checkout-success-actions">
              <Link to="/orders" className="checkout-secondary-btn">
                Xem đơn hàng của tôi
              </Link>
              <Link
                to="/products"
                className="checkout-submit-btn checkout-success-btn"
              >
                Tiếp tục mua sắm
              </Link>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // Trường hợp 2: Đặt hàng COD thành công
  if (submittedOrder) {
    return (
      <section className="checkout-page">
        <div className="shop-container">
          <div className="checkout-success-card">
            <h1 className="checkout-success-title">
              Đặt hàng thành công #{submittedOrder.id}
            </h1>
            <p className="checkout-success-desc">
              {submittedOrder.payment_method === 'stripe'
                ? 'Đơn hàng đã được ghi nhận (chế độ mô phỏng Stripe trước khi nối API).'
                : 'Đơn hàng đã được ghi nhận với hình thức thanh toán tiền mặt khi nhận hàng (COD).'}
            </p>
            <div className="checkout-success-meta">
              <p>
                <strong>Người nhận:</strong> {submittedOrder.receiver_name} —{' '}
                {submittedOrder.phone}
              </p>
              <p>
                <strong>Địa chỉ:</strong> {submittedOrder.address}
              </p>
              <p>
                <strong>Tổng cộng:</strong> {formatVnd(submittedOrder.total)}
              </p>
            </div>
            <div className="checkout-success-actions">
              <Link to="/products" className="checkout-submit-btn checkout-success-btn">
                Tiếp tục mua sắm
              </Link>
              <Link to="/orders" className="checkout-back-link">
                Xem đơn hàng của tôi
              </Link>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="checkout-page">
      <div className="shop-container">
        <h1 className="checkout-title">Đặt hàng</h1>

        {stripeStatus === 'cancel' && (
          <p className="checkout-submit-error" role="status">
            Bạn đã hủy thanh toán trên Stripe
            {returnedOrderId ? ` cho đơn hàng #${returnedOrderId}` : ''}. Bạn có
            thể đặt lại hoặc chọn hình thức thanh toán khác.
          </p>
        )}

        {isLoading && !hasLoaded ? (
          <div className="checkout-empty">
            <p>Đang tải thông tin đơn hàng...</p>
          </div>
        ) : items.length === 0 ? (
          <div className="checkout-empty">
            <p>Giỏ hàng của bạn đang trống, chưa thể đặt hàng.</p>
            <div className="checkout-empty-actions">
              <Link to="/products" className="checkout-empty-btn">
                Chọn sản phẩm
              </Link>
              <button
                type="button"
                className="checkout-empty-reset"
                onClick={resetDemoCart}
              >
                Khôi phục giỏ hàng mẫu
              </button>
            </div>
          </div>
        ) : (
          <form className="checkout-layout" onSubmit={handleSubmit} noValidate>
            <div className="checkout-form-col">
              <section className="checkout-section">
                <h2 className="checkout-section-title">Người nhận</h2>

                <div className="checkout-row-2">
                  <div className="checkout-field">
                    <label htmlFor="receiver_name" className="checkout-label">
                      Họ và tên
                    </label>
                    <input
                      id="receiver_name"
                      type="text"
                      className={`checkout-input ${errors.receiver_name ? 'is-error' : ''}`}
                      value={form.receiver_name}
                      onChange={(e) =>
                        handleChange('receiver_name', e.target.value)
                      }
                      autoComplete="name"
                    />
                    {errors.receiver_name && (
                      <p className="checkout-error-msg">
                        {errors.receiver_name}
                      </p>
                    )}
                  </div>

                  <div className="checkout-field">
                    <label htmlFor="phone" className="checkout-label">
                      Số điện thoại
                    </label>
                    <input
                      id="phone"
                      type="tel"
                      className={`checkout-input ${errors.phone ? 'is-error' : ''}`}
                      value={form.phone}
                      onChange={(e) => handleChange('phone', e.target.value)}
                      autoComplete="tel"
                    />
                    {errors.phone && (
                      <p className="checkout-error-msg">{errors.phone}</p>
                    )}
                  </div>
                </div>

                <div className="checkout-field">
                  <label htmlFor="address" className="checkout-label">
                    Địa chỉ nhận hàng
                  </label>
                  <input
                    id="address"
                    type="text"
                    className={`checkout-input ${errors.address ? 'is-error' : ''}`}
                    placeholder="Số nhà, đường, phường/xã, tỉnh/thành phố"
                    value={form.address}
                    onChange={(e) => handleChange('address', e.target.value)}
                    autoComplete="street-address"
                  />
                  {errors.address && (
                    <p className="checkout-error-msg">{errors.address}</p>
                  )}
                </div>

                <div className="checkout-field">
                  <label htmlFor="note" className="checkout-label">
                    Ghi chú (không bắt buộc)
                  </label>
                  <textarea
                    id="note"
                    rows={3}
                    className="checkout-textarea"
                    placeholder="Ví dụ: gọi trước khi giao"
                    value={form.note}
                    onChange={(e) => handleChange('note', e.target.value)}
                  />
                </div>
              </section>

              <section className="checkout-section">
                <h2 className="checkout-section-title">Thanh toán</h2>

                <div className="checkout-payment-list">
                  <label
                    className={`checkout-payment-option ${
                      form.payment_method === 'stripe' ? 'is-selected' : ''
                    }`}
                  >
                    <input
                      type="radio"
                      name="payment_method"
                      value="stripe"
                      checked={form.payment_method === 'stripe'}
                      onChange={() => handleChange('payment_method', 'stripe')}
                      className="checkout-radio"
                    />
                    <div>
                      <p className="checkout-payment-name">Thẻ ngân hàng</p>
                      <p className="checkout-payment-desc">
                        Chuyển sang trang thanh toán Stripe
                      </p>
                    </div>
                  </label>

                  <label
                    className={`checkout-payment-option ${
                      form.payment_method === 'cod' ? 'is-selected' : ''
                    }`}
                  >
                    <input
                      type="radio"
                      name="payment_method"
                      value="cod"
                      checked={form.payment_method === 'cod'}
                      onChange={() => handleChange('payment_method', 'cod')}
                      className="checkout-radio"
                    />
                    <div>
                      <p className="checkout-payment-name">
                        Tiền mặt khi nhận hàng
                      </p>
                      <p className="checkout-payment-desc">
                        Trả cho người giao hàng
                      </p>
                    </div>
                  </label>
                </div>
              </section>
            </div>

            <aside className="checkout-summary-col" aria-label="Tóm tắt đơn hàng">
              <div className="checkout-summary-card">
                <h2 className="checkout-summary-title">Đơn hàng</h2>

                <ul className="checkout-summary-items">
                  {items.map((item) => {
                    const lineTotal = getItemUnitPrice(item) * item.quantity;
                    const variantLabel = formatVariantLabel(item.variant);
                    const unitWord =
                      item.product.category_type === 'bicycle'
                        ? 'chiếc'
                        : 'cái';
                    const metaText = [
                      variantLabel,
                      `${item.quantity} ${unitWord}`,
                    ]
                      .filter(Boolean)
                      .join(', ');

                    return (
                      <li key={item.id} className="checkout-summary-item">
                        <div className="checkout-summary-thumb">
                          {item.product.image_url ? (
                            <img
                              src={resolveAssetUrl(item.product.image_url)}
                              alt={item.product.name}
                              className="checkout-summary-img"
                            />
                          ) : item.product.category_type === 'accessory' ? (
                            <AccessorySvg
                              type={item.product.illustration || 'helmet'}
                              className="checkout-summary-svg"
                            />
                          ) : (
                            <BikeSvg
                              variant={item.product.illustration || 'road'}
                              frameColor={item.product.frame_color || '#1440e0'}
                              className="checkout-summary-svg"
                            />
                          )}
                        </div>
                        <div className="checkout-summary-item-info">
                          <p className="checkout-summary-item-name">
                            {item.product.name}
                          </p>
                          <p className="checkout-summary-item-meta">
                            {metaText}
                          </p>
                        </div>
                        <span className="checkout-summary-item-price">
                          {formatVnd(lineTotal)}
                        </span>
                      </li>
                    );
                  })}
                </ul>

                <div className="checkout-summary-divider" />

                <div className="checkout-summary-total-row">
                  <span className="checkout-summary-total-label">
                    Tổng cộng
                  </span>
                  <span className="checkout-summary-total-value">
                    {formatVnd(totalAmount)}
                  </span>
                </div>

                {blockedItem ? (
                  <p className="checkout-submit-error" role="alert">
                    {blockedItem.unavailable_reason} <Link to="/cart">Kiểm tra giỏ hàng</Link>
                  </p>
                ) : submitError && (
                  <p className="checkout-submit-error" role="alert">
                    {submitError}
                  </p>
                )}

                <button
                  type="submit"
                  className="checkout-submit-btn"
                  disabled={isSubmitting || isLoading || Boolean(blockedItem)}
                >
                  {isSubmitting
                    ? 'Đang xử lý...'
                    : form.payment_method === 'stripe'
                      ? 'Thanh toán bằng thẻ'
                      : 'Đặt hàng'}
                </button>
              </div>
            </aside>
          </form>
        )}
      </div>
    </section>
  );
}

export default CheckoutPage;
