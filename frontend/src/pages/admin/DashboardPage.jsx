// Trang Tổng quan quản trị (/admin): chỉ số theo kỳ và hiện tại, biểu đồ doanh thu theo ngày,
// tỷ trọng COD/Stripe, phân bổ trạng thái đơn, top 5 bán chạy, phân loại sắp hết và 5 đơn chờ xác nhận mới nhất.

import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { getAdminDashboard } from '../../api/adminDashboardApi.js';
import { resolveAssetUrl } from '../../api/axiosClient.js';
import {
  OrderPaymentStatusBadge,
  OrderStatusBadge,
} from '../../components/admin/OrderDetailParts.jsx';
import {
  formatOrderDateTime,
  formatOrderVnd,
  getPaymentMethodLabel,
  parseOrderApiError,
} from '../../components/admin/orderHelpers.js';
import DashboardCharts, { share } from './DashboardCharts.jsx';
import './DashboardPage.css';

const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';
const MAX_RANGE_DAYS = 92;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const localDayFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: VN_TIMEZONE,
});

function getVnTodayIso() {
  return localDayFormatter.format(new Date());
}

function addDaysIso(isoDate, deltaDays) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return utcDate.toISOString().slice(0, 10);
}

function countDaysInclusive(fromIso, toIso) {
  if (!ISO_DATE_RE.test(fromIso) || !ISO_DATE_RE.test(toIso)) return null;
  // Date tự chuyển 30/02 sang tháng 3, nên đối chiếu ngược với ngày đã nhập.
  const start = Date.parse(`${fromIso}T00:00:00Z`);
  const end = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || fromIso < '0001-01-01' ||
      new Date(start).toISOString().slice(0, 10) !== fromIso ||
      new Date(end).toISOString().slice(0, 10) !== toIso) return null;
  return Math.floor((end - start) / 86400000) + 1;
}

