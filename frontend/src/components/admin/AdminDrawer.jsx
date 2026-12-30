// Panel trượt từ cạnh phải dùng chung cho các biểu mẫu thêm/sửa trong trang quản trị.
// Hỗ trợ đóng bằng nút X, phím Esc, bấm nền mờ; tự động đặt focus khi mở và trả focus về nút kích hoạt khi đóng.

import { useEffect, useId, useLayoutEffect, useRef } from 'react';
import './admin-ui.css';

function AdminDrawer({
  open,
  title,
  width,
  initialFocus = 'input',
  headerBadge = null,
  headerInfo = null,
  fallbackFocusRef,
  headerActions = null,
  closeAriaLabel = 'Đóng bảng nhập liệu',
  isBusy = false,
  suspendEsc = false,
  onRequestClose,
  footer,
  children,
}) {
  const titleId = useId();
  const bodyRef = useRef(null);
  const closeButtonRef = useRef(null);
  const drawerRef = useRef(null);

  // Đặt bàn phím vào bảng ngay khi mở. Nếu đơn đã rời bộ lọc, trả về ô tìm kiếm.
  useLayoutEffect(() => {
    if (!open) return;
    const trigger = document.activeElement;
    const firstInput = initialFocus === 'input' && bodyRef.current?.querySelector(
      'input:not([type="hidden"]):not([type="file"]):enabled, select:enabled, textarea:enabled'
    );
    (firstInput || closeButtonRef.current)?.focus({ preventScroll: true });

    return () => {
      const target = trigger?.isConnected && trigger !== document.body
        ? trigger
        : fallbackFocusRef?.current;
      target?.focus();
    };
  }, [open, initialFocus, fallbackFocusRef]);

  // Lắng nghe phím Esc để đóng drawer (tạm nhường Esc khi đang mở hộp thoại con như "Bỏ thay đổi").
  useEffect(() => {
    if (!open || suspendEsc) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Tab') {
        const drawer = drawerRef.current;
        const controls = [...drawer.querySelectorAll(
          'a[href], button:enabled, input:enabled, select:enabled, textarea:enabled, [tabindex="0"]'
        )].filter((el) => el.tabIndex >= 0 && el.getClientRects().length);
        const first = controls[0];
        const last = controls.at(-1);
        if (!drawer.contains(document.activeElement) ||
            document.activeElement === (event.shiftKey ? first : last)) {
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus();
        }
      }
      if (event.key === 'Escape' && !isBusy) {
        event.preventDefault();
        onRequestClose?.();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, isBusy, suspendEsc, onRequestClose]);

  if (!open) return null;

  return (
    <div
      className="admin-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={() => {
        if (!isBusy) {
          onRequestClose?.();
        }
      }}
    >
      <div
        ref={drawerRef}
        className="admin-drawer"
        style={width ? { '--admin-drawer-width': width } : undefined}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="admin-drawer__header">
          <div className="admin-drawer__title-group">
            <h2 id={titleId} className="admin-drawer__title">
              {title}
            </h2>
            {headerBadge}
          </div>
          <div className="admin-drawer__header-actions">
            {headerActions}
            <button
              ref={closeButtonRef}
              type="button"
              className="admin-drawer__close"
              onClick={onRequestClose}
              disabled={isBusy}
              aria-label={closeAriaLabel}
              title="Đóng (Esc)"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </div>
        </div>

        {headerInfo}
        <div ref={bodyRef} className="admin-drawer__body">
          {children}
        </div>

        {footer && <div className="admin-drawer__footer">{footer}</div>}
      </div>
    </div>
  );
}

export default AdminDrawer;
