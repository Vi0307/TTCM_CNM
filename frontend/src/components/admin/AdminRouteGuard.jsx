// Lớp bảo vệ đường dẫn /admin/*: yêu cầu đăng nhập bằng tài khoản admin và không bị đá ra oan khi tải lại trang (F5).
import { useEffect, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import useAuthStore from '../../stores/useAuthStore.js';
import './AdminRouteGuard.css';

function AdminRouteGuard() {
  const location = useLocation();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const logout = useAuthStore((state) => state.logout);
  const [switchingAccount, setSwitchingAccount] = useState(false);

  // Dự phòng trường hợp có token trong store nhưng user chưa được nạp sau khi App đã mount từ trước.
  // Dùng setTimeout(0) để nhường useEffect của App.jsx gọi fetchMe() trước, tránh gọi trùng 2 lần lúc F5.
  useEffect(() => {
    if (!token || user) return undefined;

    const timerId = window.setTimeout(() => {
      const current = useAuthStore.getState();
      if (current.token && !current.user && !current.loading) {
        current.fetchMe();
      }
    }, 0);

    return () => window.clearTimeout(timerId);
  }, [token, user]);

  // 1. Chưa có token: chưa đăng nhập -> chuyển sang /login và ghi nhớ trang admin muốn vào.
  if (!token) {
    const requestedPath = `${location.pathname}${location.search}`;
    return <Navigate to="/login" replace state={{ from: requestedPath }} />;
  }

  // 2. Đã có token nhưng đang chờ /api/auth/me trả thông tin user (ví dụ vừa F5 trang) -> hiển thị trạng thái chờ.
  if (!user) {
    return (
      <div className="admin-guard">
        <div className="admin-guard__card" role="status" aria-live="polite">
          <div className="admin-guard__spinner" aria-hidden="true" />
          <h1 className="admin-guard__title">Đang kiểm tra phiên đăng nhập</h1>
          <p className="admin-guard__desc">
            Vui lòng đợi trong giây lát để xác thực quyền quản trị...
          </p>
        </div>
      </div>
    );
  }

  // 3. Đã đăng nhập nhưng không phải tài khoản admin (hoặc tài khoản đã bị khóa) -> chặn truy cập.
  if (user.role !== 'admin' || user.is_locked) {
    const handleSwitchAccount = async () => {
      if (switchingAccount) return;
      setSwitchingAccount(true);
      try {
        await logout();
      } finally {
        setSwitchingAccount(false);
        navigate('/login', { replace: true });
      }
    };

    return (
      <div className="admin-guard">
        <div className="admin-guard__card admin-guard__card--denied" role="alert">
          <span className="admin-guard__badge">403 · Không có quyền</span>
          <h1 className="admin-guard__title">Không thể truy cập trang quản trị</h1>
          <p className="admin-guard__desc">
            Tài khoản <strong>{user.email}</strong> không có quyền quản trị viên để
            vào khu vực này.
          </p>
          <div className="admin-guard__actions">
            <Link to="/" className="admin-guard__btn admin-guard__btn--primary">
              Về trang bán hàng
            </Link>
            <button
              type="button"
              className="admin-guard__btn admin-guard__btn--secondary"
              onClick={handleSwitchAccount}
              disabled={switchingAccount}
            >
              {switchingAccount ? 'Đang đăng xuất...' : 'Đăng xuất để đổi tài khoản'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 4. Đúng tài khoản admin -> cho phép hiển thị khung AdminLayout và các trang con.
  return <Outlet />;
}

export default AdminRouteGuard;
