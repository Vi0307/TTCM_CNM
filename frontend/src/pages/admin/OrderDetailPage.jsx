// Trang Chi tiết đơn hàng của Admin (/admin/orders/:id):
// cột chính hiển thị tiến trình 4 bước, danh sách sản phẩm và lịch sử thanh toán (mới nhất trước);
// cột phụ hiển thị thao tác, thông tin tài khoản khách hàng, người nhận, địa chỉ và ghi chú.

import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  cancelAdminOrder,
  getAdminOrder,
  updateAdminOrderStatus,
} from '../../api/adminOrderApi.js';
import AdminToast from '../../components/admin/AdminToast.jsx';
import {
  OrderActionControls,
  OrderCustomerSection,
  OrderItemsSection,
  OrderPaymentHistorySection,
  OrderProgressBar,
  OrderRecipientSection,
  OrderStatusBadge,
} from '../../components/admin/OrderDetailParts.jsx';
import {
  formatOrderDateTime,
  parseOrderApiError,
} from '../../components/admin/orderHelpers.js';
import './OrderDetailPage.css';

function isAbortError(error) {
  return error?.code === 'ERR_CANCELED' || error?.name === 'CanceledError';
}

function OrderDetailPage() {
  const { id } = useParams();
  const location = useLocation();

  // Giữ nguyên query lọc (status, search, page) nếu đi từ trang Danh sách sang.
  const fromReports = location.state?.fromReports === true;
  const backPath = fromReports ? '/admin/reports' : '/admin/orders';
  const backLabel = fromReports ? 'Quay lại báo cáo' : 'Quay lại danh sách đơn hàng';
  const backUrl =
    typeof location.state?.fromSearch === 'string' &&
    location.state.fromSearch.startsWith('?')
      ? `${backPath}${location.state.fromSearch}`
      : backPath;

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [pageError, setPageError] = useState('');
  const [isMutating, setIsMutating] = useState(false);
  const [toast, setToast] = useState({ message: '', type: 'success' });

  const requestIdRef = useRef(0);
  const abortRef = useRef(null);

  const fetchOrder = useCallback(
    async ({ silent = false } = {}) => {
      if (!id || !/^\d+$/.test(String(id))) {
        setOrder(null);
        setNotFound(true);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const requestId = ++requestIdRef.current;

      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setPageError('');
      setNotFound(false);

      try {
        const detail = await getAdminOrder(id, { signal: controller.signal });
        if (requestId !== requestIdRef.current) return;

        if (!detail) {
          setOrder(null);
          setNotFound(true);
        } else {
          setOrder(detail);
        }
      } catch (error) {
        if (isAbortError(error) || requestId !== requestIdRef.current) {
          return;
        }
        if (error?.response?.status === 404) {
          setOrder(null);
          setNotFound(true);
        } else {
          setPageError(
            parseOrderApiError(error, 'Không thể tải thông tin đơn hàng.')
          );
        }
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [id]
  );

  useEffect(() => {
    fetchOrder();
    return () => {
      abortRef.current?.abort();
    };
  }, [fetchOrder]);

  const isActionDisabled = loading || refreshing || Boolean(pageError);
  const actionDisabledNotice = refreshing
    ? 'Đang tải lại thông tin đơn hàng...'
    : pageError
      ? 'Không thể đồng bộ trạng thái mới nhất. Vui lòng bấm "Tải lại" trước khi thao tác.'
      : '';

  const handleAdvanceOrder = async (targetOrder) => {
    if (!targetOrder?.next_status || isMutating || isActionDisabled) return;

    setIsMutating(true);
    try {
      const result = await updateAdminOrderStatus(
        targetOrder.id,
        targetOrder.next_status
      );
      if (result?.data) {
        setOrder(result.data);
        setPageError('');
      } else {
        await fetchOrder({ silent: true });
      }
      setToast({
        type: 'success',
        message: result?.message || 'Đã cập nhật trạng thái đơn hàng.',
      });
      setIsMutating(false);
    } catch (error) {
      const shouldResync = error?.response?.status === 422;
      // Bật trạng thái đang tải lại TRƯỚC khi tắt isMutating để giữ nút khóa trong lúc đồng bộ
      // và không hiển thị nhầm chữ "Đang cập nhật..." khi chỉ đang tải lại dữ liệu.
      if (shouldResync) {
        setRefreshing(true);
      }
      setIsMutating(false);
      setToast({
        type: 'error',
        message: parseOrderApiError(
          error,
          'Không thể cập nhật trạng thái đơn hàng.'
        ),
      });
      if (shouldResync) {
        await fetchOrder({ silent: true });
      }
    }
  };

  const handleCancelOrder = async (targetOrder) => {
    if (!targetOrder?.id || isMutating || isActionDisabled) return;

    setIsMutating(true);
    try {
      const result = await cancelAdminOrder(targetOrder.id);
      if (result?.data) {
        setOrder(result.data);
        setPageError('');
      } else {
        await fetchOrder({ silent: true });
      }
      setToast({
        type: 'success',
        message: result?.message || 'Đã hủy đơn hàng thành công.',
      });
      setIsMutating(false);
    } catch (error) {
      const shouldResync = error?.response?.status === 422;
      if (shouldResync) {
        setRefreshing(true);
      }
      setIsMutating(false);
      setToast({
        type: 'error',
        message: parseOrderApiError(error, 'Không thể hủy đơn hàng.'),
      });
      if (shouldResync) {
        await fetchOrder({ silent: true });
      }
    }
  };

  return (
    <section>
      <div className="order-detail-breadcrumb">
        <Link to={backUrl} className="order-detail-back-link">
          <span aria-hidden="true">←</span>
          <span>{backLabel}</span>
        </Link>
      </div>

      {loading ? (
        <div className="order-detail-state-card">
          <p className="order-detail-state-card__desc">
            Đang tải chi tiết đơn hàng...
          </p>
        </div>
      ) : notFound ? (
        <div className="order-detail-state-card">
          <h1 className="order-detail-state-card__title">
            Không tìm thấy đơn hàng
          </h1>
          <p className="order-detail-state-card__desc">
            Đơn hàng #{id} không tồn tại hoặc đường dẫn không hợp lệ.
          </p>
          <div className="order-detail-state-card__actions">
            <Link to={backUrl} className="admin-btn admin-btn--primary">
              {backLabel}
            </Link>
          </div>
        </div>
      ) : pageError && !order ? (
        <div className="order-detail-state-card">
          <h1 className="order-detail-state-card__title">
            Không thể tải đơn hàng
          </h1>
          <p className="order-detail-state-card__error">{pageError}</p>
          <div className="order-detail-state-card__actions">
            <button
              type="button"
              className="admin-btn admin-btn--primary"
              onClick={() => fetchOrder()}
            >
              Thử lại
            </button>
            <Link to={backUrl} className="admin-btn admin-btn--secondary">
              {backLabel}
            </Link>
          </div>
        </div>
      ) : order ? (
        <>
          <header className="order-detail-header">
            <div className="order-detail-header__left">
              <div className="order-detail-header__title-row">
                <h1 className="order-detail-header__title">
                  Đơn hàng #{order.id}
                </h1>
                <OrderStatusBadge status={order.status} />
              </div>
              <p className="order-detail-header__meta order-tabular">
                Đặt lúc {formatOrderDateTime(order.created_at)}
              </p>
            </div>

            <button
              type="button"
              className="admin-btn admin-btn--secondary order-detail-reload-btn"
              disabled={refreshing || isMutating}
              onClick={() => fetchOrder({ silent: true })}
            >
              <svg
                className={refreshing ? 'order-detail-spin' : ''}
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <path d="M21 3v6h-6" />
              </svg>
              <span>{refreshing ? 'Đang tải...' : 'Tải lại'}</span>
            </button>
          </header>

          {pageError && (
            <div className="order-detail-inline-error" role="alert">
              <span>{pageError}</span>
              <button
                type="button"
                className="order-detail-inline-error__btn"
                onClick={() => fetchOrder({ silent: true })}
              >
                Thử lại
              </button>
            </div>
          )}

          <div className="order-detail-grid">
            {/* Cột chính: tiến trình, danh sách sản phẩm và lịch sử thanh toán */}
            <div className="order-detail-main">
              <OrderProgressBar status={order.status} />

              <OrderItemsSection
                items={order.items}
                total={order.total}
              />

              <OrderPaymentHistorySection order={order} />
            </div>

            {/* Cột phụ: thao tác, khách hàng (tài khoản), người nhận, địa chỉ và ghi chú */}
            <aside className="order-detail-aside">
              <OrderActionControls
                order={order}
                busy={isMutating}
                disabled={isActionDisabled}
                disabledNotice={actionDisabledNotice}
                layout="card"
                onAdvance={handleAdvanceOrder}
                onCancel={handleCancelOrder}
              />

              <OrderCustomerSection order={order} />

              <OrderRecipientSection
                order={order}
                showPaymentSummary={false}
              />
            </aside>
          </div>
        </>
      ) : null}

      <AdminToast
        message={toast.message}
        type={toast.type}
        onClose={() => setToast({ message: '', type: 'success' })}
      />
    </section>
  );
}

export default OrderDetailPage;