function formatDayFull(iso) {
  if (!iso || !ISO_DATE_RE.test(iso)) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function PeriodChange({ previous, percent }) {
  if (percent == null) return <span className="dash-change">Chưa có dữ liệu kỳ trước</span>;
  const direction = percent > 0 ? 'up' : percent < 0 ? 'down' : 'same';
  const label = percent > 0 ? '↑ Tăng' : percent < 0 ? '↓ Giảm' : 'Không đổi';
  return (
    <span className={`dash-change dash-change--${direction}`}
      title={`${formatDayFull(previous.from)} – ${formatDayFull(previous.to)}`}>
      {label} {Math.abs(percent).toLocaleString('vi-VN')}% so với kỳ trước
    </span>
  );
}

function isAbortError(error) {
  return error?.code === 'ERR_CANCELED' || error?.name === 'CanceledError';
}

function ReloadIcon({ spinning = false }) {
  return (
    <svg
      className={`dash-reload-icon ${spinning ? 'dash-reload-icon--spin' : ''}`}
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

function ProductThumb({ url, name }) {
  const [failed, setFailed] = useState(false);

  if (!url || failed) {
    return (
      <span className="dash-item-row__thumb dash-item-row__thumb--empty" aria-hidden="true">
        <svg
          width="18"
          height="18"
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
      </span>
    );
  }

  return (
    <span className="dash-item-row__thumb">
      <img
        src={resolveAssetUrl(url)}
        alt={name}
        loading="lazy"
        onError={() => setFailed(true)}
      />
    </span>
  );
}

function DashboardSkeleton() {
  return (
    <div className="dash-body" aria-busy="true" aria-label="Đang tải dữ liệu tổng quan">
      <div className="dash-kpis">
        {[0, 1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            className={`dash-kpi-card ${idx === 0 ? 'dash-kpi-card--primary' : ''}`}
          >
            <span className="dash-skel" style={{ width: '65%', height: 14 }} />
            <span className="dash-skel" style={{ width: '78%', height: 26 }} />
            <span className="dash-skel" style={{ width: '55%', height: 13 }} />
          </div>
        ))}
      </div>

      {[2, 3].map((count) => (
        <div key={count} className={count === 2 ? 'dash-row-analytics' : 'dash-row-breakdown'}>
          {Array.from({ length: count }, (_, i) => (
            <section key={i} className="dash-card">
              <div className="dash-card__header">
                <span className="dash-skel" style={{ width: 180, height: 18 }} />
              </div>
              <div className="dash-card__body">
                <span className="dash-skel" style={{ height: 270 }} />
              </div>
            </section>
          ))}
        </div>
      ))}

      <div className="dash-row-lists">
        {[0, 1].map((col) => (
          <section key={col} className="dash-card">
            <div className="dash-card__header">
              <span className="dash-skel" style={{ width: 180, height: 18 }} />
            </div>
            <div className="dash-card__body dash-card__body--flush">
              {[0, 1, 2, 3, 4].map((r) => (
                <div key={r} className="dash-skel-row">
                  <span className="dash-skel" style={{ width: '65%', height: 16 }} />
                  <span className="dash-skel" style={{ width: 64, height: 16 }} />
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      <section className="dash-card">
        <div className="dash-card__header">
          <span className="dash-skel" style={{ width: 220, height: 18 }} />
        </div>
        <div className="dash-card__body dash-card__body--flush">
          {[0, 1, 2, 3, 4].map((r) => (
            <div key={r} className="dash-skel-row">
              <span className="dash-skel" style={{ width: '22%', height: 16 }} />
              <span className="dash-skel" style={{ width: '26%', height: 16 }} />
              <span className="dash-skel" style={{ width: '18%', height: 16 }} />
              <span className="dash-skel" style={{ width: '16%', height: 16 }} />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const todayVn = getVnTodayIso();
  const defaultWeekStart = addDaysIso(todayVn, -6);
  const monthStart = `${todayVn.slice(0, 8)}01`;

  const paramFrom = searchParams.get('from');
  const paramTo = searchParams.get('to');
  const paramPeriod = searchParams.get('period');

  // Chỉ dùng mặc định khi URL không có cả hai tham số ngày.
  const hasDates = paramFrom !== null || paramTo !== null;
  const from = hasDates ? (paramFrom ?? '') : defaultWeekStart;
  const to = hasDates ? (paramTo ?? '') : todayVn;
  const starts = { today: todayVn, week: defaultWeekStart, month: monthStart };
  const matchesPreset = (key) => starts[key] === from && to === todayVn;
  const activePreset = paramPeriod === 'custom' || matchesPreset(paramPeriod)
    ? paramPeriod
    : Object.keys(starts).find(matchesPreset) || 'custom';

  const [customOpen, setCustomOpen] = useState(activePreset === 'custom');
  const [draftFrom, setDraftFrom] = useState(from);
  const [draftTo, setDraftTo] = useState(to);
  const [customValidation, setCustomValidation] = useState({ message: '', showReportsLink: false });
  const [reloadTick, setReloadTick] = useState(0);
  const [state, setState] = useState({
    data: null,
    settledKey: '',
    error: '',
    errorSuggestReports: false,
  });

  useEffect(() => {
    setDraftFrom(from);
    setDraftTo(to);
    setCustomOpen(activePreset === 'custom');
    setCustomValidation({ message: '', showReportsLink: false });
  }, [from, to, activePreset]);

  const urlRangeDays = countDaysInclusive(from, to);
  let urlFilterError = '';
  let urlSuggestReports = false;
  if (urlRangeDays === null || urlRangeDays < 1) {
    urlFilterError = 'Chọn đủ hai ngày và đảm bảo ngày kết thúc không trước ngày bắt đầu.';
  } else if (urlRangeDays > MAX_RANGE_DAYS) {
    urlFilterError = `Khoảng thời gian tối đa là ${MAX_RANGE_DAYS} ngày. Vui lòng xem khoảng dài hơn tại trang Báo cáo.`;
    urlSuggestReports = true;
  }

  const requestKey = `${from}|${to}|${reloadTick}`;

  useEffect(() => {
    if (urlFilterError) {
      setState((prev) => ({
        ...prev,
        settledKey: requestKey,
        error: urlFilterError,
        errorSuggestReports: urlSuggestReports,
      }));
      return undefined;
    }

    const controller = new AbortController();
    setState((prev) => ({
      ...prev,
      settledKey: '',
      error: '',
      errorSuggestReports: false,
    }));

    getAdminDashboard({ from, to }, { signal: controller.signal })
      .then((payload) => {
        if (controller.signal.aborted) return;
        setState({
          data: payload,
          settledKey: requestKey,
          error: '',
          errorSuggestReports: false,
        });
      })
      .catch((error) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        const msg = parseOrderApiError(error, 'Không thể tải dữ liệu tổng quan.');
        setState((prev) => ({
          ...prev,
          settledKey: requestKey,
          error: msg,
          errorSuggestReports: msg.includes('92 ngày') || msg.includes('Báo cáo'),
        }));
      });

    return () => controller.abort();
  }, [from, to, requestKey, urlFilterError, urlSuggestReports]);

  // Khóa thao tác ngay khi URL đổi, kể cả trước khi useEffect bắt đầu gọi API.
  const loading = state.settledKey !== requestKey;
  const data = state.data;
  const isInitialLoading = loading && !data;
  const isRefreshing = loading && Boolean(data);
  const showBlockingError = !loading && Boolean(state.error) && !data;
  const showInlineError = !loading && Boolean(state.error) && Boolean(data);
  const stale = isRefreshing || (showInlineError && (data.period.from !== from || data.period.to !== to));

  const handleSelectPreset = (presetKey) => {
    setCustomValidation({ message: '', showReportsLink: false });
    if (presetKey === 'custom') {
      setCustomOpen(true);
      setDraftFrom(from);
      setDraftTo(to);
      return;
    }

    setCustomOpen(false);
    const nextFrom = starts[presetKey];

    if (nextFrom === from && todayVn === to && activePreset === presetKey) {
      setReloadTick((v) => v + 1);
      return;
    }

    setSearchParams({ from: nextFrom, to: todayVn, period: presetKey });
  };

  const handleApplyCustom = (event) => {
    event.preventDefault();
    const days = countDaysInclusive(draftFrom, draftTo);
    if (!draftFrom || !draftTo || days === null || days < 1) {
      setCustomValidation({
        message: 'Chọn đủ hai ngày và đảm bảo ngày kết thúc không trước ngày bắt đầu.',
        showReportsLink: false,
      });
      return;
    }

    if (days > MAX_RANGE_DAYS) {
      setCustomValidation({
        message: `Khoảng thời gian tối đa là ${MAX_RANGE_DAYS} ngày (bạn đang chọn ${days} ngày). Vui lòng xem khoảng dài hơn tại trang Báo cáo.`,
        showReportsLink: true,
      });
      return;
    }

    setCustomValidation({ message: '', showReportsLink: false });
    if (draftFrom === from && draftTo === to) {
      setReloadTick((v) => v + 1);
      return;
    }
    setSearchParams({ from: draftFrom, to: draftTo, period: 'custom' });
  };

  const handleReload = () => {
    if (loading) return;
    setReloadTick((v) => v + 1);
  };

  const displayedPeriod = data?.period || { from, to };
  const periodQuery = `from=${displayedPeriod.from}&to=${displayedPeriod.to}`;
  const customReportsLink =
    ISO_DATE_RE.test(draftFrom) && ISO_DATE_RE.test(draftTo) && draftFrom <= draftTo
      ? `/admin/reports?tab=revenue&from=${draftFrom}&to=${draftTo}`
      : '/admin/reports?tab=revenue';

  // Tính toán số liệu hiển thị khi đã có data
  const kpis = data?.kpis;
  const revenueTotal = Number(kpis?.revenue?.total || 0);
  const paidOrdersCount = Number(kpis?.revenue?.paid_orders_count || 0);
  const ordersInPeriod = Number(kpis?.orders_in_period || 0);
  const pendingCurrent = Number(kpis?.pending_orders_current || 0);
  const customersTotal = Number(kpis?.customers?.total || 0);
  const customersNew = Number(kpis?.customers?.new_in_period || 0);
  const lowStockCount = Number(kpis?.stock_alerts_current?.low_stock_count || 0);
  const outStockCount = Number(kpis?.stock_alerts_current?.out_of_stock_count || 0);
  const hasStockIssue = lowStockCount > 0 || outStockCount > 0;
  const stockRoute =
    outStockCount > 0 && lowStockCount === 0
      ? '/admin/reports?tab=stock&status=out'
      : '/admin/reports?tab=stock&status=low';

  const soldTotal = data?.sales_by_category.reduce((sum, row) => sum + row.quantity_sold, 0) ?? 0;
  const topProducts = data?.top_products || [];
  const lowStockVariants = data?.low_stock_variants || [];
  const latestPendingOrders = data?.latest_pending_orders || [];

  return (
    <section className="dash">
      {/* Khối 1: Đầu trang & Bộ lọc thời gian */}
      <header className="dash-head">
        <div className="dash-head__top">
          <div className="dash-head__title-wrap">
            <h1 className="dash-head__title">Tổng quan</h1>
            <p
              className={`dash-head__meta ${
                isInitialLoading || isRefreshing ? 'dash-head__meta--updating' : ''
              }`}
            >
              <span>
                {showBlockingError
                  ? 'Chưa thể cập nhật dữ liệu mới nhất'
                  : data?.generated_at
                    ? `Cập nhật lúc ${formatOrderDateTime(data.generated_at)} (UTC+7)`
                    : 'Đang chuẩn bị số liệu…'}
              </span>
              {(isInitialLoading || isRefreshing) && (
                <span className="dash-head__updating" role="status">
                  {isInitialLoading
                    ? 'Đang tải dữ liệu tổng quan…'
                    : 'Đang cập nhật dữ liệu kỳ mới…'}
                </span>
              )}
            </p>
          </div>
          <div className="dash-head__actions">
            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              disabled={loading}
              onClick={handleReload}
            >
              <ReloadIcon spinning={loading} />
              <span>Tải lại</span>
            </button>
          </div>
        </div>

        <div className="dash-toolbar" role="region" aria-label="Bộ lọc thời gian">
          <div className="dash-toolbar__row">
            <div className="dash-presets" role="group" aria-label="Chọn nhanh khoảng thời gian">
              {[
                ['today', 'Hôm nay'],
                ['week', '7 ngày'],
                ['month', 'Tháng này'],
                ['custom', 'Tùy chọn'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className="dash-preset-btn"
                  aria-pressed={key === 'custom' ? customOpen : !customOpen && activePreset === key}
                  disabled={isInitialLoading}
                  onClick={() => handleSelectPreset(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="dash-range-caption">
              Kỳ xem:{' '}
              <strong>
                {displayedPeriod.from === displayedPeriod.to
                  ? formatDayFull(displayedPeriod.from)
                  : `${formatDayFull(displayedPeriod.from)} – ${formatDayFull(displayedPeriod.to)}`}
              </strong>{' '}
              · Giờ Việt Nam (UTC+7)
            </p>
          </div>

          {customOpen && (
            <form className="dash-custom-dates" onSubmit={handleApplyCustom}>
              <label className="dash-date-field">
                <span>Từ ngày</span>
                <input
                  type="date"
                  value={draftFrom}
                  disabled={loading}
                  onChange={(e) => {
                    setDraftFrom(e.target.value);
                    if (customValidation.message) {
                      setCustomValidation({ message: '', showReportsLink: false });
                    }
                  }}
                />
              </label>
              <label className="dash-date-field">
                <span>Đến ngày</span>
                <input
                  type="date"
                  value={draftTo}
                  disabled={loading}
                  onChange={(e) => {
                    setDraftTo(e.target.value);
                    if (customValidation.message) {
                      setCustomValidation({ message: '', showReportsLink: false });
                    }
                  }}
                />
              </label>
              <button
                type="submit"
                className="admin-btn admin-btn--primary"
                disabled={loading}
              >
                Áp dụng
              </button>
              {customValidation.message && (
                <p className="dash-custom-error" role="alert">
                  <span>{customValidation.message}</span>
                  {customValidation.showReportsLink && (
                    <Link className="dash-custom-error__link" to={customReportsLink}>
                      Mở trang Báo cáo →
                    </Link>
                  )}
                </p>
              )}
            </form>
          )}
        </div>
      </header>

      {showInlineError && (
        <div className="dash-inline-error" role="alert">
          <span>
            {state.error} Chưa cập nhật được số liệu. Dữ liệu đang hiển thị thuộc kỳ{' '}
            {formatDayFull(displayedPeriod.from)} – {formatDayFull(displayedPeriod.to)}.
          </span>
          <div className="dash-inline-error__actions">
            {state.errorSuggestReports && (
              <Link className="dash-custom-error__link" to={customReportsLink}>
                Mở trang Báo cáo →
              </Link>
            )}
            <button type="button" className="dash-inline-error__btn" onClick={handleReload}>
              Thử lại
            </button>
          </div>
        </div>
      )}

      {isInitialLoading ? (
        <DashboardSkeleton />
      ) : showBlockingError ? (
        <div className="dash-error-box" role="alert">
          <h2 className="dash-error-box__title">Không thể tải dữ liệu tổng quan</h2>
          <p className="dash-error-box__desc">{state.error}</p>
          <div className="dash-error-box__actions">
            {state.errorSuggestReports ? (
              <Link className="admin-btn admin-btn--primary" to={customReportsLink}>
                Mở trang Báo cáo
              </Link>
            ) : (
              <button type="button" className="admin-btn admin-btn--primary" onClick={handleReload}>
                Thử lại
              </button>
            )}
            {urlFilterError && (
              <button
                type="button"
                className="admin-btn admin-btn--secondary"
                onClick={() => handleSelectPreset('week')}
              >
                Quay về 7 ngày gần nhất
              </button>
            )}
          </div>
        </div>
      ) : data ? (
        <div
          className={`dash-body ${stale ? 'dash-body--refreshing' : ''}`}
          aria-busy={isRefreshing}
          inert={stale ? '' : undefined}
        >
          {/* Khối 2: 5 Thẻ số liệu (KPI) */}
          <section className="dash-kpis" aria-label="Chỉ số tổng quan">
            <Link
              className="dash-kpi-card dash-kpi-card--primary"
              to={`/admin/reports?tab=revenue&${periodQuery}`}
            >
              <div className="dash-kpi-card__head">
                <span className="dash-kpi-card__label">Doanh thu trong kỳ</span>
                <span className="dash-kpi-card__scope">Theo kỳ</span>
              </div>
              <div className="dash-kpi-card__value">{formatOrderVnd(revenueTotal)}</div>
              <PeriodChange previous={data.previous_period} percent={data.previous_period.revenue_change_pct} />
              <div className="dash-kpi-card__sub">
                <span>{paidOrdersCount} đơn đã thu tiền</span>
                <span className="dash-kpi-card__arrow" aria-hidden="true">
                  →
                </span>
              </div>
            </Link>

            <Link
              className="dash-kpi-card"
              to={`/admin/orders?${periodQuery}&status=all`}
            >
              <div className="dash-kpi-card__head">
                <span className="dash-kpi-card__label">Số đơn trong kỳ</span>
                <span className="dash-kpi-card__scope">Theo kỳ</span>
              </div>
              <div className="dash-kpi-card__value">{ordersInPeriod}</div>
              <PeriodChange previous={data.previous_period} percent={data.previous_period.orders_change_pct} />
              <div className="dash-kpi-card__sub">
                <span>Tính theo ngày đặt</span>
                <span className="dash-kpi-card__arrow" aria-hidden="true">
                  →
                </span>
              </div>
            </Link>

            <Link className="dash-kpi-card" to="/admin/orders?status=pending">
              <div className="dash-kpi-card__head">
                <span className="dash-kpi-card__label">Đơn chờ xác nhận</span>
                <span className="dash-kpi-card__scope">Hiện tại</span>
              </div>
              <div
                className={`dash-kpi-card__value ${
                  pendingCurrent > 0 ? 'dash-kpi-card__value--warn' : 'dash-kpi-card__value--ok'
                }`}
              >
                {pendingCurrent}
              </div>
              <div className="dash-kpi-card__sub">
                <span>{pendingCurrent > 0 ? 'Cần duyệt xử lý' : 'Không có đơn chờ'}</span>
                <span className="dash-kpi-card__arrow" aria-hidden="true">
                  →
                </span>
              </div>
            </Link>

            <Link className="dash-kpi-card" to="/admin/users">
              <div className="dash-kpi-card__head">
                <span className="dash-kpi-card__label">Khách hàng</span>
                <span className="dash-kpi-card__scope">Tổng</span>
              </div>
              <div className="dash-kpi-card__value">{customersTotal}</div>
              <div
                className={`dash-kpi-card__sub ${
                  customersNew > 0 ? 'dash-kpi-card__sub--positive' : ''
                }`}
              >
                <span>+{customersNew} mới trong kỳ</span>
                <span className="dash-kpi-card__arrow" aria-hidden="true">
                  →
                </span>
              </div>
            </Link>

            <Link className="dash-kpi-card" to={stockRoute}>
              <div className="dash-kpi-card__head">
                <span className="dash-kpi-card__label">Phân loại sắp hết / đã hết</span>
                <span className="dash-kpi-card__scope">Hiện tại</span>
              </div>
              {hasStockIssue ? (
                <div className="dash-kpi-card__split">
                  <span className="dash-kpi-card__split-item dash-kpi-card__split-item--low">
                    <strong>{lowStockCount}</strong> sắp hết
                  </span>
                  <span className="dash-kpi-card__split-sep" aria-hidden="true">
                    /
                  </span>
                  <span className="dash-kpi-card__split-item dash-kpi-card__split-item--out">
                    <strong>{outStockCount}</strong> đã hết
                  </span>
                </div>
              ) : (
                <div className="dash-kpi-card__value dash-kpi-card__value--ok">0</div>
              )}
              <div className="dash-kpi-card__sub">
                <span>{hasStockIssue ? 'Tồn 1–5 và tồn 0' : 'Tất cả đủ tồn kho'}</span>
                <span className="dash-kpi-card__arrow" aria-hidden="true">
                  →
                </span>
              </div>
            </Link>
          </section>

          <DashboardCharts key={periodQuery} data={data} query={periodQuery} soldTotal={soldTotal} />

          {/* Top 5 sản phẩm bán chạy và phân loại sắp hết hàng */}
          <div className="dash-row-lists">
            <section className="dash-card">
              <div className="dash-card__header">
                <div className="dash-card__title-group">
                  <h2 className="dash-card__title">Top 5 sản phẩm bán chạy</h2>
                  <p className="dash-card__desc">
                    Tổng số lượng trong đơn đặt trong kỳ, trừ đơn đã hủy.
                  </p>
                </div>
                <Link className="dash-card__link" to="/admin/products">
                  Sản phẩm →
                </Link>
              </div>
              <div className="dash-card__body dash-card__body--flush">
                {topProducts.length === 0 ? (
                  <div className="dash-empty">
                    <p className="dash-empty__title">Chưa có sản phẩm bán ra trong kỳ</p>
                    <p className="dash-empty__desc">
                      Chưa phát sinh đơn hàng hợp lệ trong khoảng thời gian đang chọn.
                    </p>
                  </div>
                ) : (
                  <ul className="dash-item-list">
                    {topProducts.map((item, idx) => {
                      const canEdit = Boolean(item.product_id) && !item.is_deleted;
                      const rowContent = (
                        <>
                          <span className="dash-item-row__rank">{idx + 1}</span>
                          <ProductThumb url={item.image_url} name={item.product_name} />
                          <span className="dash-item-row__main">
                            <span className="dash-item-row__name" title={item.product_name}>{item.product_name}</span>
                            {item.is_deleted && <span className="dash-item-row__deleted">Đã xóa</span>}
                            {item.category_name && (
                              <span className="dash-item-row__meta">{item.category_name}</span>
                            )}
                            <span className="dash-track" aria-hidden="true">
                              <i style={{ width: `${100 * item.quantity_sold / topProducts[0].quantity_sold}%` }} />
                            </span>
                          </span>
                          <span className="dash-item-row__qty">
                            <strong>{item.quantity_sold}</strong>
                            <span title="Tỷ lệ trên tổng số lượng bán">{share(item.quantity_sold, soldTotal)}</span>
                          </span>
                        </>
                      );

                      return (
                        <li key={item.product_id ?? `${item.product_name}-${idx}`} className="dash-item-list__li">
                          {canEdit ? (
                            <Link
                              className="dash-item-row"
                              to={`/admin/products/${item.product_id}/edit`}
                            >
                              {rowContent}
                            </Link>
                          ) : (
                            <div className="dash-item-row dash-item-row--disabled">
                              {rowContent}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </section>

            <section className="dash-card">
              <div className="dash-card__header">
                <div className="dash-card__title-group">
                  <h2 className="dash-card__title">Phân loại sắp hết hàng</h2>
                  <p className="dash-card__desc">
                    Hiện tại · ưu tiên tồn 0 rồi tồn 1–5 ({lowStockCount + outStockCount} phân loại
                    cần chú ý).
                  </p>
                </div>
                <Link className="dash-card__link" to="/admin/reports?tab=stock&status=low">
                  Xem tồn kho →
                </Link>
              </div>
              <div className="dash-card__body dash-card__body--flush">
                {lowStockVariants.length === 0 ? (
                  <div className="dash-empty">
                    <p className="dash-empty__title dash-empty__title--ok">Tồn kho ổn định</p>
                    <p className="dash-empty__desc">
                      Hiện không có phân loại sản phẩm nào sắp hết (1–5) hoặc đã hết hàng (0).
                    </p>
                  </div>
                ) : (
                  <ul className="dash-item-list">
                    {lowStockVariants.map((item) => {
                      const isOut = item.stock <= 0;
                      const sizeLabel = item.size ? item.size : '—';
                      const colorLabel = item.color ? item.color : '—';
                      const isStopped = !item.is_active || !item.product_active;

                      return (
                        <li key={item.variant_id} className="dash-item-list__li">
                          <Link
                            className="dash-item-row"
                            to={`/admin/products/${item.product_id}/edit`}
                          >
                            <span className="dash-item-row__main">
                              <span className="dash-item-row__name">{item.product_name}</span>
                              <span className="dash-item-row__meta">
                                Size: {sizeLabel} · Màu: {colorLabel}
                                {isStopped ? ' · Ngừng bán' : ''}
                              </span>
                            </span>
                            <span
                              className={`dash-stock-pill ${
                                isOut ? 'dash-stock-pill--out' : 'dash-stock-pill--low'
                              }`}
                            >
                              {isOut ? 'Hết hàng · 0' : `Sắp hết · ${item.stock}`}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </section>
          </div>

          {/* Đơn chờ xác nhận mới nhất */}
          <section className="dash-card">
            <div className="dash-card__header">
              <div className="dash-card__title-group">
                <h2 className="dash-card__title">Đơn chờ xác nhận mới nhất</h2>
                <p className="dash-card__desc">
                  Hiện tại · hiển thị tối đa 5 đơn mới nhất trong tổng {pendingCurrent} đơn chờ.
                </p>
              </div>
              <Link className="dash-card__link" to="/admin/orders?status=pending">
                Xem tất cả ({pendingCurrent}) →
              </Link>
            </div>
            <div className="dash-card__body dash-card__body--flush">
              {latestPendingOrders.length === 0 ? (
                <div className="dash-empty">
                  <p className="dash-empty__title dash-empty__title--ok">
                    Không có đơn chờ xác nhận
                  </p>
                  <p className="dash-empty__desc">
                    Tất cả đơn hàng hiện tại đã được xử lý hoặc chưa có đơn mới.
                  </p>
                </div>
              ) : (
                <>
                  <div className="dash-pending-table-wrap">
                    <table className="dash-pending-table" aria-label="5 đơn chờ xác nhận mới nhất">
                      <thead>
                        <tr>
                          <th scope="col">Mã đơn</th>
                          <th scope="col">Người nhận</th>
                          <th scope="col">Thanh toán</th>
                          <th scope="col">Trạng thái</th>
                          <th scope="col" className="dash-pending-table__right">
                            Tổng tiền
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {latestPendingOrders.map((order) => {
                          const detailPath = `/admin/orders/${order.id}`;
                          return (
                            <tr
                              key={order.id}
                              tabIndex={0}
                              aria-label={`Xem đơn hàng #${order.id}`}
                              onClick={() => navigate(detailPath)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  navigate(detailPath);
                                }
                              }}
                            >
                              <td>
                                <Link
                                  className="dash-pending-code"
                                  to={detailPath}
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  #{order.id}
                                </Link>
                                <div className="dash-pending-sub">
                                  {formatOrderDateTime(order.created_at)}
                                </div>
                              </td>
                              <td>
                                <div className="dash-pending-receiver">
                                  {order.receiver_name || '—'}
                                </div>
                                <div className="dash-pending-sub">{order.phone || '—'}</div>
                              </td>
                              <td>
                                <div className="dash-pending-payment">
                                  <span className="order-method-tag">
                                    {getPaymentMethodLabel(order.payment_method)}
                                  </span>
                                  <OrderPaymentStatusBadge status={order.payment_status} />
                                </div>
                              </td>
                              <td>
                                <OrderStatusBadge status="pending" />
                              </td>
                              <td className="dash-pending-table__right dash-pending-total">
                                {formatOrderVnd(order.total)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Danh sách thẻ dọc trên màn hình điện thoại (không tràn ngang) */}
                  <div className="dash-pending-mobile-list">
                    {latestPendingOrders.map((order) => (
                      <Link
                        key={order.id}
                        className="dash-pending-mobile-item"
                        to={`/admin/orders/${order.id}`}
                      >
                        <div className="dash-pending-mobile-item__top">
                          <span className="dash-pending-code">#{order.id}</span>
                          <span className="dash-pending-total">
                            {formatOrderVnd(order.total)}
                          </span>
                        </div>
                        <div className="dash-pending-mobile-item__mid">
                          <span className="dash-pending-receiver">
                            {order.receiver_name || '—'}
                          </span>
                          <span className="dash-pending-sub" style={{ margin: 0 }}>
                            {order.phone || '—'}
                          </span>
                        </div>
                        <div className="dash-pending-mobile-item__bottom">
                          <span className="dash-pending-payment">
                            <span className="order-method-tag">
                              {getPaymentMethodLabel(order.payment_method)}
                            </span>
                            <OrderPaymentStatusBadge status={order.payment_status} />
                          </span>
                          <span>{formatOrderDateTime(order.created_at)}</span>
                        </div>
                      </Link>
                    ))}
                  </div>
                </>
              )}
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}
