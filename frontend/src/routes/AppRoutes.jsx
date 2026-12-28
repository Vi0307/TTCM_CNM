// Khai báo toàn bộ đường dẫn (route) của ứng dụng: trang bán hàng (/) và khu vực quản trị (/admin/*).
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import AdminLayout from '../layouts/AdminLayout.jsx';
import AdminPlaceholderPage from '../pages/admin/AdminPlaceholderPage.jsx';

function StorefrontHomePlaceholder() {
  return (
    <main style={{ padding: '32px', fontFamily: 'Archivo, sans-serif' }}>
      <h1 style={{ margin: '0 0 12px', color: '#121a26' }}>Bicycle Shop</h1>
      <p style={{ margin: '0 0 20px', color: '#566273' }}>
        Trang bán hàng đang được xây dựng.
      </p>
      <Link
        to="/admin"
        style={{ color: '#1440e0', fontWeight: 700, textDecoration: 'underline' }}
      >
        Đi tới trang Quản trị (/admin)
      </Link>
    </main>
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<StorefrontHomePlaceholder />} />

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
        <Route
          path="products"
          element={
            <AdminPlaceholderPage
              title="Sản phẩm"
              subtitle="Kế hoạch ngày 30/12"
              description="Trang quản lý danh sách sản phẩm, ảnh và biến thể size/màu sẽ được làm ở bước tiếp theo."
            />
          }
        />
        <Route
          path="categories-brands"
          element={
            <AdminPlaceholderPage
              title="Danh mục và hãng"
              subtitle="Kế hoạch ngày 28/12"
              description="Trang quản lý danh mục xe đạp/phụ kiện và thương hiệu (kèm logo) sẽ được xây dựng ở bước B3."
            />
          }
        />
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
