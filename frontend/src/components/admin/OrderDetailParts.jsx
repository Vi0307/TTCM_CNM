// Các thành phần hiển thị và thao tác đơn hàng dùng chung cho cả Panel nổi (OrdersPage) và Trang chi tiết (OrderDetailPage).

import { useEffect, useState } from 'react';
import { resolveAssetUrl } from '../../api/axiosClient.js';
import ConfirmDeleteModal from './ConfirmDeleteModal.jsx';
import {
  formatOrderDateTime,
  formatOrderVnd,
  getPaymentMethodLabel,
  NEXT_STATUS_ACTION_LABELS,
  ORDER_PROGRESS_STEPS,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
} from './orderHelpers.js';
import './OrderDetailParts.css';

export function OrderStatusBadge({ status }) {
  const meta = ORDER_STATUS_META[status] || {
    label: status || 'Không rõ',
    tone: 'cancelled',
  };

  return (
    <span className={`order-badge order-badge--${meta.tone}`}>
      <span className="order-badge__dot" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}

export function OrderPaymentStatusBadge({ status }) {
  const meta = PAYMENT_STATUS_META[status] || {
    label: status || 'Chờ thanh toán',
    tone: 'pending',
  };

  return (
    <span className={`order-payment-badge order-payment-badge--${meta.tone}`}>
      {meta.label}
    </span>
  );
}

export function OrderReturnBadge() {
  return (
    <span className="order-return-badge">Yêu cầu hoàn hàng</span>
  );
}

// Thanh tiến trình 4 bước (không hiển thị giờ từng bước). Nếu đơn đã hủy thì ẩn thanh và hiện badge Đã hủy.
export function OrderProgressBar({ status }) {
  if (status === 'cancelled') {
    return (
      <div className="order-cancelled-banner">
        <OrderStatusBadge status="cancelled" />
        <span className="order-cancelled-banner__text">
          Đơn hàng này đã bị hủy và không tiếp tục xử lý.
        </span>
      </div>
    );
  }

  const currentIndex = ORDER_PROGRESS_STEPS.findIndex(
    (step) => step.key === status
  );

  return (
    <ol className="order-progress" aria-label="Tiến trình đơn hàng">
      {ORDER_PROGRESS_STEPS.map((step, index) => {
        const isDone = currentIndex > index || status === 'completed';
        const isCurrent = currentIndex === index && status !== 'completed';
        const stateClass = isDone
          ? 'order-progress__step--done'
          : isCurrent
            ? 'order-progress__step--current'
            : 'order-progress__step--upcoming';

        return (
          <li key={step.key} aria-current={isCurrent ? 'step' : undefined} className={`order-progress__step ${stateClass}`}>
            <div className="order-progress__track">
              <span className="order-progress__node" aria-hidden="true">
                {isDone ? (
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                ) : (
                  index + 1
                )}
              </span>
              {index < ORDER_PROGRESS_STEPS.length - 1 && (
                <span
                  className={`order-progress__line ${
                    currentIndex > index ? 'order-progress__line--done' : ''
                  }`}
                  aria-hidden="true"
                />
              )}
            </div>
            <span className="order-progress__label">{step.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function OrderItemThumbnail({ url, name }) {
  const [failed, setFailed] = useState(false);

  if (!url || failed) {
    return (
      <div className="order-item__thumb order-item__thumb--empty" aria-hidden="true">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <path d="m21 15-5-5L5 21" />
        </svg>
      </div>
    );
  }

  return (
    <div className="order-item__thumb">
      <img
        src={resolveAssetUrl(url)}
        alt={name}
        loading="lazy"
        onError={() => setFailed(true)}
      />
    </div>
  );
}

// Danh sách sản phẩm trong đơn kèm ảnh đại diện sản phẩm, phân loại size/màu (ẩn nếu rỗng) và tổng tiền.
export function OrderItemsSection({ items = [], total = 0, compact = false }) {
  return (
    <section className="order-section">
      <div className="order-section__header">
        <h3 className="order-section__title">
          Sản phẩm ({items.reduce((sum, item) => sum + Number(item.quantity), 0)})
        </h3>
      </div>

      {items.length === 0 ? (
        <p className="order-section__empty">Đơn hàng chưa có sản phẩm nào.</p>
      ) : (
        <ul className={`order-items-list ${compact ? 'order-items-list--compact' : ''}`}>
          {items.map((item) => {
            const variantParts = [];
            if (item.size && String(item.size).trim() !== '') {
              variantParts.push(`Size ${item.size}`);
            }
            if (item.color && String(item.color).trim() !== '') {
              variantParts.push(`Màu ${item.color}`);
            }

            const lineTotal =
              item.subtotal !== undefined && item.subtotal !== null
                ? item.subtotal
                : Number(item.price || 0) * Number(item.quantity || 0);

            return (
              <li key={item.id} className="order-item">
                <OrderItemThumbnail
                  url={item.image_url}
                  name={item.product_name}
                />
                <div className="order-item__info">
                  <div className="order-item__name">{item.product_name}</div>
                  {variantParts.length > 0 && (
                    <div className="order-item__variant">
                      {variantParts.join(' · ')}
                    </div>
                  )}
                  <div className="order-item__unit">
                    {formatOrderVnd(item.price)} × {item.quantity}
                  </div>
                </div>
                <div className="order-item__subtotal">
                  {formatOrderVnd(lineTotal)}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="order-total-row">
        <span className="order-total-row__label">Tổng tiền đơn hàng</span>
        <span className="order-total-row__value">{formatOrderVnd(total)}</span>
      </div>
    </section>
  );
}

// Khối thông tin người nhận, địa chỉ, phương thức thanh toán và ghi chú (kèm nhãn yêu cầu hoàn hàng nếu có).
export function OrderRecipientSection({ order, showPaymentSummary = true }) {
  return (
    <section className="order-section">
      <div className="order-section__header">
        <h3 className="order-section__title">Thông tin nhận hàng</h3>
        {order.return_requested && <OrderReturnBadge />}
      </div>

      <dl className="order-info-list">
        <div className="order-info-list__row">
          <dt>Người nhận</dt>
          <dd>{order.receiver_name || '—'}</dd>
        </div>
        <div className="order-info-list__row">
          <dt>Số điện thoại</dt>
          <dd className="order-tabular">{order.phone || '—'}</dd>
        </div>
        <div className="order-info-list__row">
          <dt>Địa chỉ</dt>
          <dd>{order.address || '—'}</dd>
        </div>
        {showPaymentSummary && (
          <div className="order-info-list__row">
            <dt>Thanh toán</dt>
            <dd className="order-info-list__payment">
              <span className="order-method-tag">
                {getPaymentMethodLabel(order.payment_method)}
              </span>
              <OrderPaymentStatusBadge status={order.payment_status} />
            </dd>
          </div>
        )}
        <div className="order-info-list__row">
          <dt>Ghi chú</dt>
          <dd className={order.note ? 'order-note-text' : 'order-muted'}>
            {order.note || 'Không có ghi chú'}
          </dd>
        </div>
      </dl>
    </section>
  );
}

// Khối thông tin tài khoản khách đặt hàng (hiển thị trong trang chi tiết).
export function OrderCustomerSection({ order }) {
  return (
    <section className="order-section">
      <div className="order-section__header">
        <h3 className="order-section__title">Khách hàng (tài khoản)</h3>
      </div>

      <dl className="order-info-list">
        <div className="order-info-list__row">
          <dt>Họ tên</dt>
          <dd>{order.customer_name || '—'}</dd>
        </div>
        <div className="order-info-list__row">
          <dt>Email</dt>
          <dd className="order-break-word">{order.customer_email || '—'}</dd>
        </div>
      </dl>
    </section>
  );
}

// Khối lịch sử thanh toán (sắp mới nhất trước theo dữ liệu backend trả về).
export function OrderPaymentHistorySection({ order }) {
  const payments = order.payments || [];

  return (
    <section className="order-section">
      <div className="order-section__header">
        <h3 className="order-section__title">
          Lịch sử thanh toán ({payments.length})
        </h3>
        <span className="order-method-tag">
          {getPaymentMethodLabel(order.payment_method)}
        </span>
      </div>

      {payments.length === 0 ? (
        <p className="order-section__empty">
          Chưa có giao dịch thanh toán nào được ghi nhận.
        </p>
      ) : (
        <div className="order-payments-list">
          {payments.map((payment) => (
            <div key={payment.id} className="order-payment-item">
              <div className="order-payment-item__top">
                <div className="order-payment-item__left">
                  <OrderPaymentStatusBadge status={payment.status} />
                  <span className="order-payment-item__id">
                    Giao dịch #{payment.id}
                  </span>
                </div>
                <strong className="order-payment-item__amount">
                  {formatOrderVnd(payment.amount)}
                </strong>
              </div>

              <div className="order-payment-item__meta">
                <span>Tạo lúc: {formatOrderDateTime(payment.created_at)}</span>
                {payment.paid_at && (
                  <span>
                    Thanh toán lúc: {formatOrderDateTime(payment.paid_at)}
                  </span>
                )}
              </div>

              {(payment.stripe_session_id || payment.payment_intent_id) && (
                <div className="order-payment-item__refs">
                  {payment.stripe_session_id && (
                    <span title={payment.stripe_session_id}>
                      Mã phiên Stripe: <code>{payment.stripe_session_id}</code>
                    </span>
                  )}
                  {payment.payment_intent_id && (
                    <span title={payment.payment_intent_id}>
                      Mã yêu cầu thanh toán Stripe: <code>{payment.payment_intent_id}</code>
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// Khu vực thao tác đơn hàng dùng chung (chân Panel nổi + cột phụ Trang chi tiết).
// Không dùng dropdown trạng thái; chỉ hiện đúng 1 nút bước kế tiếp và nút Hủy đơn khi được phép.
export function OrderActionControls({
  order,
  busy = false,
  disabled = false,
  disabledNotice = '',
  layout = 'card',
  onAdvance,
  onCancel,
  onConfirmOpenChange,
}) {
  const [confirmType, setConfirmType] = useState(null); // 'complete' | 'cancel' | null

  // Đóng hộp thoại xác nhận nếu chuyển sang xem đơn khác.
  useEffect(() => {
    setConfirmType(null);
  }, [order?.id]);

  // Nếu đang đồng bộ lại dữ liệu hoặc dữ liệu bị lỗi đồng bộ thì đóng hộp thoại đang mở để tránh bấm nhầm.
  useEffect(() => {
    if (disabled && !busy) {
      setConfirmType(null);
    }
  }, [disabled, busy]);

  useEffect(() => {
    onConfirmOpenChange?.(Boolean(confirmType));
  }, [confirmType, onConfirmOpenChange]);

  if (!order) return null;

  const isTerminal =
    order.status === 'completed' || order.status === 'cancelled';

  // Đơn đã hoàn thành hoặc đã hủy không hiển thị nút thao tác thừa.
  if (isTerminal) {
    if (layout === 'drawer') {
      return null;
    }

    return (
      <section className="order-section">
        <div className="order-section__header">
          <h3 className="order-section__title">Thao tác đơn hàng</h3>
        </div>
        <p className="order-action-terminal">
          {order.status === 'completed'
            ? 'Đơn hàng đã hoàn thành, không còn thao tác nào.'
            : 'Đơn hàng đã hủy, không còn thao tác nào.'}
        </p>
      </section>
    );
  }

  const nextActionLabel = order.next_status
    ? NEXT_STATUS_ACTION_LABELS[order.next_status] || 'Chuyển trạng thái'
    : null;
  const isCompleteStep = order.next_status === 'completed';

  const isActionLocked = busy || disabled;

  const handleAdvanceClick = () => {
    if (isActionLocked || !order.can_advance || !order.next_status) return;
    if (isCompleteStep) {
      setConfirmType('complete');
      return;
    }
    onAdvance?.(order);
  };

  const handleConfirmAction = async () => {
    if (isActionLocked) return;
    const action = confirmType;
    setConfirmType(null);

    if (action === 'complete') {
      await onAdvance?.(order);
    } else if (action === 'cancel') {
      await onCancel?.(order);
    }
  };

  const showAdvanceReason =
    Boolean(order.next_status) &&
    !order.can_advance &&
    Boolean(order.advance_disabled_reason);

  const showCancelReason =
    !order.can_cancel && Boolean(order.cancel_disabled_reason);

  const content = (
    <div className={`order-actions order-actions--${layout}`}>
      {(disabledNotice || showAdvanceReason || showCancelReason) && (
        <div className="order-actions__reasons">
          {disabledNotice && (
            <p className="order-actions__reason order-actions__reason--sync">
              {disabledNotice}
            </p>
          )}
          {showAdvanceReason && (
            <p className="order-actions__reason order-actions__reason--warn">
              {order.advance_disabled_reason}
            </p>
          )}
          {showCancelReason && (
            <p className="order-actions__reason">
              {order.cancel_disabled_reason}
            </p>
          )}
        </div>
      )}

      <div className="order-actions__buttons">
        {order.can_cancel && (
          <button
            type="button"
            className="admin-btn order-btn-cancel-outline"
            disabled={isActionLocked}
            onClick={() => setConfirmType('cancel')}
          >
            {busy ? 'Đang xử lý...' : 'Hủy đơn'}
          </button>
        )}

        {nextActionLabel && (
          <button
            type="button"
            className={`admin-btn ${
              isCompleteStep ? 'admin-btn--success' : 'admin-btn--primary'
            }`}
            disabled={isActionLocked || !order.can_advance}
            onClick={handleAdvanceClick}
          >
            {busy ? 'Đang cập nhật...' : nextActionLabel}
          </button>
        )}
      </div>

      {/* Hộp thoại xác nhận Hoàn thành đơn: dùng màu xanh lá tích cực, nút quay lại ghi "Quay lại" */}
      <ConfirmDeleteModal
        open={confirmType === 'complete'}
        title={`Hoàn thành đơn hàng #${order.id}`}
        message={
          order.payment_method === 'cod'
            ? `Xác nhận đơn hàng #${order.id} đã giao thành công? Sau khi hoàn thành sẽ không thể quay lại trạng thái trước, và đơn COD sẽ tự động được đánh dấu đã thanh toán.`
            : `Xác nhận đơn hàng #${order.id} đã giao thành công? Sau khi hoàn thành sẽ không thể quay lại trạng thái trước.`
        }
        cancelLabel="Quay lại"
        confirmLabel="Hoàn thành đơn"
        confirmBusyLabel="Đang cập nhật..."
        confirmVariant="success"
        isDeleting={busy}
        onCancel={() => setConfirmType(null)}
        onConfirm={handleConfirmAction}
      />

      {/* Hộp thoại xác nhận Hủy đơn: nút đỏ, nút còn lại ghi "Quay lại" để tránh nhầm hai nút Hủy */}
      <ConfirmDeleteModal
        open={confirmType === 'cancel'}
        title={`Xác nhận hủy đơn hàng #${order.id}`}
        message={`Bạn có chắc muốn hủy đơn hàng #${order.id} không? Đơn hàng sẽ chuyển sang trạng thái Đã hủy và hệ thống sẽ tự động cộng lại tồn kho cho các sản phẩm trong đơn.`}
        cancelLabel="Quay lại"
        confirmLabel="Xác nhận hủy đơn"
        confirmBusyLabel="Đang hủy đơn..."
        confirmVariant="danger"
        isDeleting={busy}
        onCancel={() => setConfirmType(null)}
        onConfirm={handleConfirmAction}
      />
    </div>
  );

  if (layout === 'drawer') {
    return content;
  }

  return (
    <section className="order-section">
      <div className="order-section__header">
        <h3 className="order-section__title">Thao tác đơn hàng</h3>
      </div>
      {content}
    </section>
  );
}
