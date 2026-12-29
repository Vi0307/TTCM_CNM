import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { resolveAssetUrl } from '../../api/axiosClient.js';
import {
  cancelOrderApi,
  fetchOrdersApi,
  returnOrderApi,
  reviewOrderItemApi,
} from '../../api/orderApi.js';
import { updatePasswordApi, updateProfileApi } from '../../api/profileApi.js';
import { BikeSvg } from '../../components/product/BikeIllustrations.jsx';
import useAuthStore from '../../stores/useAuthStore.js';
import './ProfilePage.css';

const TABS = [
  { id: 'orders', label: 'Đơn hàng' },
  { id: 'info', label: 'Thông tin cá nhân' },
  { id: 'password', label: 'Đổi mật khẩu' },
];

const ORDER_STATUS_FILTERS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'pending', label: 'Chờ xác nhận' },
  { id: 'confirmed', label: 'Đã xác nhận' },
  { id: 'shipping', label: 'Đang giao' },
  { id: 'completed', label: 'Hoàn thành' },
  { id: 'cancelled', label: 'Đã hủy' },
];

const ORDER_STATUS_META = {
  pending: { label: 'Chờ xác nhận', className: 'is-pending' },
  confirmed: { label: 'Đã xác nhận', className: 'is-confirmed' },
  shipping: { label: 'Đang giao', className: 'is-shipping' },
  completed: { label: 'Hoàn thành', className: 'is-completed' },
  cancelled: { label: 'Đã hủy', className: 'is-cancelled' },
};

const PAYMENT_STATUS_LABEL = {
  pending: 'Chờ thanh toán',
  paid: 'Đã thanh toán',
  failed: 'Thanh toán thất bại',
  cancelled: 'Đã hủy',
  refunded: 'Đã hoàn tiền',
};

