// Báo cáo quản trị. Bộ lọc nằm trên URL để giữ nguyên khi xem chi tiết đơn rồi quay lại.
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import axiosClient from '../../api/axiosClient.js';
import AdminPagination from '../../components/admin/AdminPagination.jsx';
import { OrderPaymentStatusBadge, OrderStatusBadge } from '../../components/admin/OrderDetailParts.jsx';
import {
  formatOrderDateTime, formatOrderVnd, getPaymentMethodLabel, ORDER_STATUS_META, PAYMENT_STATUS_META,
  parseOrderApiError,
} from '../../components/admin/orderHelpers.js';
import './ReportsPage.css';

const tabs = {
  revenue: 'Doanh thu', orders: 'Thống kê đơn', payments: 'Giao dịch', stock: 'Tồn kho',
};
const descriptions = {
  revenue: 'Theo ngày thu tiền đầu tiên. Mỗi đơn tính một lần, loại đơn đã hủy và đã hoàn tiền.',
  orders: 'Đếm đơn theo ngày đặt và trạng thái hiện tại. Chọn một nhóm để xem danh sách bên dưới.',
  payments: 'Mỗi dòng là một lần thanh toán. Lọc theo ngày thanh toán, nếu chưa thu tiền thì dùng ngày tạo giao dịch.',
  stock: 'Số lượng hiện tại theo từng biến thể, gồm cả sản phẩm ngừng bán. Sắp hết khi còn từ 1 đến 5.',
};
const stockFilters = {
  low: { label: 'Sắp hết (1–5)' }, out: { label: 'Hết hàng' }, available: { label: 'Còn hàng' },
};

const zone = 'Asia/Ho_Chi_Minh';
const localDay = new Intl.DateTimeFormat('sv-SE', { timeZone: zone });

// Ghi cả các ngày mặc định vào đường quay lại để qua nửa đêm vẫn xem đúng kỳ.
function queryStringWithDates(params, stock, from, to) {
  const query = new URLSearchParams(params);
  if (!stock) {
    query.set('from', from);
    query.set('to', to);
  }
  return '?' + query.toString();
}

