// Khung giao diện dùng chung cho mọi trang quản trị: gồm sidebar bên trái, thanh menu mobile và vùng nội dung chính.
import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import AdminSidebar from '../components/admin/AdminSidebar.jsx';
import './AdminLayout.css';

function AdminLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notice, setNotice] = useState('');

  const handleCloseSidebar = () => {
    setSidebarOpen(false);
  };

  const handleLogoutClick = () => {
    // TODO: Gọi API đăng xuất và xóa token sau khi Hải hoàn thành phần auth.
    setSidebarOpen(false);
    setNotice(
      'Chức năng đăng xuất sẽ hoạt động sau khi ghép phần đăng nhập của Hải.'
    );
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
      />

      <main className="admin-main">
        <div className="admin-main__inner">
          {notice && (
            <div className="admin-notice" role="status">
              <span>{notice}</span>
              <button
                type="button"
                className="admin-notice__close"
                onClick={() => setNotice('')}
              >
                Đóng
              </button>
            </div>
          )}
          {/* <Outlet /> tự động hiển thị trang con tương ứng với đường dẫn /admin/* hiện tại */}
          <Outlet />
        </div>
      </main>
    </div>
  );
}

export default AdminLayout;
