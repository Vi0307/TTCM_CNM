// Trang giữ chỗ tạm thời cho các mục quản trị chưa xây dựng, giúp bấm thử điều hướng /admin/* luôn có tiêu đề rõ ràng.
import { Link } from 'react-router-dom';
import AdminPageHeader from '../../components/admin/AdminPageHeader.jsx';

function AdminPlaceholderPage({
  title,
  subtitle = 'Trang đang chờ xây dựng',
  description = 'Nội dung trang này sẽ được hoàn thiện ở các bước tiếp theo.',
  showBackHome = false,
}) {
  return (
    <section>
      <AdminPageHeader title={title} subtitle={subtitle} />
      <div className="admin-placeholder-box">
        <h2 className="admin-placeholder-box__title">{title}</h2>
        <p className="admin-placeholder-box__desc">{description}</p>
        {showBackHome && (
          <Link to="/admin" className="admin-placeholder-box__link">
            Quay về Tổng quan
          </Link>
        )}
      </div>
    </section>
  );
}

export default AdminPlaceholderPage;
