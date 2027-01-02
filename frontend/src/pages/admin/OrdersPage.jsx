// Trang Danh sách đơn hàng của Admin (/admin/orders):
// 6 tab lọc trạng thái kèm số đếm toàn hệ thống, tìm kiếm theo mã đơn/SĐT có debounce,
// bảng rộng toàn phần, phân trang đồng bộ URL và panel trượt xem nhanh / xử lý đơn.

import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  cancelAdminOrder,
  getAdminOrder,
  getAdminOrders,
  updateAdminOrderStatus,
} from '../../api/adminOrderApi.js';
import AdminDrawer from '../../components/admin/AdminDrawer.jsx';
import AdminPagination from '../../components/admin/AdminPagination.jsx';
import AdminTableCard from '../../components/admin/AdminTableCard.jsx';
import AdminToast from '../../components/admin/AdminToast.jsx';
import {
  OrderActionControls,
  OrderItemsSection,
  OrderPaymentStatusBadge,
  OrderProgressBar,
  OrderRecipientSection,
  OrderReturnBadge,
  OrderStatusBadge,
} from '../../components/admin/OrderDetailParts.jsx';
import {
  formatOrderDateTime,
  formatOrderVnd,
  getPaymentMethodLabel,
  ORDER_STATUS_TABS,
  parseOrderApiError,
  VALID_ORDER_STATUS_KEYS,
} from '../../components/admin/orderHelpers.js';
import './OrdersPage.css';

const PER_PAGE = 10;
const SEARCH_MAX_LENGTH = 100;
const SEARCH_DEBOUNCE_MS = 350;

const INITIAL_META = {
  current_page: 1,
  last_page: 1,
  per_page: PER_PAGE,
  total: 0,
  from: null,
  to: null,
  status_counts: {
    all: 0,
    pending: 0,
    confirmed: 0,
    shipping: 0,
    completed: 0,
    cancelled: 0,
  },
};