function RevenueSummary({ summary, series, total, onDay }) {
  const max = Math.max(1, ...series.map(row => Number(row.amount)));
  return (
    <>
      <div className="report-metrics">
        {[
          ['Đã thu', formatOrderVnd(summary.amount)], ['Đơn đã thu tiền', total],
          ['COD', formatOrderVnd(summary.cod)], ['Stripe', formatOrderVnd(summary.stripe)],
        ].map(([label, value]) => (
          <div key={label}><span>{label}</span><strong>{value}</strong></div>
        ))}
      </div>
      {series.length > 0 && (
        <section className="report-chart">
          <h2>Tiền thu theo ngày</h2>
          <p>Chọn một ngày có phát sinh để xem các đơn tương ứng.</p>
          <div className="report-bars">
            {series.map(({ day, amount }) => (
              <button type="button" key={day} onClick={() => onDay(day)}>
                <span>{day.split('-').reverse().join('/')}</span>
                <span className="report-track"><span style={{ width: (amount / max) * 100 + '%' }} /></span>
                <strong>{formatOrderVnd(amount)}</strong>
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function ReportTable({ tab, rows, fromSearch }) {
  const stock = tab === 'stock';
  const payments = tab === 'payments';
  const headers = stock ? ['Sản phẩm', 'Hãng', 'Kích thước', 'Màu', 'Kinh doanh', 'Tồn kho']
    : [payments ? 'Giao dịch / Đơn' : 'Mã đơn', 'Người nhận', 'Phương thức',
      payments ? 'Giao dịch' : 'Trạng thái đơn', tab === 'orders' ? 'Ngày đặt' : payments ? 'Thời điểm' : 'Ngày thu',
      tab === 'orders' ? 'Giá trị đơn' : 'Số tiền'];
  return (
    <div className="report-scroll" tabIndex={0} role="region" aria-label={tabs[tab]}>
      <table className={stock ? "admin-data-table report-table report-stock" : "admin-data-table report-table"}>
        <thead><tr>{headers.map(title => <th key={title} scope="col">{title}</th>)}</tr></thead>
        <tbody>
          {rows.map(row => stock ? (
            <tr key={row.id}>
              <td><strong>{row.name}</strong><small>{row.category}</small></td>
              <td>{row.brand}</td><td>{row.size || '—'}</td><td>{row.color || '—'}</td>
              <td>{row.product_active && row.is_active ? 'Đang bán' : 'Ngừng bán'}</td>
              <td>
                <span className={row.stock <= 0 ? 'report-out' : row.stock <= 5 ? 'report-low' : ''}>
                  {row.stock <= 0 ? 'Hết hàng · ' : row.stock <= 5 ? 'Sắp hết · ' : ''}{row.stock}
                </span>
              </td>
            </tr>
          ) : (
            <tr key={payments ? row.id : row.order_id}>
              <td>
                {payments && <small>Giao dịch #{row.id}</small>}
                <Link to={'/admin/orders/' + row.order_id} state={{ fromReports: true, fromSearch }}>
                  Đơn #{row.order_id}
                </Link>
              </td>
              <td>{row.receiver_name}</td>
              <td>{getPaymentMethodLabel(row.payment_method)}</td>
              <td>{payments ? <OrderPaymentStatusBadge status={row.status} /> : <OrderStatusBadge status={row.order_status} />}</td>
              <td>{formatOrderDateTime(row.occurred_at)}{payments && <small>{row.paid_at ? 'Thanh toán' : 'Khởi tạo'}</small>}</td>
              <td>{formatOrderVnd(payments ? row.amount : row.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ReportsPage() {
  const [params, setParams] = useSearchParams();
  const requestedTab = params.get('tab') ?? 'revenue';
  const tab = Object.hasOwn(tabs, requestedTab) ? requestedTab : 'revenue';
  const stock = tab === 'stock';
  const today = localDay.format(new Date());
  const monthStart = today.slice(0, 8) + '01';
  const from = params.get('from') ?? monthStart;
  const to = params.get('to') ?? today;
  const search = (params.get('search') || '').trim();
  const status = params.get('status') || '';
  const method = params.get('method') || '';
  const brand = params.get('brand_id') || '';
  const type = params.get('type') || '';
  const category = params.get('category_id') || '';
  const presets = [
    ['today', 'Hôm nay', today],
    ['week', '7 ngày qua', localDay.format(Date.now() - 6 * 86400000)],
    ['month', 'Tháng này', monthStart],
  ];
  const period = params.get('period') || (from === monthStart && to === today ? 'month' : '');
  // Gửi nguyên giá trị cho API kiểm tra, tránh biến page=abc hoặc page=0 thành trang 1.
  const page = params.get('page') ?? '1';
  const fromSearch = queryStringWithDates(params, stock, from, to);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [draft, setDraft] = useState(search);
  useEffect(() => setDraft(search), [search, tab]);
  const query = params.toString();
  const key = [query, refresh, today].join('|');
  let filterError = '';
  if (requestedTab !== tab) {
    filterError = 'Loại báo cáo không hợp lệ.';
  } else if (tab === 'revenue' && status) {
    filterError = 'Báo cáo doanh thu không có bộ lọc trạng thái.';
  } else if (!stock && (!from || !to || from > to)) {
    filterError = 'Chọn đủ hai ngày và đảm bảo ngày kết thúc không trước ngày bắt đầu.';
  }
  const invalid = Boolean(filterError);
  const current = result?.key === key ? result : null;
  const loading = !invalid && !current;

  function change(values) {
    const next = new URLSearchParams(params);
    next.delete('page');
    if (('from' in values || 'to' in values) && !values.period) next.delete('period');
    setExportError('');
    for (const [name, value] of Object.entries(values)) {
      if (value || name === 'from' || name === 'to') next.set(name, value);
      else next.delete(name);
    }
    setParams(next);
  }

  useEffect(() => {
    if (invalid) return;
    const controller = new AbortController();
    // Khi quay nhanh về tab cũ, vẫn chờ lần tải mới trước khi cho xuất CSV.
    setResult(previous => previous?.data ? { ...previous, key: null } : null);
    const filters = { tab, page, status: status || undefined, search: search || undefined };
    if (stock) {
      Object.assign(filters, { type: type || undefined, brand_id: brand || undefined, category_id: category || undefined });
    } else {
      Object.assign(filters, { from, to, method: method || undefined });
    }
    axiosClient.get('/admin/reports', { params: filters, signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        if (Number(page) > data.meta.last_page) {
          const next = new URLSearchParams(query);
          next.set('page', data.meta.last_page);
          setParams(next, { replace: true });
          return;
        }
        setResult({ key, data, filters });
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          setResult({ key, error: parseOrderApiError(error, 'Không thể tải báo cáo.'),
            invalidFilter: error.response?.status === 422 });
        }
      });
    return () => controller.abort();
  }, [key, invalid, tab, page, status, search, stock, from, to, method, type, brand, category, query, setParams]);

  // Bảng và các ô tổng hợp luôn dùng đúng bộ lọc đã tạo ra dữ liệu đang hiển thị.
  const data = result?.data;
  const displayedTab = loading && data ? result.filters.tab : tab;
  const showingStock = displayedTab === 'stock';
  const showingPayments = displayedTab === 'payments';
  const statuses = showingStock ? stockFilters : showingPayments ? PAYMENT_STATUS_META : ORDER_STATUS_META;
  // Chỉ khóa bộ lọc cũ khi đổi loại báo cáo. Người dùng vẫn có thể chọn tab khác.
  const filterLock = displayedTab !== tab ? '' : undefined;
  const options = data?.options;
  // URL cũ có thể chứa mã hãng, danh mục đã xóa hoặc không khớp loại đang chọn.
  if (current?.invalidFilter) {
    filterError = current.error;
  } else if (stock && current?.data) {
    if (brand && !options.brands.some(b => String(b.id) === brand)) {
      filterError = 'Hãng không tồn tại.';
    } else if (category && !options.categories.some(c => String(c.id) === category && (!type || c.type === type))) {
      filterError = 'Danh mục không tồn tại hoặc không khớp loại sản phẩm.';
    }
  }
  const counts = data?.summary?.counts || {};
  const reload = () => {
    setExportError('');
    setRefresh(value => value + 1);
  };

  // Dùng lại bộ lọc đã tạo bảng hiện tại, bỏ trang để tải toàn bộ kết quả.
  async function exportReport() {
    if (!current?.data || filterError || exporting) return;
    setExporting(true);
    setExportError('');
    try {
      const { data: file } = await axiosClient.get('/admin/reports', {
        params: { ...current.filters, page: undefined, format: 'csv' },
        responseType: 'blob',
      });
      if (!file.type.includes('text/csv')) throw new Error();
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      const name = { revenue: 'doanh-thu', payments: 'giao-dich', orders: 'don-hang', stock: 'ton-kho' };
      link.download = name[tab] + '-' + (stock ? today : from + '_' + to) + '.csv';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setExportError('Không thể xuất báo cáo. Vui lòng thử lại.');
    } finally {
      setExporting(false);
    }
  }
  const placeholder = showingStock ? 'Tên sản phẩm, kích thước, màu' : showingPayments ? 'Mã đơn, giao dịch hoặc mã Stripe' : 'Mã đơn hàng';
  return (
    <section className="reports">
      <header>
        <h1>Báo cáo</h1>
        <div className="report-tools">
          <button className="admin-btn admin-btn--secondary" disabled={loading || invalid} onClick={reload}>Tải lại</button>
          <button className="admin-btn admin-btn--primary" onClick={exportReport}
            title={draft.trim() !== search ? 'Bấm Tìm để áp dụng từ khóa trước khi xuất' : 'Xuất tất cả các trang theo bộ lọc'}
            disabled={exporting || Boolean(filterError) || !current?.data?.meta.total || draft.trim() !== search}>
            {exporting ? 'Đang xuất…' : 'Xuất CSV'}
          </button>
        </div>
      </header>
      {exportError && <p role="alert">{exportError}</p>}
      <nav aria-label="Loại báo cáo">
        {Object.entries(tabs).map(([id, label]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => {
            if (id !== requestedTab) change({ tab: id, search: '', status: '', method: '', type: '', brand_id: '', category_id: '' });
          }}>{label}</button>
        ))}
      </nav>
      <section className="report-filters">
        {!showingStock && (
          <div className="report-dates" inert={filterLock}>
            <label>Từ ngày<input type="date" value={from} onChange={e => change({ from: e.target.value })} /></label>
            <label>Đến ngày<input type="date" value={to} onChange={e => change({ to: e.target.value })} /></label>
            <div className="report-presets">
              {presets.map(([id, label, start]) => (
                <button key={id} aria-pressed={period === id && from === start && to === today}
                  onClick={() => change({ from: start, to: today, period: id })}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
        {showingStock && (
          <div className="report-stock-filters" inert={filterLock}>
            <label>Hãng
              <select value={brand} onChange={e => change({ brand_id: e.target.value })}>
                <option value="">Tất cả hãng</option>
                {options?.brands?.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            <label>Loại sản phẩm
              <select value={type} onChange={e => change({ type: e.target.value, category_id: '' })}>
                <option value="">Tất cả loại</option>
                <option value="bicycle">Xe đạp</option>
                <option value="accessory">Phụ kiện</option>
              </select>
            </label>
            <label>Danh mục
              <select value={category} onChange={e => change({ category_id: e.target.value })}>
                <option value="">Tất cả danh mục</option>
                {options?.categories?.filter(c => !type || c.type === type).map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
          </div>
        )}
        <form inert={filterLock} onSubmit={e => {
          e.preventDefault();
          change({ search: draft.trim() });
        }}>
          <label className="report-search">Tìm kiếm
            <input type="search" name="keyword" value={draft} maxLength={100} placeholder={placeholder}
              onChange={e => {
                setDraft(e.target.value);
                if (!e.target.value && search) change({ search: '' });
              }} />
          </label>
          {!showingStock && <label>Phương thức
            <select value={method} onChange={e => change({ method: e.target.value })}>
              <option value="">Tất cả</option><option value="cod">COD</option><option value="stripe">Stripe</option>
            </select>
          </label>}
          {(showingStock || showingPayments) && <label>Trạng thái
            <select value={status} onChange={e => change({ status: e.target.value })}>
              <option value="">Tất cả</option>
              {Object.entries(statuses).map(([id, item]) => <option key={id} value={id}>{item.label}</option>)}
            </select>
          </label>}
          <button type="submit" className="admin-btn admin-btn--primary">Tìm</button>
          <button type="button" className="admin-btn admin-btn--secondary" onClick={() => {
            setDraft('');
            setExportError('');
            setParams({ tab });
          }}>Xóa lọc</button>
        </form>
        {draft.trim() !== search && <p>Nhấn Tìm để áp dụng từ khóa trước khi xuất báo cáo.</p>}
        <p className="report-description">
          <span>{descriptions[displayedTab]}{!showingStock && ' Giờ Việt Nam (UTC+7).'}</span>
          {loading && data && <span role="status">Đang cập nhật… Bảng hiện tại là {tabs[displayedTab]}.</span>}
        </p>
      </section>
      {filterError ? <p role="alert">{filterError} Vui lòng sửa bộ lọc hoặc bấm “Xóa lọc”.</p>
        : current?.error ? <p role="alert">{current.error} <button onClick={reload}>Thử lại</button></p>
        : !data ? <p role="status">Đang tải báo cáo…</p>
        : (
          <div className="report-content" aria-busy={loading} inert={loading ? '' : undefined}>
            {displayedTab === 'revenue' && <RevenueSummary {...data} total={data.meta.total} onDay={day => change({ from: day, to: day })} />}
            {displayedTab === 'orders' && (
              <div className="report-counts" role="group" aria-label="Số đơn theo trạng thái">
                {Object.entries({ '': { label: 'Tất cả' }, ...ORDER_STATUS_META }).map(([id, item]) => (
                  <button key={id} aria-pressed={(result.filters.status || '') === id} onClick={() => change({ status: id })}>
                    <span>{item.label}</span>
                    <strong>{id ? counts[id] ?? 0 : Object.values(counts).reduce((sum, n) => sum + Number(n), 0)}</strong>
                  </button>
                ))}
              </div>
            )}
            <section className="report-results">
              <h2>{displayedTab === 'revenue' ? 'Đơn đã thu tiền' : displayedTab === 'orders' ? 'Đơn trong kỳ' : tabs[displayedTab]} ({data.meta.total})
                {showingStock && <span> · Tổng số lượng {data.summary.units}</span>}
              </h2>
              {data.data.length ? (
                <>
                  <ReportTable tab={displayedTab} rows={data.data} fromSearch={fromSearch} />
                  <AdminPagination currentPage={data.meta.current_page} lastPage={data.meta.last_page}
                    total={data.meta.total} from={data.meta.from} to={data.meta.to}
                    itemLabel={showingStock ? 'biến thể' : showingPayments ? 'giao dịch' : 'đơn hàng'}
                    disabled={loading}
                    onPageChange={number => change({ page: number })} />
                </>
              ) : <p>Không có dữ liệu phù hợp. Hãy thử thay đổi bộ lọc.</p>}
            </section>
          </div>
        )}
    </section>
  );
}
