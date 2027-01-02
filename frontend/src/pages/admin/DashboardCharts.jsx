// Biểu đồ Tổng quan. Mọi giá trị và ngày đều lấy từ cùng phản hồi của API.
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatOrderVnd, ORDER_STATUS_META } from '../../components/admin/orderHelpers.js';

const colors = {
  pending: '#b45309', confirmed: '#1e40af', shipping: '#0284c7',
  completed: '#174d34', cancelled: '#64748b', cod: '#1440e0', stripe: '#174d34',
};

export function share(value, total) {
  if (!total || !value) return '0%';
  const percent = value * 100 / total;
  if (percent < 0.1) return '<0,1%';
  return `${percent.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`;
}

function EmptyChart({ children }) {
  return <div className="dash-empty"><p className="dash-empty__title">{children}</p></div>;
}

function compactMoney(n, digits = 1) {
  const short = divisor => (n / divisor).toLocaleString('vi-VN', { maximumFractionDigits: digits });
  if (n >= 1e9) return `${short(1e9)} tỷ ₫`;
  if (n >= 1e6) return `${short(1e6)} tr ₫`;
  if (n >= 1000) return `${short(1000)}k ₫`;
  return formatOrderVnd(Math.round(n));
}

// API đã trả đủ ngày Việt Nam, kể cả ngày trống. Chỉ cộng các ngày thực sự thuộc kỳ.
function groupWeeks(days, orders) {
  const weeks = [];
  for (const row of days) {
    // Đọc thứ của ngày YYYY-MM-DD bằng UTC để múi giờ máy không làm lệch thứ Hai.
    if (!weeks.length || new Date(row.day).getUTCDay() === 1) {
      weeks.push({ ...row, end: row.day });
      continue;
    }

    const week = weeks[weeks.length - 1];
    week.end = row.day;
    if (orders) {
      week.active += row.active;
      week.cancelled += row.cancelled;
    } else {
      week.amount += row.amount;
      week.orders_count += row.orders_count;
    }
  }
  return weeks;
}

function showLabel(i, count, limit) {
  const step = Math.ceil(count / limit);
  return i === 0 || i === count - 1 || (i % step === 0 && count - 1 - i >= step);
}

const date = iso => iso.split('-').reverse().join('/');
const range = row => row.end ? `${date(row.day)} – ${date(row.end)}` : date(row.day);

