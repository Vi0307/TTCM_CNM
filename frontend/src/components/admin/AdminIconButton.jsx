// Nút biểu tượng SVG dùng chung trong bảng quản trị (Sửa, Xóa...), kèm tooltip và nhãn cho trình đọc màn hình.

import './admin-ui.css';

function renderIcon(icon) {
  if (icon === 'edit') {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
      </svg>
    );
  }

  if (icon === 'delete') {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3 6h18" />
        <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
        <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
        <path d="M10 11v6" />
        <path d="M14 11v6" />
      </svg>
    );
  }

  return null;
}

function AdminIconButton({
  icon,
  tooltip,
  ariaLabel,
  variant = 'default',
  disabled = false,
  onClick,
}) {
  return (
    <button
      type="button"
      className={`admin-icon-btn admin-icon-btn--${variant}`}
      aria-label={ariaLabel || tooltip}
      title={tooltip}
      disabled={disabled}
      onClick={onClick}
    >
      {renderIcon(icon)}
      {tooltip && (
        <span className="admin-icon-btn__tooltip" aria-hidden="true">
          {tooltip}
        </span>
      )}
    </button>
  );
}

export default AdminIconButton;
