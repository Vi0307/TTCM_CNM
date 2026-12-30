// Khung giao diện dùng chung cho mọi trang quản trị: gồm sidebar bên trái, thanh menu mobile và vùng nội dung chính.
import { useState } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import AdminSidebar from '../components/admin/AdminSidebar.jsx';
import useAuthStore from '../stores/useAuthStore.js';
import './AdminLayout.css';

function AdminLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const logout = useAuthStore((state) => state.logout);
  const navigate = useNavigate();

  const handleCloseSidebar = () => {
    setSidebarOpen(false);
  };

  // Gọi logout của useAuthStore (hủy token ở backend + xóa auth_token trong localStorage) rồi đưa về /login.
  const handleLogoutClick = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    setSidebarOpen(false);
    try {
      await logout();
    } finally {
      setLoggingOut(false);
      navigate('/login', { replace: true });
    }
  };

  return (
    <div className="admin-shell">
      <header className="admin-mobile-bar">
        <span className="admin-mobile-bar__brand">Shop Xe Đạp · Quản trị</span>
        <button
          type="button"
          className="admin-mobile-bar__toggle"
          onClick={() => setSidebarOpen((prev) => !prev)}
          aria-expanded={sidebarOpen}
          aria-label="Mở menu quản trị"
        >
          {sidebarOpen ? 'Đóng' : 'Menu'}
        </button>
      </header>

      <div
        className={`admin-sidebar-backdrop ${
          sidebarOpen ? 'admin-sidebar-backdrop--open' : ''
        }`}
        onClick={handleCloseSidebar}
        aria-hidden="true"
      />

      <AdminSidebar
        isOpen={sidebarOpen}
        onNavigate={handleCloseSidebar}
        onLogout={handleLogoutClick}
        isLoggingOut={loggingOut}
      />

      <main className="admin-main">
        <div className="admin-main__inner">
          {/* <Outlet /> tự động hiển thị trang con tương ứng với đường dẫn /admin/* hiện tại */}
          <Outlet />
        </div>
      </main>
    </div>
  );
}

export default AdminLayout;
