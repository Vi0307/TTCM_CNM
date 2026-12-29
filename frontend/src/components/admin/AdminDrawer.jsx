// Panel trượt từ cạnh phải dùng chung cho các biểu mẫu thêm/sửa trong trang quản trị.
// Hỗ trợ đóng bằng nút X, phím Esc, bấm nền mờ; tự động đặt focus khi mở và trả focus về nút kích hoạt khi đóng.

import { useEffect, useId, useRef } from 'react';
import './admin-ui.css';

function AdminDrawer({
  open,
  title,
  isBusy = false,
  suspendEsc = false,
  onRequestClose,
  footer,
  children,
}) {
  const titleId = useId();
  const bodyRef = useRef(null);
  const triggerElementRef = useRef(null);
  const wasOpenRef = useRef(false);

  // Khi mở drawer: lưu nút vừa bấm để trả lại focus lúc đóng, đồng thời focus vào ô nhập đầu tiên trong drawer.
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      triggerElementRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;

      const rafId = requestAnimationFrame(() => {
        // Bỏ qua input file ẩn ở đầu form (ví dụ khối chọn logo) để focus đúng vào ô nhập chữ đầu tiên.
        const firstInput = bodyRef.current?.querySelector(
          'input:not([type="hidden"]):not([type="file"]):not(:disabled), select:not(:disabled), textarea:not(:disabled)'
        );
        if (firstInput instanceof HTMLElement) {
          firstInput.focus();
        }
      });

      wasOpenRef.current = true;
      return () => cancelAnimationFrame(rafId);
    }

    if (!open && wasOpenRef.current) {
      wasOpenRef.current = false;
      const trigger = triggerElementRef.current;
      triggerElementRef.current = null;
      if (trigger && trigger.isConnected) {
        requestAnimationFrame(() => {
          trigger.focus();
        });
      }
    }

    return undefined;
  }, [open]);

  // Lắng nghe phím Esc để đóng drawer (tạm nhường Esc khi đang mở hộp thoại con như "Bỏ thay đổi").
  useEffect(() => {
    if (!open || suspendEsc) return undefined;

    const handleKeyDown = (event) => {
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
        className="admin-drawer"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="admin-drawer__header">
          <h2 id={titleId} className="admin-drawer__title">
            {title}
          </h2>
          <button
            type="button"
            className="admin-drawer__close"
            onClick={onRequestClose}
            disabled={isBusy}
            aria-label="Đóng bảng nhập liệu"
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

        <div ref={bodyRef} className="admin-drawer__body">
          {children}
        </div>

        {footer && <div className="admin-drawer__footer">{footer}</div>}
      </div>
    </div>
  );
}

export default AdminDrawer;