function formatVnd(amount) {
  return `${new Intl.NumberFormat('vi-VN').format(Number(amount || 0))} ₫`;
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function ProfilePage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, token, loading, setUser, logout } = useAuthStore();

  const tabFromUrl = searchParams.get('tab');
  const activeTab =
    tabFromUrl === 'orders' || tabFromUrl === 'password' ? tabFromUrl : 'info';

  // Form thông tin cá nhân
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [infoSaving, setInfoSaving] = useState(false);
  const [infoAlert, setInfoAlert] = useState({ type: '', text: '' });

  // Form đổi mật khẩu
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdAlert, setPwdAlert] = useState({ type: '', text: '' });

  // Tab đơn hàng (Master-Detail: danh sách bên trái, chi tiết bên phải)
  const [orders, setOrders] = useState([]);
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [statusCounts, setStatusCounts] = useState(null);
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersAlert, setOrdersAlert] = useState({ type: '', text: '' });
  const [busyOrderId, setBusyOrderId] = useState(null);
  const [cancelModalOrder, setCancelModalOrder] = useState(null);

  // Form đánh giá sản phẩm (inline theo order_item_id)
  const [reviewingItem, setReviewingItem] = useState(null); // { orderId, itemId, productName }
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewSaving, setReviewSaving] = useState(false);

  // Form hoàn hàng (inline theo order_id)
  const [returningOrderId, setReturningOrderId] = useState(null);
  const [returnReason, setReturnReason] = useState('');
  const [returnSaving, setReturnSaving] = useState(false);

  const isPreview = searchParams.get('preview') === '1' && !token;
  const displayUser = isPreview
    ? {
        name: 'Nguyễn Văn An',
        email: 'an.nguyen@velotech.vn',
        phone: '0901 234 567',
        address: '10/3 Hải Sơn',
        email_verified_at: '2026-12-29T00:00:00Z',
      }
    : user;

  useEffect(() => {
    if (displayUser) {
      setName(displayUser.name || '');
      setPhone(displayUser.phone || '');
      setAddress(displayUser.address || '');
    }
  }, [displayUser?.name, displayUser?.phone, displayUser?.address]);

  const loadOrders = useCallback(
    async (status = orderStatusFilter, signal) => {
      if (!token && !isPreview) return;
      setOrdersLoading(true);
      try {
        const res = await fetchOrdersApi(status, signal);
        const fetchedOrders = res.orders || [];
        setOrders(fetchedOrders);
        setSelectedOrderId((prevId) => {
          if (prevId && fetchedOrders.some((o) => o.id === prevId)) {
            return prevId;
          }
          return fetchedOrders[0]?.id ?? null;
        });
        if (res.statusCounts) {
          setStatusCounts(res.statusCounts);
        }
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
          return;
        }
        setOrdersAlert({
          type: 'error',
          text: 'Không thể tải danh sách đơn hàng.',
        });
      } finally {
        setOrdersLoading(false);
      }
    },
    [orderStatusFilter, token, isPreview]
  );

  useEffect(() => {
    if (activeTab !== 'orders') return;
    const controller = new AbortController();
    loadOrders(orderStatusFilter, controller.signal);
    return () => controller.abort();
  }, [activeTab, orderStatusFilter, loadOrders]);

  async function confirmCancelOrder() {
    if (!cancelModalOrder) return;
    const orderId = cancelModalOrder.id;
    setOrdersAlert({ type: '', text: '' });
    setBusyOrderId(orderId);
    try {
      const res = await cancelOrderApi(orderId);
      setOrdersAlert({
        type: 'success',
        text: res.message || `Đã hủy đơn hàng #${orderId}.`,
      });
      setCancelModalOrder(null);
      await loadOrders(orderStatusFilter);
    } catch (err) {
      setOrdersAlert({
        type: 'error',
        text: err.response?.data?.message || 'Không thể hủy đơn hàng.',
      });
      setCancelModalOrder(null);
    } finally {
      setBusyOrderId(null);
    }
  }

  function openReviewForm(orderId, item) {
    setReviewingItem({
      orderId,
      itemId: item.id,
      productName: item.product_name,
    });
    setReviewRating(item.review?.rating || 5);
    setReviewComment(item.review?.comment || '');
    setOrdersAlert({ type: '', text: '' });
  }

  async function handleSubmitReview(event) {
    event.preventDefault();
    if (!reviewingItem) return;
    setReviewSaving(true);
    setOrdersAlert({ type: '', text: '' });
    try {
      const res = await reviewOrderItemApi(
        reviewingItem.orderId,
        reviewingItem.itemId,
        {
          rating: reviewRating,
          comment: reviewComment.trim(),
        }
      );
      setOrdersAlert({
        type: 'success',
        text: res.message || 'Cảm ơn bạn đã đánh giá sản phẩm.',
      });
      setReviewingItem(null);
      await loadOrders(orderStatusFilter);
    } catch (err) {
      setOrdersAlert({
        type: 'error',
        text: err.response?.data?.message || 'Không thể gửi đánh giá.',
      });
    } finally {
      setReviewSaving(false);
    }
  }

  async function handleSubmitReturn(event, orderId) {
    event.preventDefault();
    if (!returnReason.trim()) return;
    setReturnSaving(true);
    setOrdersAlert({ type: '', text: '' });
    try {
      const res = await returnOrderApi(orderId, returnReason.trim());
      setOrdersAlert({
        type: 'success',
        text: res.message || 'Đã gửi yêu cầu hoàn hàng.',
      });
      setReturningOrderId(null);
      setReturnReason('');
      await loadOrders(orderStatusFilter);
    } catch (err) {
      setOrdersAlert({
        type: 'error',
        text:
          err.response?.data?.message || 'Không thể gửi yêu cầu hoàn hàng.',
      });
    } finally {
      setReturnSaving(false);
    }
  }

  if (!token && !isPreview) {
    return <Navigate to="/login" replace />;
  }

  function handleSelectTab(tabId) {
    setInfoAlert({ type: '', text: '' });
    setPwdAlert({ type: '', text: '' });
    const nextParams = {};
    if (tabId !== 'info') nextParams.tab = tabId;
    if (isPreview) nextParams.preview = '1';
    setSearchParams(nextParams);
  }

  async function handleLogout() {
    await logout();
    navigate('/');
  }

  async function handleSaveInfo(event) {
    event.preventDefault();
    setInfoAlert({ type: '', text: '' });

    try {
      setInfoSaving(true);
      const res = await updateProfileApi({ name, phone, address });
      if (res.user) {
        setUser(res.user);
      }
      setInfoAlert({
        type: 'success',
        text: res.message || 'Đã cập nhật thông tin cá nhân.',
      });
    } catch (error) {
      const firstError =
        error.response?.data?.errors &&
        Object.values(error.response.data.errors)[0]?.[0];
      setInfoAlert({
        type: 'error',
        text:
          firstError ||
          error.response?.data?.message ||
          'Không thể cập nhật thông tin.',
      });
    } finally {
      setInfoSaving(false);
    }
  }

  async function handleChangePassword(event) {
    event.preventDefault();
    setPwdAlert({ type: '', text: '' });

    if (newPassword.length < 8) {
      setPwdAlert({
        type: 'error',
        text: 'Mật khẩu mới phải có ít nhất 8 ký tự.',
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPwdAlert({
        type: 'error',
        text: 'Mật khẩu nhập lại không khớp.',
      });
      return;
    }

    try {
      setPwdSaving(true);
      const res = await updatePasswordApi({
        current_password: currentPassword,
        password: newPassword,
        password_confirmation: confirmPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwdAlert({
        type: 'success',
        text: res.message || 'Đổi mật khẩu thành công.',
      });
    } catch (error) {
      const firstError =
        error.response?.data?.errors &&
        Object.values(error.response.data.errors)[0]?.[0];
      setPwdAlert({
        type: 'error',
        text:
          firstError ||
          error.response?.data?.message ||
          'Không thể đổi mật khẩu.',
      });
    } finally {
      setPwdSaving(false);
    }
  }

  return (
    <section className="profile-page">
      <div className="shop-container">
        <div className="profile-header">
          <h1 className="profile-title">
            {displayUser?.name || (loading ? 'Đang tải...' : 'Tài khoản')}
          </h1>
          <button
            type="button"
            className="profile-logout-btn"
            onClick={handleLogout}
          >
            Đăng xuất
          </button>
        </div>

        <div className="profile-tabs" role="tablist" aria-label="Quản lý tài khoản">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`profile-tab-btn ${
                activeTab === tab.id ? 'is-active' : ''
              }`}
              onClick={() => handleSelectTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === 'orders' && (
          <div className="profile-orders-wrap">
            <div
              className="profile-order-filters"
              role="group"
              aria-label="Lọc trạng thái đơn hàng"
            >
              {ORDER_STATUS_FILTERS.map((filter) => {
                const count =
                  statusCounts && typeof statusCounts[filter.id] === 'number'
                    ? statusCounts[filter.id]
                    : null;
                const isActive = orderStatusFilter === filter.id;

                return (
                  <button
                    key={filter.id}
                    type="button"
                    className={`profile-filter-chip ${isActive ? 'is-active' : ''}`}
                    onClick={() => setOrderStatusFilter(filter.id)}
                  >
                    <span>{filter.label}</span>
                    {count !== null && (
                      <span className="profile-filter-count">{count}</span>
                    )}
                  </button>
                );
              })}
            </div>

            {ordersAlert.text && (
              <div
                className={`profile-alert ${
                  ordersAlert.type === 'error'
                    ? 'profile-alert--error'
                    : 'profile-alert--success'
                }`}
                style={{ marginBlockEnd: '1rem' }}
              >
                {ordersAlert.text}
              </div>
            )}

            {ordersLoading ? (
              <div className="profile-orders-empty">
                <p>Đang tải danh sách đơn hàng...</p>
              </div>
            ) : orders.length === 0 ? (
              <div className="profile-orders-empty">
                <p>
                  {orderStatusFilter === 'all'
                    ? 'Bạn chưa có đơn hàng nào.'
                    : `Không có đơn hàng nào ở trạng thái "${
                        ORDER_STATUS_META[orderStatusFilter]?.label ||
                        orderStatusFilter
                      }".`}
                </p>
                <Link to="/products" className="profile-orders-shop-link">
                  Khám phá sản phẩm
                </Link>
              </div>
            ) : (
              <div className="profile-orders-split">
                {/* Cột trái: Danh sách từng đơn hàng */}
                <div
                  className="profile-orders-master"
                  role="listbox"
                  aria-label="Danh sách đơn hàng"
                >
                  {orders.map((order) => {
                    const statusMeta = ORDER_STATUS_META[order.status] || {
                      label: order.status,
                      className: '',
                    };
                    const isSelected = selectedOrderId === order.id;
                    const itemCount = (order.items || []).reduce(
                      (sum, i) => sum + i.quantity,
                      0
                    );
                    const firstItemName = order.items?.[0]?.product_name || '';

                    return (
                      <button
                        key={order.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        className={`profile-order-list-card ${
                          isSelected ? 'is-selected' : ''
                        }`}
                        onClick={() => {
                          setSelectedOrderId(order.id);
                          setReviewingItem(null);
                          setReturningOrderId(null);
                        }}
                      >
                        <div className="profile-order-list-top">
                          <span className="profile-order-id">
                            Đơn #{order.id}
                          </span>
                          <span
                            className={`profile-order-badge ${statusMeta.className}`}
                          >
                            {statusMeta.label}
                          </span>
                        </div>
                        <p className="profile-order-list-summary">
                          {firstItemName}
                          {itemCount > 1 ? ` (+${itemCount - 1} sản phẩm)` : ''}
                        </p>
                        <div className="profile-order-list-bottom">
                          <span className="profile-order-date">
                            {formatDate(order.created_at)}
                          </span>
                          <strong className="profile-order-list-price">
                            {formatVnd(order.total)}
                          </strong>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Cột phải: Chi tiết đơn hàng đang chọn */}
                {(() => {
                  const selectedOrder =
                    orders.find((o) => o.id === selectedOrderId) || orders[0];
                  if (!selectedOrder) return null;

                  const statusMeta = ORDER_STATUS_META[selectedOrder.status] || {
                    label: selectedOrder.status,
                    className: '',
                  };
                  const paymentLabel =
                    selectedOrder.payment_method === 'stripe'
                      ? 'Thẻ ngân hàng (Stripe)'
                      : 'Tiền mặt (COD)';
                  const paymentStatusText = selectedOrder.payment?.status
                    ? PAYMENT_STATUS_LABEL[selectedOrder.payment.status] ||
                      selectedOrder.payment.status
                    : 'Chờ thanh toán';

                  return (
                    <article className="profile-order-card profile-order-detail">
                      <div className="profile-order-head">
                        <div className="profile-order-id-wrap">
                          <span className="profile-order-id">
                            Chi tiết đơn hàng #{selectedOrder.id}
                          </span>
                          <span className="profile-order-date">
                            {formatDate(selectedOrder.created_at)}
                          </span>
                        </div>
                        <span
                          className={`profile-order-badge ${statusMeta.className}`}
                        >
                          {statusMeta.label}
                        </span>
                      </div>

                      <div className="profile-order-receiver">
                        <p>
                          <strong>Người nhận:</strong>{' '}
                          {selectedOrder.receiver_name} — {selectedOrder.phone}
                        </p>
                        <p>
                          <strong>Địa chỉ:</strong> {selectedOrder.address}
                        </p>
                        <p>
                          <strong>Thanh toán:</strong> {paymentLabel} •{' '}
                          <span>{paymentStatusText}</span>
                        </p>
                        {selectedOrder.note && (
                          <p>
                            <strong>Ghi chú:</strong> {selectedOrder.note}
                          </p>
                        )}
                      </div>

                      <ul className="profile-order-items">
                        {(selectedOrder.items || []).map((item) => {
                          const variantParts = [];
                          if (item.size) variantParts.push(`Size ${item.size}`);
                          if (item.color) variantParts.push(item.color);
                          const isReviewingThis =
                            reviewingItem?.orderId === selectedOrder.id &&
                            reviewingItem?.itemId === item.id;

                          return (
                            <li key={item.id} className="profile-order-item">
                              <div className="profile-order-item-main">
                                <div className="profile-order-thumb">
                                  {item.image_url ? (
                                    <img
                                      src={resolveAssetUrl(item.image_url)}
                                      alt={item.product_name}
                                      className="profile-order-img"
                                    />
                                  ) : (
                                    <BikeSvg
                                      variant="road"
                                      frameColor="#1440e0"
                                      className="profile-order-svg"
                                    />
                                  )}
                                </div>

                                <div className="profile-order-item-info">
                                  <p className="profile-order-item-name">
                                    {item.product_name}
                                  </p>
                                  <p className="profile-order-item-meta">
                                    {variantParts.join(', ')}
                                    {variantParts.length > 0 ? ' • ' : ''}
                                    Số lượng: {item.quantity}
                                  </p>
                                  {item.review && (
                                    <p className="profile-order-reviewed">
                                      {'★'.repeat(item.review.rating)}
                                      {'☆'.repeat(5 - item.review.rating)}{' '}
                                      {item.review.comment
                                        ? `— "${item.review.comment}"`
                                        : '(Đã đánh giá)'}
                                    </p>
                                  )}
                                </div>

                                <div className="profile-order-item-right">
                                  <span className="profile-order-item-price">
                                    {formatVnd(item.price * item.quantity)}
                                  </span>
                                  {selectedOrder.status === 'completed' && (
                                    <button
                                      type="button"
                                      className="profile-order-action-btn profile-order-action-btn--outline"
                                      onClick={() =>
                                        openReviewForm(selectedOrder.id, item)
                                      }
                                    >
                                      {item.review
                                        ? 'Sửa đánh giá'
                                        : 'Đánh giá'}
                                    </button>
                                  )}
                                </div>
                              </div>

                              {isReviewingThis && (
                                <form
                                  className="profile-order-inline-form"
                                  onSubmit={handleSubmitReview}
                                >
                                  <div className="profile-review-stars">
                                    <span>Chọn số sao:</span>
                                    {[1, 2, 3, 4, 5].map((star) => (
                                      <button
                                        key={star}
                                        type="button"
                                        className={`profile-star-btn ${
                                          star <= reviewRating ? 'is-active' : ''
                                        }`}
                                        onClick={() => setReviewRating(star)}
                                        aria-label={`${star} sao`}
                                      >
                                        ★
                                      </button>
                                    ))}
                                  </div>
                                  <textarea
                                    rows={2}
                                    className="profile-order-textarea"
                                    placeholder="Chia sẻ cảm nhận về sản phẩm..."
                                    value={reviewComment}
                                    onChange={(e) =>
                                      setReviewComment(e.target.value)
                                    }
                                  />
                                  <div className="profile-inline-actions">
                                    <button
                                      type="submit"
                                      className="profile-order-action-btn"
                                      disabled={reviewSaving}
                                    >
                                      {reviewSaving
                                        ? 'Đang gửi...'
                                        : 'Gửi đánh giá'}
                                    </button>
                                    <button
                                      type="button"
                                      className="profile-order-action-btn profile-order-action-btn--ghost"
                                      onClick={() => setReviewingItem(null)}
                                    >
                                      Đóng
                                    </button>
                                  </div>
                                </form>
                              )}
                            </li>
                          );
                        })}
                      </ul>

                      <div className="profile-order-foot">
                        <div className="profile-order-actions">
                          {selectedOrder.status === 'pending' && (
                            <button
                              type="button"
                              className="profile-order-action-btn profile-order-action-btn--danger"
                              disabled={busyOrderId === selectedOrder.id}
                              onClick={() => setCancelModalOrder(selectedOrder)}
                            >
                              Hủy đơn hàng
                            </button>
                          )}

                          {selectedOrder.status === 'completed' &&
                            (selectedOrder.return_requested ? (
                              <span className="profile-order-return-tag">
                                Đã gửi yêu cầu hoàn hàng
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="profile-order-action-btn profile-order-action-btn--outline"
                                onClick={() => {
                                  setReturningOrderId(
                                    returningOrderId === selectedOrder.id
                                      ? null
                                      : selectedOrder.id
                                  );
                                  setReturnReason('');
                                }}
                              >
                                Hoàn hàng
                              </button>
                            ))}
                        </div>

                        <div className="profile-order-total">
                          <span>Tổng cộng:</span>
                          <strong>{formatVnd(selectedOrder.total)}</strong>
                        </div>
                      </div>

                      {selectedOrder.status === 'completed' &&
                        returningOrderId === selectedOrder.id && (
                          <form
                            className="profile-order-inline-form"
                            onSubmit={(e) =>
                              handleSubmitReturn(e, selectedOrder.id)
                            }
                          >
                            <textarea
                              rows={2}
                              required
                              className="profile-order-textarea"
                              placeholder="Nhập lý do hoàn hàng (ví dụ: sai kích thước, lỗi kỹ thuật...)"
                              value={returnReason}
                              onChange={(e) => setReturnReason(e.target.value)}
                            />
                            <div className="profile-inline-actions">
                              <button
                                type="submit"
                                className="profile-order-action-btn"
                                disabled={returnSaving}
                              >
                                {returnSaving
                                  ? 'Đang gửi...'
                                  : 'Xác nhận hoàn hàng'}
                              </button>
                              <button
                                type="button"
                                className="profile-order-action-btn profile-order-action-btn--ghost"
                                onClick={() => setReturningOrderId(null)}
                              >
                                Đóng
                              </button>
                            </div>
                          </form>
                        )}
                    </article>
                  );
                })()}
              </div>
            )}
          </div>
        )}

        {activeTab === 'info' && (
          <form className="profile-form" onSubmit={handleSaveInfo}>
            <div className="profile-email-block">
              <span className="profile-field-label">Email</span>
              <p className="profile-email-value">
                {displayUser?.email || '—'}
                {displayUser?.email
                  ? displayUser.email_verified_at
                    ? ', đã xác thực'
                    : ', chưa xác thực'
                  : ''}
              </p>
            </div>

            <div className="profile-field">
              <label htmlFor="profile-name" className="profile-field-label">
                Họ và tên
              </label>
              <input
                id="profile-name"
                type="text"
                className="profile-input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
              />
            </div>

            <div className="profile-field">
              <label htmlFor="profile-phone" className="profile-field-label">
                Số điện thoại
              </label>
              <input
                id="profile-phone"
                type="tel"
                className="profile-input"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
            </div>

            <div className="profile-field">
              <label htmlFor="profile-address" className="profile-field-label">
                Địa chỉ
              </label>
              <input
                id="profile-address"
                type="text"
                className="profile-input"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
              />
            </div>

            {infoAlert.text && (
              <div
                className={`profile-alert ${
                  infoAlert.type === 'error'
                    ? 'profile-alert--error'
                    : 'profile-alert--success'
                }`}
              >
                {infoAlert.text}
              </div>
            )}

            <button
              type="submit"
              className="profile-submit-btn"
              disabled={infoSaving}
            >
              {infoSaving ? 'Đang lưu...' : 'Lưu thông tin'}
            </button>
          </form>
        )}

        {activeTab === 'password' && (
          <form className="profile-form" onSubmit={handleChangePassword}>
            <div className="profile-field">
              <label
                htmlFor="profile-current-password"
                className="profile-field-label"
              >
                Mật khẩu hiện tại
              </label>
              <input
                id="profile-current-password"
                type="password"
                className="profile-input"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                required
              />
            </div>

            <div className="profile-field">
              <label
                htmlFor="profile-new-password"
                className="profile-field-label"
              >
                Mật khẩu mới
              </label>
              <input
                id="profile-new-password"
                type="password"
                className="profile-input"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                minLength={8}
                required
              />
              <p className="profile-hint">Ít nhất 8 ký tự</p>
            </div>

            <div className="profile-field">
              <label
                htmlFor="profile-confirm-password"
                className="profile-field-label"
              >
                Nhập lại mật khẩu mới
              </label>
              <input
                id="profile-confirm-password"
                type="password"
                className="profile-input"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                minLength={8}
                required
              />
            </div>

            {pwdAlert.text && (
              <div
                className={`profile-alert ${
                  pwdAlert.type === 'error'
                    ? 'profile-alert--error'
                    : 'profile-alert--success'
                }`}
              >
                {pwdAlert.text}
              </div>
            )}

            <button
              type="submit"
              className="profile-submit-btn profile-submit-btn--full"
              disabled={pwdSaving}
            >
              {pwdSaving ? 'Đang cập nhật...' : 'Đổi mật khẩu'}
            </button>
          </form>
        )}
      </div>

      {cancelModalOrder && (
        <div
          className="profile-modal-backdrop"
          role="presentation"
          onClick={() => {
            if (!busyOrderId) setCancelModalOrder(null);
          }}
        >
          <div
            className="profile-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-order-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="cancel-order-modal-title" className="profile-modal-title">
              Xác nhận hủy đơn hàng #{cancelModalOrder.id}
            </h2>
            <p className="profile-modal-desc">
              Bạn có chắc chắn muốn hủy đơn hàng{' '}
              <strong>#{cancelModalOrder.id}</strong> (tổng tiền{' '}
              <strong>{formatVnd(cancelModalOrder.total)}</strong>)? Thao tác
              này không thể hoàn tác.
            </p>
            <div className="profile-modal-actions">
              <button
                type="button"
                className="profile-order-action-btn profile-order-action-btn--ghost"
                disabled={Boolean(busyOrderId)}
                onClick={() => setCancelModalOrder(null)}
              >
                Quay lại
              </button>
              <button
                type="button"
                className="profile-order-action-btn profile-order-action-btn--danger-solid"
                disabled={busyOrderId === cancelModalOrder.id}
                onClick={confirmCancelOrder}
              >
                {busyOrderId === cancelModalOrder.id
                  ? 'Đang hủy...'
                  : 'Xác nhận hủy'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default ProfilePage;
