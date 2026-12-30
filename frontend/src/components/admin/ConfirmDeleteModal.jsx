// Hộp thoại xác nhận dùng chung trong trang quản trị: hỗ trợ xác nhận xóa, giải thích không thể xóa và xác nhận bỏ thay đổi đang nhập dở.

import { useEffect, useId, useLayoutEffect, useRef } from 'react';
import './admin-ui.css';

function ConfirmDeleteModal({
  open,
  title,
  message,
  warning,
  cancelLabel = 'Hủy',
  confirmLabel = 'Xóa',
  confirmBusyLabel = 'Đang xử lý...',
  confirmVariant = 'danger',
  hideConfirm = false,
  isDeleting = false,
  onCancel,
  onConfirm,
}) {
  const titleId = useId();
  const cancelRef = useRef(null);
  const confirmRef = useRef(null);

  // Chọn hành động an toàn trước, tránh nhấn Enter xác nhận ngoài ý muốn.
  useLayoutEffect(() => {
    if (!open) return;
    const trigger = document.activeElement;
    cancelRef.current?.focus();
    return () => {
      if (trigger?.isConnected) trigger.focus();
    };
  }, [open]);

  // Cho phép nhấn phím Esc để đóng hộp thoại khi không đang xử lý API.
  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Tab') {
        event.preventDefault();
        const next = document.activeElement === cancelRef.current && confirmRef.current
          ? confirmRef.current
          : cancelRef.current;
        next?.focus();
      }
      if (event.key === 'Escape' && !isDeleting) {
        event.preventDefault();
        onCancel?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, isDeleting, onCancel]);

  if (!open) return null;

  return (
    <div
      className="admin-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={isDeleting ? undefined : onCancel}
    >
      <div
        className="admin-modal"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id={titleId} className="admin-modal__title">
          {title}
        </h2>
        <p className="admin-modal__message">{message}</p>
        {warning && <p className="admin-modal__warning">{warning}</p>}

        <div className="admin-modal__actions">
          <button
            type="button"
            className="admin-btn admin-btn--secondary"
            ref={cancelRef}
            onClick={onCancel}
            disabled={isDeleting}
          >
            {cancelLabel}
          </button>

          {!hideConfirm && (
            <button
              type="button"
              className={`admin-btn admin-btn--${confirmVariant}`}
              ref={confirmRef}
              onClick={onConfirm}
              disabled={isDeleting}
            >
              {isDeleting ? confirmBusyLabel : confirmLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default ConfirmDeleteModal;