function PeriodChart({ days, total, query, orders = false }) {
  const weekly = days.length > 31;
  const series = weekly ? groupWeeks(days, orders) : days;
  const [index, setIndex] = useState(series.length - 1);
  const columns = useRef(null);
  const title = `${orders ? 'Đơn đặt' : 'Doanh thu'} theo ${weekly ? 'tuần' : 'ngày'}`;
  const base = orders ? '/admin/orders?status=all&' : '/admin/reports?tab=revenue&';
  const value = row => orders ? row.active + row.cancelled : row.amount;
  const max = Math.max(...series.map(value), 1);
  const unit = orders ? 1 : 10 ** Math.max(0, Math.floor(Math.log10(max)) - 1);
  const steps = orders ? Math.min(4, max) : 4;
  const ceiling = Math.ceil(max / (steps * unit)) * steps * unit;
  const current = series[index];
  const cancelled = orders ? series.reduce((sum, row) => sum + row.cancelled, 0) : 0;
  const detail = row => orders
    ? `${value(row)} đơn · ${row.active} hiệu lực · ${row.cancelled} hủy`
    : `${formatOrderVnd(row.amount)} · ${row.orders_count} đơn`;

  function selectColumn(next, focus = false) {
    const column = columns.current.children[next];
    if (!column) return;
    setIndex(next);
    if (focus) column.focus({ preventScroll: true });
  }

  return (
    <section className="dash-card dash-daily">
      <div className="dash-card__header">
        <h2 className="dash-card__title">{title}</h2>
        <Link className="dash-card__link" to={base + query}>{orders ? 'Xem đơn hàng' : 'Xem báo cáo'} →</Link>
      </div>
      <div className="dash-card__body">
        {!total ? <EmptyChart>{orders ? 'Chưa có đơn hàng trong kỳ' : 'Chưa có doanh thu trong kỳ này'}</EmptyChart> : (
          <>
            <div className="dash-day-info">
              <button type="button" aria-label={weekly ? 'Tuần trước' : 'Ngày trước'} disabled={index === 0} onClick={() => selectColumn(index - 1)}>‹</button>
              <div aria-live="polite">
                <strong>{range(current)} · {share(value(current), total)} của kỳ</strong>
                <span>{detail(current)}</span>
              </div>
              <button type="button" aria-label={weekly ? 'Tuần sau' : 'Ngày sau'} disabled={index === series.length - 1} onClick={() => selectColumn(index + 1)}>›</button>
            </div>
            <div className="dash-plot">
              <div className="dash-ticks" aria-hidden="true">
                {Array.from({ length: steps + 1 }, (_, i) => {
                  const tick = (steps - i) * ceiling / steps;
                  return <span key={i}>{orders ? tick : compactMoney(tick)}</span>;
                })}
              </div>
              <div className="dash-columns" role="group" aria-label={title} ref={columns}
                style={{ '--days': series.length, '--step': `${100 / steps}%` }}>
                {series.map((row, i) => (
                  <Link key={row.day} className="dash-day" tabIndex={i === index ? 0 : -1}
                    to={`${base}from=${row.day}&to=${row.end ?? row.day}`}
                    aria-label={`${range(row)}, ${detail(row)}, ${share(value(row), total)} của kỳ`}
                    aria-current={i === index ? 'true' : undefined}
                    onPointerEnter={e => { if (e.pointerType === 'mouse') setIndex(i); }}
                    onFocus={() => setIndex(i)}
                    onKeyDown={e => {
                      const targets = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: series.length - 1 };
                      if (Object.hasOwn(targets, e.key)) {
                        e.preventDefault();
                        selectColumn(targets[e.key], true);
                      }
                    }}
                  >
                    <span className="dash-column" aria-hidden="true">
                      {value(row) === 0 && <span className="dash-zero" />}
                      {orders && row.cancelled > 0 && <span className="dash-cancelled" style={{ height: `${100 * row.cancelled / ceiling}%` }} />}
                      {(orders ? row.active : row.amount) > 0 && (
                        <span className="dash-effective" style={{ height: `${100 * (orders ? row.active : row.amount) / ceiling}%` }} />
                      )}
                    </span>
                    {showLabel(i, series.length, 9) && (
                      <span aria-hidden="true" className="dash-day-label dash-day-label--wide">{date(row.day).slice(0, 5)}</span>
                    )}
                    {showLabel(i, series.length, 5) && (
                      <span aria-hidden="true" className="dash-day-label dash-day-label--narrow">{date(row.day).slice(0, 5)}</span>
                    )}
                  </Link>
                ))}
              </div>
            </div>
            <div className="dash-key">
              {orders ? <>
                <span><i className="dash-effective" />Hiệu lực {total - cancelled} · {share(total - cancelled, total)}</span>
                <span><i className="dash-cancelled" />Đã hủy {cancelled} · {share(cancelled, total)}</span>
              </> : <>
                <span><i className="dash-effective" />Tổng kỳ: {formatOrderVnd(total)}</span>
                {days.some(row => row.amount === 0) && <span><i className="dash-zero" />Ngày {formatOrderVnd(0)}</span>}
              </>}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

// Mỗi phần có cùng số thứ tự với chú thích. Liên kết trong chú thích cũng dùng được bằng bàn phím.
function Distribution({ title, items, total, revenueLink, children }) {
  const money = Boolean(revenueLink);
  const [selected, setSelected] = useState(null);
  const active = items[selected];
  const format = n => money ? formatOrderVnd(n) : `${n} đơn`;
  let start = 0;

  return (
    <section className="dash-card">
      <div className="dash-card__header">
        <h2 className="dash-card__title">{title}</h2>
        {children}
      </div>
      <div className="dash-card__body">
        {!total ? <EmptyChart>{money ? 'Chưa có doanh thu trong kỳ này' : 'Chưa có đơn hàng trong kỳ'}</EmptyChart> : (
          <>
            <div className="dash-ring" onMouseLeave={() => setSelected(null)}>
              <svg viewBox="0 0 160 160" aria-hidden="true">
                {items.map(({ key, amount }, i) => {
                  if (!amount) return null;
                  const size = amount * 100 / total;
                  const angle = start * 3.6 - 90;
                  const middle = (angle + size * 1.8) * Math.PI / 180;
                  start += size;
                  return (
                    <g key={key} onPointerEnter={() => setSelected(i)} onClick={() => setSelected(i)}>
                      <circle cx="80" cy="80" r="61" fill="none" stroke={colors[key]}
                        strokeWidth={i === selected ? 34 : 28} pathLength="100"
                        strokeDasharray={`${size} 100`} transform={`rotate(${angle} 80 80)`} />
                      {size >= 6 && <text x={80 + Math.cos(middle) * 61} y={80 + Math.sin(middle) * 61}>{i + 1}</text>}
                    </g>
                  );
                })}
              </svg>
              <div className="dash-ring-center" aria-live="polite">
                <strong className={money && !active ? 'dash-ring-amount' : undefined}>
                  {active ? share(active.amount, total) : money ? compactMoney(total, 2) : total}
                </strong>
                <span>{active?.label || (money ? 'Doanh thu' : 'Tổng đơn')}</span>
              </div>
            </div>
            <div className="dash-breakdown" onMouseLeave={() => setSelected(null)}>
              {items.map((item, i) => (
                <Link key={item.key} to={item.href} className={selected === i ? 'is-selected' : ''}
                  onFocus={() => setSelected(i)} onBlur={() => setSelected(null)} onMouseEnter={() => setSelected(i)}>
                  <span className="dash-number" style={{ background: colors[item.key] }}>{i + 1}</span>
                  <span>{item.label}{money && <small>{item.count} đơn đã thu</small>}</span>
                  <strong>{format(item.amount)}</strong>
                  <span>{share(item.amount, total)}</span>
                </Link>
              ))}
            </div>
            {money && (
              <Link className="dash-card__link dash-revenue-link" to={revenueLink}>
                Chi tiết doanh thu →
              </Link>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function CategoryChart({ rows, total }) {
  const [selected, setSelected] = useState(null);
  const item = rows[selected];
  return (
    <section className="dash-card">
      <div className="dash-card__header">
        <h2 className="dash-card__title">Số lượng bán theo danh mục</h2>
      </div>
      <div className="dash-card__body">
        {!total ? <EmptyChart>Chưa có sản phẩm bán ra trong kỳ</EmptyChart> : <>
          <div className="dash-category-info" aria-live="polite">
            {item ? `${item.name} · ${item.quantity_sold} trên ${total} sản phẩm` : `Tổng cộng ${total} sản phẩm đã bán`}
          </div>
          <div className="dash-categories" onMouseLeave={() => setSelected(null)}>
            {rows.map(({ name, quantity_sold: count }, i) => (
              <button type="button" key={i} className={selected === i ? 'is-selected' : ''}
                onMouseEnter={() => setSelected(i)} onFocus={() => setSelected(i)}
                onBlur={() => setSelected(null)} onClick={() => setSelected(i)}>
                <span>{name}</span><strong>{count} · {share(count, total)}</strong>
                <span className="dash-track" aria-hidden="true"><i style={{ width: `${100 * count / total}%` }} /></span>
              </button>
            ))}
          </div>
        </>}
      </div>
    </section>
  );
}

export default function DashboardCharts({ data, query, soldTotal }) {
  const { revenue_series, orders_series, orders_by_status, revenue_by_method, kpis } = data;
  const orders = `/admin/orders?${query}&status=`;
  const revenue = `/admin/reports?tab=revenue&${query}`;
  const statuses = Object.entries(orders_by_status).map(([key, amount]) => ({
    key, label: ORDER_STATUS_META[key].label, amount, href: orders + key,
  }));
  const methods = ['cod', 'stripe'].map(key => ({
    key, label: key === 'cod' ? 'COD' : 'Stripe', amount: revenue_by_method[key].amount,
    count: revenue_by_method[key].orders_count, href: `${revenue}&method=${key}`,
  }));

  return (
    <>
      <div className="dash-row-analytics">
        <PeriodChart days={revenue_series} total={kpis.revenue.total} query={query} />
        <PeriodChart orders days={orders_series} total={kpis.orders_in_period} query={query} />
      </div>
      <div className="dash-row-breakdown">
        <Distribution title="Đơn theo trạng thái" items={statuses} total={kpis.orders_in_period}>
          <Link className="dash-card__link" to={orders + 'all'}>Xem tất cả →</Link>
        </Distribution>
        <Distribution title="COD so với Stripe" items={methods} total={kpis.revenue.total} revenueLink={revenue}>
          <Link className="dash-card__link" to={`/admin/reports?tab=payments&${query}`}>Xem giao dịch →</Link>
        </Distribution>
        <CategoryChart rows={data.sales_by_category} total={soldTotal} />
      </div>
    </>
  );
}
