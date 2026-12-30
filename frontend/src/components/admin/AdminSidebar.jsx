// Thanh menu bên trái của khu vực quản trị, khớp thứ tự 10 mục và 2 liên kết dưới cùng theo Figma (node 1:5736).
import { Link, NavLink } from 'react-router-dom';

const ADMIN_MENU_ITEMS = [
  // end: true để mục "Tổng quan" chỉ sáng khi đúng /admin, không sáng nhầm ở các trang con /admin/*
  { label: 'Tổng quan', to: '/admin', end: true },
  { label: 'Sản phẩm', to: '/admin/products' },
  { label: 'Danh mục và hãng', to: '/admin/categories-brands' },
  { label: 'Đơn hàng', to: '/admin/orders' },
  { label: 'Thanh toán', to: '/admin/payments' },
  { label: 'Người dùng', to: '/admin/users' },
  { label: 'Đánh giá', to: '/admin/reviews' },
  { label: 'Banner', to: '/admin/banners' },
  { label: 'Tài liệu chatbot', to: '/admin/documents' },
  { label: 'Hội thoại chatbot', to: '/admin/conversations' },
];

function AdminSidebar({
  isOpen = false,
  onNavigate,
  onLogout,
  isLoggingOut = false,
}) {
  return (
    <aside
      className={`admin-sidebar ${isOpen ? 'admin-sidebar--open' : ''}`}
      aria-label="Menu quản trị"
    >
      <div className="admin-sidebar__brand">
        <p className="admin-sidebar__title">Shop Xe Đạp</p>
        <p className="admin-sidebar__subtitle">Quản trị</p>
      </div>

      <nav className="admin-sidebar__nav">
        {ADMIN_MENU_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              `admin-sidebar__link ${
                isActive ? 'admin-sidebar__link--active' : ''
              }`
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className="admin-sidebar__footer">
        <Link
          to="/"
          onClick={onNavigate}
          className="admin-sidebar__footer-link"
        >
          Xem trang bán hàng
        </Link>
        <button
          type="button"
          onClick={onLogout}
          disabled={isLoggingOut}
          className="admin-sidebar__footer-link"
        >
          {isLoggingOut ? 'Đang đăng xuất...' : 'Đăng xuất'}
        </button>
      </div>
    </aside>
  );
}

export default AdminSidebar;
