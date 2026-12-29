// Khai báo toàn bộ đường dẫn (route) của ứng dụng: trang bán hàng (/) và khu vực quản trị (/admin/*).
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import AdminLayout from '../layouts/AdminLayout.jsx';
import UserLayout from '../layouts/UserLayout.jsx';
import AdminPlaceholderPage from '../pages/admin/AdminPlaceholderPage.jsx';
import CategoriesBrandsPage from '../pages/admin/CategoriesBrandsPage.jsx';
import HomePage from '../pages/user/HomePage.jsx';
import ProductFormPage from '../pages/admin/ProductFormPage.jsx';
import ProductsPage from '../pages/admin/ProductsPage.jsx';

function UserPlaceholderPage({ title, description }) {
  return (
    <section style={{ padding: '48px 0' }}>
      <div className="shop-container">
        <h1 style={{ margin: '0 0 10px', fontSize: '1.75rem', fontWeight: 800 }}>
          {title}
        </h1>
        <p style={{ margin: '0 0 20px', color: '#566273' }}>{description}</p>
        <Link
          to="/"
          style={{
            color: '#1440e0',
            fontWeight: 700,
            textDecoration: 'underline',
          }}
        >
          Quay lại trang chủ
        </Link>
      </div>
    </section>
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route element={<UserLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route
          path="/products"
          element={
            <UserPlaceholderPage
              title="Danh sách xe đạp"
              description="Trang danh sách và lọc sản phẩm xe đạp sẽ được kết nối API ở bước tiếp theo."
            />
          }
        />
        <Route
          path="/accessories"
          element={
            <UserPlaceholderPage
              title="Phụ tùng xe đạp"
              description="Trang danh sách phụ tùng (bộ khung, bộ phanh, bộ truyền động, ghi đông...) đang được hoàn thiện."
            />
          }
        />
        <Route
          path="/orders"
          element={
            <UserPlaceholderPage
              title="Đơn hàng của tôi"
              description="Trang theo dõi trạng thái đơn hàng và lịch sử mua hàng đang được hoàn thiện."
            />
          }
        />
        <Route
          path="/cart"
          element={
            <UserPlaceholderPage
              title="Giỏ hàng"
              description="Trang giỏ hàng và thanh toán Stripe đang được hoàn thiện."
            />
          }
        />
        <Route
          path="/login"
          element={
            <UserPlaceholderPage
              title="Đăng nhập"
              description="Trang đăng nhập tài khoản đang được hoàn thiện."
            />
          }
        />
        <Route
          path="/register"
          element={
            <UserPlaceholderPage
              title="Đăng ký"
              description="Trang đăng ký tài khoản mới đang được hoàn thiện."
            />
          }
        />
      </Route>

      {/* Route lồng nhau giúp giữ cố định khung AdminLayout (sidebar) khi chuyển giữa các trang con */}
      <Route path="/admin" element={<AdminLayout />}>
        <Route
          index
          element={
            <AdminPlaceholderPage
              title="Tổng quan"
              subtitle="Kế hoạch ngày 02/01"
              description="Trang thống kê doanh thu, đơn hàng theo trạng thái và biến thể sắp hết hàng sẽ được làm ở bước tiếp theo."
            />
          }
        />
        <Route path="products" element={<ProductsPage />} />
        <Route path="products/new" element={<ProductFormPage />} />
        <Route path="products/:id/edit" element={<ProductFormPage />} />
        <Route path="categories-brands" element={<CategoriesBrandsPage />} />
        {/* Chuyển hướng đường dẫn ngắn về trang gộp Danh mục và hãng theo thiết kế Figma */}
        <Route
          path="categories"
          element={<Navigate to="/admin/categories-brands" replace />}
        />
        <Route
          path="brands"
          element={<Navigate to="/admin/categories-brands" replace />}
        />
        <Route
          path="orders"
          element={
            <AdminPlaceholderPage
              title="Đơn hàng"
              subtitle="Kế hoạch ngày 31/12"
              description="Trang danh sách đơn hàng, chi tiết đơn, đổi trạng thái và hủy đơn sẽ được làm ở bước tiếp theo."
            />
          }
        />
        <Route
          path="payments"
          element={
            <AdminPlaceholderPage
              title="Thanh toán"
              subtitle="Hướng phát triển"
              description="Lịch sử thanh toán sẽ hiển thị trong chi tiết đơn hàng; chức năng hoàn tiền nằm trong hướng phát triển."
            />
          }
        />
        <Route
          path="users"
          element={
            <AdminPlaceholderPage
              title="Người dùng"
              subtitle="Kế hoạch ngày 01/01"
              description="Trang quản lý danh sách người dùng và khóa/mở khóa tài khoản sẽ được làm ở bước tiếp theo."
            />
          }
        />
        <Route
          path="reviews"
          element={
            <AdminPlaceholderPage
              title="Đánh giá"
              subtitle="Kế hoạch ngày 01/01"
              description="Trang lọc và ẩn/hiện đánh giá sản phẩm sẽ được làm ở bước tiếp theo."
            />
          }
        />
        <Route
          path="banners"
          element={
            <AdminPlaceholderPage
              title="Banner"
              subtitle="Chức năng phụ (01/01)"
              description="Trang quản lý banner trang chủ sẽ được làm sau các chức năng chính."
            />
          }
        />
        <Route
          path="documents"
          element={
            <AdminPlaceholderPage
              title="Tài liệu chatbot"
              subtitle="Phúc phụ trách"
              description="Khu vực tải và quản lý tài liệu cho chatbot AI (pages/admin/documents) do Phúc phụ trách."
            />
          }
        />
        <Route
          path="conversations"
          element={
            <AdminPlaceholderPage
              title="Hội thoại chatbot"
              subtitle="Chức năng phụ (02/01)"
              description="Trang xem danh sách và nội dung hội thoại chatbot sẽ được làm sau các chức năng chính."
            />
          }
        />
        {/* Bắt các đường dẫn /admin/* không tồn tại để hiện trang 404 ngay trong khung admin */}
        <Route
          path="*"
          element={
            <AdminPlaceholderPage
              title="Không tìm thấy trang"
              subtitle="Lỗi 404"
              description="Đường dẫn quản trị bạn vừa truy cập không tồn tại."
              showBackHome
            />
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default AppRoutes;
