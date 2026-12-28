// Hộp thoại xác nhận dùng chung trước khi xóa bản ghi trong trang quản trị (thay cho window.confirm mặc định).

function ConfirmDeleteModal({
  open,
  title,
  message,
  warning,
  confirmLabel = 'Xóa',
  isDeleting = false,
  onCancel,
  onConfirm,
}) {
  if (!open) return null;

  return (
    <div
      className="admin-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-confirm-delete-title"
      onClick={isDeleting ? undefined : onCancel}
    >
      <div
        className="admin-modal"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="admin-confirm-delete-title" className="admin-modal__title">
          {title}
        </h2>
        <p className="admin-modal__message">{message}</p>
        {warning && <p className="admin-modal__warning">{warning}</p>}

        <div className="admin-modal__actions">
          <button
            type="button"
            className="admin-btn admin-btn--secondary"
            onClick={onCancel}
            disabled={isDeleting}
          >
            Hủy
          </button>
          <button
            type="button"
            className="admin-btn admin-btn--danger"
            onClick={onConfirm}
            disabled={isDeleting}
          >
            {isDeleting ? 'Đang xóa...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export default ConfirmDeleteModal;
