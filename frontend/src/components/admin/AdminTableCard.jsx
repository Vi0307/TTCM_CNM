// Khung thẻ bảng dùng chung cho các trang quản trị: gồm thanh công cụ tìm kiếm/lọc, bảng dữ liệu và trạng thái tải/rỗng.

import './admin-ui.css';

function AdminTableCard({
  toolbar,
  meta,
  loading = false,
  refreshing = false,
  loadingText = 'Đang tải dữ liệu...',
  isEmpty = false,
  emptyTitle = 'Chưa có dữ liệu',
  emptyDescription = '',
  emptyAction = null,
  children,
}) {
  return (
    <div className="admin-table-card">
      {(toolbar || meta) && (
        <div className="admin-table-card__toolbar">
          <div className="admin-table-card__filters">{toolbar}</div>
          {meta && <div className="admin-table-card__meta" role={refreshing ? 'status' : undefined}>{meta}</div>}
        </div>
      )}

      <div className="admin-table-card__body" aria-busy={refreshing} inert={refreshing ? '' : undefined}>
        {loading ? (
          <div className="admin-table-state">
            <p className="admin-table-state__desc">{loadingText}</p>
          </div>
        ) : isEmpty ? (
          <div className="admin-table-state">
            <p className="admin-table-state__title">{emptyTitle}</p>
            {emptyDescription && (
              <p className="admin-table-state__desc">{emptyDescription}</p>
            )}
            {emptyAction && (
              <div className="admin-table-state__action">{emptyAction}</div>
            )}
          </div>
        ) : (
          children
        )}
      </div>
    </div>
  );
}

export default AdminTableCard;
