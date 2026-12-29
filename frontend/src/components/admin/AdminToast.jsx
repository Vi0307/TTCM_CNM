// Thông báo nổi ở góc trên bên phải dùng chung cho các thao tác thêm/sửa/xóa, tự ẩn sau vài giây và không làm dịch bảng.

import { useEffect } from 'react';
import './admin-ui.css';

function AdminToast({
  message,
  type = 'success',
  duration = 4000,
  onClose,
}) {
  useEffect(() => {
    if (!message || !duration) return undefined;
    const timer = setTimeout(() => {
      onClose?.();
    }, duration);
    return () => clearTimeout(timer);
  }, [message, duration, onClose]);

  if (!message) return null;

  return (
    <div
      className={`admin-toast admin-toast--${type}`}
      role={type === 'error' ? 'alert' : 'status'}
      aria-live="polite"
    >
      <span>{message}</span>
      <button
        type="button"
        className="admin-toast__close"
        onClick={onClose}
      >
        Đóng
      </button>
    </div>
  );
}

export default AdminToast;
