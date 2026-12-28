// Thanh tiêu đề dùng chung ở đầu mỗi trang quản trị (tiêu đề lớn, chú thích hoặc nút bên phải và đường kẻ ngang đậm theo Figma 1:3145).
function AdminPageHeader({ title, subtitle, actions }) {
  return (
    <header className="admin-page-header">
      <h1 className="admin-page-header__title">{title}</h1>
      {actions ? (
        <div className="admin-page-header__actions">{actions}</div>
      ) : subtitle ? (
        <p className="admin-page-header__meta">{subtitle}</p>
      ) : null}
    </header>
  );
}

export default AdminPageHeader;