function parsePositivePage(rawValue) {
  const parsed = Number.parseInt(String(rawValue || '1'), 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
}

function buildQueryParams({ status, search, page, from = null, to = null }) {
  const next = new URLSearchParams();
  if (status && status !== 'all') next.set('status', status);
  if (search) next.set('search', search);
  if (from !== null) next.set('from', from);
  if (to !== null) next.set('to', to);
  if (page > 1) next.set('page', String(page));
  return next;
}

function isAbortError(error) {
  return error?.code === 'ERR_CANCELED' || error?.name === 'CanceledError';
}

function ReloadIcon({ spinning = false }) {
  return (
    <svg
      className={`orders-reload-icon ${spinning ? 'orders-reload-icon--spin' : ''}`}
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
  );
}

function OrdersPage() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  // Đọc trạng thái bộ lọc và phân trang trực tiếp từ URL để bấm Back không bị mất.
  const rawStatus = searchParams.get('status') || 'all';
  const activeStatus = VALID_ORDER_STATUS_KEYS.has(rawStatus)
    ? rawStatus
    : 'all';
  const urlSearch = (searchParams.get('search') || '')
    .trim()
    .slice(0, SEARCH_MAX_LENGTH);
  const currentPage = parsePositivePage(searchParams.get('page'));
  const from = searchParams.get('from');
  const to = searchParams.get('to');
  const hasDates = from !== null || to !== null;
  const [draftFrom, setDraftFrom] = useState(from ?? '');
  const [draftTo, setDraftTo] = useState(to ?? '');
  const [dateError, setDateError] = useState('');

  const searchRef = useRef(null);
  const [searchInput, setSearchInput] = useState(urlSearch);
  const [orders, setOrders] = useState([]);
  const [meta, setMeta] = useState(INITIAL_META);
  // Chỉ cho thao tác trên dữ liệu khớp bộ lọc hiện tại.
  const [loadedQueryKey, setLoadedQueryKey] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [listError, setListError] = useState('');
  const [toast, setToast] = useState({ message: '', type: 'success' });

  const currentQueryKey = JSON.stringify([activeStatus, urlSearch, currentPage, from, to]);

  // Trạng thái Panel xem nhanh (AdminDrawer)
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [orderDetail, setOrderDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [isMutating, setIsMutating] = useState(false);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);

  const hasLoadedOnceRef = useRef(false);
  const listRequestIdRef = useRef(0);
  const listAbortRef = useRef(null);
  const detailRequestIdRef = useRef(0);
  const detailAbortRef = useRef(null);

  useEffect(() => {
    setDraftFrom(from ?? '');
    setDraftTo(to ?? '');
    setDateError('');
  }, [from, to]);

  // Đồng bộ lại ô nhập tìm kiếm khi người dùng bấm nút Back/Forward của trình duyệt.
  useEffect(() => {
    setSearchInput(urlSearch);
  }, [urlSearch]);

  // Chờ người dùng ngừng gõ mới cập nhật URL và gọi API (đồng thời đưa về trang 1).
  useEffect(() => {
    const trimmed = searchInput.trim().slice(0, SEARCH_MAX_LENGTH);
    if (trimmed === urlSearch) return undefined;

    const timer = setTimeout(() => {
      setSearchParams(
        buildQueryParams({ status: activeStatus, search: trimmed, page: 1, from, to }),
        { replace: true }
      );
    }, SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [searchInput, urlSearch, activeStatus, from, to, setSearchParams]);

  // Dọn dẹp các request đang chạy nếu rời trang.
  useEffect(() => {
    return () => {
      listAbortRef.current?.abort();
      detailAbortRef.current?.abort();
    };
  }, []);

  const fetchOrders = useCallback(
    async ({ silent = false } = {}) => {
      listAbortRef.current?.abort();
      const controller = new AbortController();
      listAbortRef.current = controller;
      const requestId = ++listRequestIdRef.current;
      const requestQueryKey = currentQueryKey;

      if (!silent && !hasLoadedOnceRef.current) {
        setLoading(true);
      } else {
        setRefreshing(true);
      }
      setListError('');

      try {
        const params = {
          page: currentPage,
          per_page: PER_PAGE,
        };
        if (activeStatus !== 'all') params.status = activeStatus;
        if (urlSearch) params.search = urlSearch;
        if (from !== null) params.from = from;
        if (to !== null) params.to = to;

        const result = await getAdminOrders(params, {
          signal: controller.signal,
        });

        // Bỏ qua kết quả nếu đã có request mới hơn được gửi sau đó.
        if (requestId !== listRequestIdRef.current) return;

        // Nếu trang hiện tại vượt quá tổng số trang hợp lệ (ví dụ vừa xử lý đơn cuối cùng ở trang cuối),
        // tự chuyển về trang hợp lệ gần nhất.
        const validLastPage = Math.max(1, result.meta.last_page || 1);
        if (currentPage > validLastPage) {
          setSearchParams(
            buildQueryParams({
              status: activeStatus,
              search: urlSearch,
              from, to,
              page: validLastPage,
            }),
            { replace: true }
          );
          return;
        }

        setOrders(result.data);
        setMeta(result.meta);
        setLoadedQueryKey(requestQueryKey);
        hasLoadedOnceRef.current = true;
      } catch (error) {
        if (isAbortError(error) || requestId !== listRequestIdRef.current) {
          return;
        }
        setListError(
          parseOrderApiError(error, 'Không thể tải danh sách đơn hàng.')
        );
      } finally {
        if (requestId === listRequestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [activeStatus, urlSearch, currentPage, from, to, currentQueryKey, setSearchParams]
  );

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const fetchOrderDetail = useCallback(
    async (orderId, { keepCurrent = false } = {}) => {
      if (!orderId) return;

      detailAbortRef.current?.abort();
      const controller = new AbortController();
      detailAbortRef.current = controller;
      const requestId = ++detailRequestIdRef.current;

      setDetailLoading(true);
      setDetailError('');
      if (!keepCurrent) {
        setOrderDetail(null);
      }

      try {
        const detail = await getAdminOrder(orderId, {
          signal: controller.signal,
        });

        if (requestId !== detailRequestIdRef.current) return;
        setOrderDetail(detail);
      } catch (error) {
        if (isAbortError(error) || requestId !== detailRequestIdRef.current) {
          return;
        }
        setDetailError(
          parseOrderApiError(error, 'Không thể tải chi tiết đơn hàng.')
        );
      } finally {
        if (requestId === detailRequestIdRef.current) {
          setDetailLoading(false);
        }
      }
    },
    []
  );

  const handleOpenDrawer = (orderId) => {
    setSelectedOrderId(orderId);
    const keepCurrent = orderDetail?.id === orderId;
    fetchOrderDetail(orderId, { keepCurrent });
  };

  const handleCloseDrawer = () => {
    if (isMutating) return;
    detailAbortRef.current?.abort();
    setSelectedOrderId(null);
    setOrderDetail(null);
    setDetailError('');
    setIsConfirmModalOpen(false);
  };

  const handleTabChange = (nextStatus) => {
    if (nextStatus === activeStatus) return;
    setSearchParams(
      buildQueryParams({ status: nextStatus, search: urlSearch, page: 1, from, to })
    );
  };

  const handlePageChange = (nextPage) => {
    setSearchParams(
      buildQueryParams({
        status: activeStatus,
        search: urlSearch,
        from, to,
        page: nextPage,
      })
    );
  };

  const handleApplyDates = (event) => {
    event.preventDefault();
    if (!draftFrom || !draftTo) {
      setDateError('Vui lòng chọn đủ ngày bắt đầu và ngày kết thúc.');
      return;
    }
    if (draftTo < draftFrom) {
      setDateError('Ngày kết thúc không được trước ngày bắt đầu.');
      return;
    }
    setDateError('');
    setSearchParams(buildQueryParams({
      status: activeStatus, search: searchInput.trim(), page: 1, from: draftFrom, to: draftTo,
    }));
  };

  const handleResetFilters = (datesOnly = false) => {
    setDraftFrom('');
    setDraftTo('');
    setDateError('');
    if (!datesOnly) setSearchInput('');
    setSearchParams(buildQueryParams({
      status: datesOnly ? activeStatus : 'all', search: datesOnly ? searchInput.trim() : '', page: 1,
    }));
  };

  // Nút Tải lại ở đầu trang và trong Panel đều đồng bộ cả danh sách lẫn đơn đang mở.
  const handleReloadAll = () => {
    fetchOrders({ silent: true });
    if (selectedOrderId) {
      fetchOrderDetail(selectedOrderId, { keepCurrent: true });
    }
  };

  const isDetailActionDisabled = detailLoading || Boolean(detailError);
  const detailActionDisabledNotice = detailLoading
    ? 'Đang tải lại thông tin đơn hàng...'
    : detailError
      ? 'Không thể đồng bộ trạng thái mới nhất. Vui lòng bấm "Tải lại" trước khi thao tác.'
      : '';

  const handleAdvanceOrder = async (order) => {
    if (!order?.next_status || isMutating || isDetailActionDisabled) return;

    setIsMutating(true);
    try {
      const result = await updateAdminOrderStatus(order.id, order.next_status);
      if (result?.data) {
        setOrderDetail(result.data);
        setDetailError('');
      }
      setToast({
        type: 'success',
        message: result?.message || 'Đã cập nhật trạng thái đơn hàng.',
      });
      await fetchOrders({ silent: true });
      setIsMutating(false);
    } catch (error) {
      const shouldResync = error?.response?.status === 422;
      // Bật trạng thái đang tải lại TRƯỚC khi tắt isMutating để không có khe hở bấm trên dữ liệu cũ
      // và không hiển thị nhầm nhãn "Đang cập nhật..." trong lúc chỉ đang đồng bộ lại dữ liệu.
      if (shouldResync) {
        setDetailLoading(true);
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
        await Promise.all([
          fetchOrderDetail(order.id, { keepCurrent: true }),
          fetchOrders({ silent: true }),
        ]);
      }
    }
  };

  const handleCancelOrder = async (order) => {
    if (!order?.id || isMutating || isDetailActionDisabled) return;

    setIsMutating(true);
    try {
      const result = await cancelAdminOrder(order.id);
      if (result?.data) {
        setOrderDetail(result.data);
        setDetailError('');
      }
      setToast({
        type: 'success',
        message: result?.message || 'Đã hủy đơn hàng thành công.',
      });
      await fetchOrders({ silent: true });
      setIsMutating(false);
    } catch (error) {
      const shouldResync = error?.response?.status === 422;
      if (shouldResync) {
        setDetailLoading(true);
      }
      setIsMutating(false);
      setToast({
        type: 'error',
        message: parseOrderApiError(error, 'Không thể hủy đơn hàng.'),
      });
      if (shouldResync) {
        await Promise.all([
          fetchOrderDetail(order.id, { keepCurrent: true }),
          fetchOrders({ silent: true }),
        ]);
      }
    }
  };

  const hasFilters = activeStatus !== 'all' || urlSearch !== '' || hasDates;
  const isQueryMismatched = loadedQueryKey !== currentQueryKey;
  // Khóa cả dòng và phân trang ngay khi URL đổi, trước khi yêu cầu mới bắt đầu.
  const updatingList = !loading && !listError && (refreshing || isQueryMismatched);
  const showTableBlockingError = Boolean(listError) && isQueryMismatched;
  const showInlineRefreshError = Boolean(listError) && !isQueryMismatched;

  const isDrawerOpen = selectedOrderId !== null;
  const drawerStatus =
    orderDetail?.status ||
    orders.find((item) => item.id === selectedOrderId)?.status ||
    null;

  return (
    <section className="orders-page">
      <header className="orders-header">
        <h1 className="orders-header__title">Đơn hàng</h1>
        <button
          type="button"
          className="admin-btn admin-btn--secondary orders-reload-btn"
          disabled={loading || updatingList}
          onClick={handleReloadAll}
        >
          <ReloadIcon spinning={loading || updatingList} />
          <span>Tải lại</span>
        </button>
      </header>

      {/* Các tab đếm toàn bộ đơn trong khoảng ngày đã áp dụng. */}
      <div
        className="orders-tabs"
        role="tablist"
        aria-label="Lọc đơn hàng theo trạng thái"
      >
        {ORDER_STATUS_TABS.map((tab) => {
          const isActive = activeStatus === tab.key;
          const count = loading || isQueryMismatched ? '—' : meta.status_counts?.[tab.key] ?? 0;

          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`orders-tab ${isActive ? 'orders-tab--active' : ''}`}
              onClick={() => handleTabChange(tab.key)}
            >
              <span>{tab.label}</span>
              <span className="orders-tab__count">{count}</span>
            </button>
          );
        })}
      </div>

      {showInlineRefreshError && (
        <div className="orders-page-error" role="alert">
          <span>{listError}</span>
          <div className="orders-page-error__actions">
            <button
              type="button"
              className="orders-page-error__btn"
              onClick={() => fetchOrders({ silent: true })}
            >
              Thử lại
            </button>
          </div>
        </div>
      )}

      <AdminTableCard
        loading={loading}
        refreshing={updatingList}
        loadingText="Đang tải danh sách đơn hàng..."
        isEmpty={
          !loading &&
          !showTableBlockingError &&
          !listError &&
          orders.length === 0
        }
        emptyTitle={
          hasFilters ? 'Không tìm thấy đơn hàng phù hợp' : 'Chưa có đơn hàng nào'
        }
        emptyDescription={
          hasFilters
            ? 'Hãy thử đổi từ khóa tìm kiếm hoặc chuyển sang tab trạng thái khác.'
            : 'Khi khách hàng đặt mua trên trang bán hàng, đơn hàng sẽ hiển thị tại đây.'
        }
        toolbar={
          <>
            <div className="admin-search-box orders-search-box">
              <svg
                className="admin-search-box__icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                ref={searchRef}
                type="search"
                className="admin-search-box__input"
                value={searchInput}
                maxLength={SEARCH_MAX_LENGTH}
                onChange={(event) =>
                  setSearchInput(event.target.value.slice(0, SEARCH_MAX_LENGTH))
                }
                placeholder="Tìm mã đơn hoặc số điện thoại"
                aria-label="Tìm mã đơn hoặc số điện thoại"
              />
            </div>

            <form className="orders-dates" aria-label="Lọc theo ngày đặt" onSubmit={handleApplyDates}>
              <label>Từ ngày
                <input type="date" value={draftFrom} onChange={(e) => {
                  setDraftFrom(e.target.value);
                  setDateError('');
                }} />
              </label>
              <label>Đến ngày
                <input type="date" value={draftTo} onChange={(e) => {
                  setDraftTo(e.target.value);
                  setDateError('');
                }} />
              </label>
              <button type="submit" className="admin-btn admin-btn--primary">Áp dụng</button>
              {(hasDates || draftFrom || draftTo) && (
                <button type="button" className="admin-filter-reset" onClick={() => handleResetFilters(true)}>
                  Bỏ lọc ngày
                </button>
              )}
              {dateError && <span className="orders-dates__error" role="alert">{dateError}</span>}
            </form>
            {(activeStatus !== 'all' || urlSearch) && (
              <button type="button" className="admin-filter-reset" onClick={() => handleResetFilters()}>
                Xóa lọc
              </button>
            )}
          </>
        }
        meta={
          loading || updatingList
            ? 'Đang cập nhật...'
            : showTableBlockingError
              ? 'Tải dữ liệu thất bại'
              : `${meta.total} đơn hàng`
        }
      >
        {showTableBlockingError ? (
          <div className="admin-table-state" role="alert">
            <p className="admin-table-state__title">
              Không thể tải danh sách đơn hàng
            </p>
            <p className="admin-table-state__desc orders-table-state__error">
              {listError}
            </p>
            <div className="admin-table-state__action">
              <button
                type="button"
                className="admin-btn admin-btn--primary"
                onClick={() => fetchOrders()}
              >
                Thử lại
              </button>
            </div>
          </div>
        ) : (
          <>
            <table className="admin-data-table orders-table">
              <thead>
                <tr>
                  <th>Mã đơn</th>
                  <th>Người nhận</th>
                  <th>Thanh toán</th>
                  <th className="admin-data-table__th-right">Tổng tiền</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => {
                  const isSelected = selectedOrderId === order.id;

                  return (
                    <tr
                      key={order.id}
                      tabIndex={0}
                      className={`orders-table__row ${
                        isSelected ? 'orders-table__row--selected' : ''
                      }`}
                      aria-label={`Xem nhanh đơn hàng #${order.id}`}
                      onClick={(event) => {
                    event.currentTarget.focus({ preventScroll: true });
                    handleOpenDrawer(order.id);
                  }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          handleOpenDrawer(order.id);
                        }
                      }}
                    >
                      <td>
                        <div className="orders-cell__code">#{order.id}</div>
                        <div className="orders-cell__sub order-tabular">
                          {formatOrderDateTime(order.created_at)}
                        </div>
                      </td>
                      <td>
                        <div className="orders-cell__receiver">
                          {order.receiver_name || '—'}
                        </div>
                        <div className="orders-cell__sub order-tabular">
                          {order.phone || '—'}
                        </div>
                      </td>
                      <td>
                        <div className="orders-cell__payment">
                          <span className="order-method-tag">
                            {getPaymentMethodLabel(order.payment_method)}
                          </span>
                          <OrderPaymentStatusBadge status={order.payment_status} />
                        </div>
                      </td>
                      <td className="admin-data-table__td-right orders-cell__total">
                        {formatOrderVnd(order.total)}
                      </td>
                      <td>
                        <div className="orders-cell__status">
                          <OrderStatusBadge status={order.status} />
                          {order.return_requested && <OrderReturnBadge />}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <AdminPagination
              currentPage={meta.current_page}
              lastPage={meta.last_page}
              total={meta.total}
              from={meta.from}
              to={meta.to}
              itemLabel="đơn hàng"
              disabled={updatingList}
              onPageChange={handlePageChange}
            />
          </>
        )}
      </AdminTableCard>

      {/* Panel xem nhanh và xử lý đơn hàng (mở khi bấm dòng trên bảng) */}
      <AdminDrawer
        open={isDrawerOpen}
        width="560px"
        initialFocus="close"
        fallbackFocusRef={searchRef}
        headerInfo={orderDetail && (
          <div className="orders-drawer-summary">
            <span>Đặt lúc {formatOrderDateTime(orderDetail.created_at)}</span>
            <Link
              to={`/admin/orders/${orderDetail.id}`}
              state={{ fromSearch: location.search }}
              className="orders-drawer-detail-link"
            >
              Chi tiết & lịch sử thanh toán <span aria-hidden="true">→</span>
            </Link>
          </div>
        )}
        title={selectedOrderId ? `Đơn hàng #${selectedOrderId}` : 'Chi tiết đơn hàng'}
        headerBadge={
          drawerStatus ? <OrderStatusBadge status={drawerStatus} /> : null
        }
        headerActions={
          <button
            type="button"
            className="orders-drawer-reload-btn"
            disabled={detailLoading || isMutating}
            onClick={handleReloadAll}
            aria-label="Tải lại đơn hàng"
            title="Tải lại đơn hàng"
          >
            <ReloadIcon spinning={detailLoading || refreshing} />
            <span>Tải lại</span>
          </button>
        }
        closeAriaLabel="Đóng panel chi tiết đơn hàng"
        isBusy={isMutating}
        suspendEsc={isConfirmModalOpen}
        onRequestClose={handleCloseDrawer}
        footer={
          orderDetail &&
          orderDetail.status !== 'completed' &&
          orderDetail.status !== 'cancelled' ? (
            <OrderActionControls
              order={orderDetail}
              busy={isMutating}
              disabled={isDetailActionDisabled}
              disabledNotice={detailActionDisabledNotice}
              layout="drawer"
              onAdvance={handleAdvanceOrder}
              onCancel={handleCancelOrder}
              onConfirmOpenChange={setIsConfirmModalOpen}
            />
          ) : null
        }
      >
        {detailLoading && !orderDetail ? (
          <div className="orders-drawer-state">
            <p className="orders-drawer-state__text">
              Đang tải thông tin đơn hàng...
            </p>
          </div>
        ) : detailError && !orderDetail ? (
          <div className="orders-drawer-state">
            <p className="orders-drawer-state__error">{detailError}</p>
            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              onClick={() => fetchOrderDetail(selectedOrderId)}
            >
              Thử lại
            </button>
          </div>
        ) : orderDetail ? (
          <div className="orders-drawer-content">
            {detailError && (
              <div className="admin-drawer__error orders-drawer-inline-error" role="alert">
                <span>{detailError}</span>
                <button
                  type="button"
                  className="orders-page-error__btn"
                  disabled={detailLoading}
                  onClick={() =>
                    fetchOrderDetail(selectedOrderId, { keepCurrent: true })
                  }
                >
                  Thử lại
                </button>
              </div>
            )}

            <OrderProgressBar status={orderDetail.status} />

            <OrderRecipientSection order={orderDetail} />

            <OrderItemsSection
              items={orderDetail.items}
              total={orderDetail.total}
              compact
            />
          </div>
        ) : null}
      </AdminDrawer>

      <AdminToast
        message={toast.message}
        type={toast.type}
        onClose={() => setToast({ message: '', type: 'success' })}
      />
    </section>
  );
}

export default OrdersPage;
