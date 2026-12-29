// Thanh phân trang dùng chung ở chân bảng AdminTableCard (dùng cho Sản phẩm, Đơn hàng, Người dùng...).

import './admin-ui.css';

function buildPageNumbers(currentPage, lastPage) {
  if (lastPage <= 7) {
    return Array.from({ length: lastPage }, (_, index) => index + 1);
  }

  const pages = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(lastPage - 1, currentPage + 1);

  if (start > 2) pages.push('ellipsis-left');
  for (let p = start; p <= end; p += 1) {
    pages.push(p);
  }
  if (end < lastPage - 1) pages.push('ellipsis-right');
  pages.push(lastPage);

  return pages;
}

function AdminPagination({
  currentPage = 1,
  lastPage = 1,
  total = 0,
  from = null,
  to = null,
  itemLabel = 'mục',
  disabled = false,
  onPageChange,
}) {
  if (total === 0) return null;

  const pages = buildPageNumbers(currentPage, lastPage);

  return (
    <nav className="admin-pagination" aria-label="Phân trang">
      <div className="admin-pagination__info">
        {from !== null && to !== null
          ? `Hiển thị ${from}–${to} trên tổng ${total} ${itemLabel}`
          : `Tổng ${total} ${itemLabel}`}
      </div>

      {lastPage > 1 && (
        <div className="admin-pagination__controls">
          <button
            type="button"
            className="admin-pagination__btn"
            disabled={disabled || currentPage <= 1}
            onClick={() => onPageChange?.(currentPage - 1)}
          >
            Trước
          </button>

          {pages.map((item) =>
            typeof item === 'string' ? (
              <span key={item} className="admin-pagination__ellipsis">
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                className={`admin-pagination__btn ${
                  item === currentPage ? 'admin-pagination__btn--active' : ''
                }`}
                aria-current={item === currentPage ? 'page' : undefined}
                disabled={disabled}
                onClick={() => onPageChange?.(item)}
              >
                {item}
              </button>
            )
          )}

          <button
            type="button"
            className="admin-pagination__btn"
            disabled={disabled || currentPage >= lastPage}
            onClick={() => onPageChange?.(currentPage + 1)}
          >
            Sau
          </button>
        </div>
      )}
    </nav>
  );
}

export default AdminPagination;
