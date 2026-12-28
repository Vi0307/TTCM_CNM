// Trang quản lý "Danh mục và hãng" của Admin theo Figma node 1:3704:
// gồm 2 tab (Danh mục / Hãng), bảng dữ liệu bên trái, form thêm/sửa bên phải và hộp thoại xác nhận xóa.

import { useEffect, useRef, useState } from 'react';
import {
  createAdminBrand,
  createAdminCategory,
  deleteAdminBrand,
  deleteAdminCategory,
  getAdminBrands,
  getAdminCategories,
  updateAdminBrand,
  updateAdminCategory,
} from '../../api/adminCatalogApi.js';
import { resolveAssetUrl } from '../../api/axiosClient.js';
import ConfirmDeleteModal from '../../components/admin/ConfirmDeleteModal.jsx';
import './CategoriesBrandsPage.css';

const EMPTY_CATEGORY_FORM = {
  name: '',
  slug: '',
  type: 'bicycle',
  is_active: true,
};

const EMPTY_BRAND_FORM = {
  name: '',
  slug: '',
  logoFile: null,
  existingLogo: '',
  removeLogo: false,
};

// Gom thông báo lỗi chung và lỗi từng trường từ phản hồi Axios/Laravel (422, 401, 403, mất kết nối...).
function parseApiError(error, fallbackMessage) {
  if (!error?.response) {
    return {
      message: 'Không thể kết nối tới máy chủ API. Hãy kiểm tra backend đang chạy và cấu hình CORS.',
      fieldErrors: {},
    };
  }

  const { status, data } = error.response;
  const rawErrors = data?.errors || {};
  const fieldErrors = {};

  Object.keys(rawErrors).forEach((key) => {
    const val = rawErrors[key];
    fieldErrors[key] = Array.isArray(val) ? val[0] : String(val);
  });

  if (status === 401) {
    return {
      message: 'Chưa đăng nhập hoặc chưa bật ADMIN_AUTH_BYPASS=true ở backend/.env (chế độ local).',
      fieldErrors,
    };
  }

  if (status === 403) {
    return {
      message: 'Tài khoản hiện tại không có quyền quản trị (403).',
      fieldErrors,
    };
  }

  return {
    message: data?.message || fallbackMessage,
    fieldErrors,
  };
}

function CategoriesBrandsPage() {
  const [activeTab, setActiveTab] = useState('categories');

  // Dữ liệu & trạng thái tải của 2 tab
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [loadingBrands, setLoadingBrands] = useState(false);
  const [brandsLoaded, setBrandsLoaded] = useState(false);

  // Thông báo chung
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Trạng thái form Danh mục
  const [editingCategoryId, setEditingCategoryId] = useState(null);
  const [categoryForm, setCategoryForm] = useState(EMPTY_CATEGORY_FORM);
  const [categoryErrors, setCategoryErrors] = useState({});
  const [submittingCategory, setSubmittingCategory] = useState(false);

  // Trạng thái form Hãng
  const [editingBrandId, setEditingBrandId] = useState(null);
  const [brandForm, setBrandForm] = useState(EMPTY_BRAND_FORM);
  const [brandErrors, setBrandErrors] = useState({});
  const [submittingBrand, setSubmittingBrand] = useState(false);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState('');
  const logoInputRef = useRef(null);

  // Hộp thoại xác nhận xóa
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const fetchCategories = async () => {
    setLoadingCategories(true);
    setErrorMessage('');
    try {
      const list = await getAdminCategories();
      setCategories(list);
    } catch (error) {
      const parsed = parseApiError(error, 'Không thể tải danh sách danh mục.');
      setErrorMessage(parsed.message);
    } finally {
      setLoadingCategories(false);
    }
  };

  const fetchBrands = async () => {
    setLoadingBrands(true);
    setErrorMessage('');
    try {
      const list = await getAdminBrands();
      setBrands(list);
      setBrandsLoaded(true);
    } catch (error) {
      const parsed = parseApiError(error, 'Không thể tải danh sách hãng.');
      setErrorMessage(parsed.message);
    } finally {
      setLoadingBrands(false);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  // Tự ẩn thông báo thành công nổi ở góc sau 4 giây để tránh che giao diện lâu.
  useEffect(() => {
    if (!successMessage) return undefined;
    const timer = setTimeout(() => {
      setSuccessMessage('');
    }, 4000);
    return () => clearTimeout(timer);
  }, [successMessage]);

  // Giải phóng URL tạm của ảnh xem trước mỗi khi đổi file hoặc rời trang để tránh rò rỉ bộ nhớ.
  useEffect(() => {
    if (!brandForm.logoFile) {
      setLogoPreviewUrl('');
      return undefined;
    }

    const objectUrl = URL.createObjectURL(brandForm.logoFile);
    setLogoPreviewUrl(objectUrl);

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [brandForm.logoFile]);

  const handleSwitchTab = (tab) => {
    setActiveTab(tab);
    setErrorMessage('');
    setSuccessMessage('');

    if (tab === 'brands' && !brandsLoaded) {
      fetchBrands();
    }
  };

  // ---------- Xử lý form Danh mục ----------

  const resetCategoryForm = () => {
    setEditingCategoryId(null);
    setCategoryForm(EMPTY_CATEGORY_FORM);
    setCategoryErrors({});
  };

  const handleStartEditCategory = (category) => {
    setEditingCategoryId(category.id);
    setCategoryForm({
      name: category.name || '',
      slug: category.slug || '',
      type: category.type || 'bicycle',
      is_active: Boolean(category.is_active),
    });
    setCategoryErrors({});
    setErrorMessage('');
    setSuccessMessage('');
  };

  const handleSubmitCategory = async (event) => {
    event.preventDefault();
    setCategoryErrors({});
    setErrorMessage('');
    setSuccessMessage('');

    if (!categoryForm.name.trim()) {
      setCategoryErrors({ name: 'Vui lòng nhập tên danh mục.' });
      return;
    }

    setSubmittingCategory(true);
    try {
      const payload = {
        name: categoryForm.name.trim(),
        slug: categoryForm.slug.trim() || null,
        type: categoryForm.type,
        is_active: Boolean(categoryForm.is_active),
      };

      if (editingCategoryId) {
        const result = await updateAdminCategory(editingCategoryId, payload);
        setSuccessMessage(result?.message || 'Cập nhật danh mục thành công.');
      } else {
        const result = await createAdminCategory(payload);
        setSuccessMessage(result?.message || 'Tạo danh mục thành công.');
      }

      resetCategoryForm();
      await fetchCategories();
    } catch (error) {
      const parsed = parseApiError(error, 'Không thể lưu danh mục.');
      setCategoryErrors(parsed.fieldErrors);
      setErrorMessage(parsed.message);
    } finally {
      setSubmittingCategory(false);
    }
  };

  // ---------- Xử lý form Hãng ----------

  const resetBrandForm = () => {
    setEditingBrandId(null);
    setBrandForm(EMPTY_BRAND_FORM);
    setBrandErrors({});
    if (logoInputRef.current) {
      logoInputRef.current.value = '';
    }
  };

  const handleStartEditBrand = (brand) => {
    setEditingBrandId(brand.id);
    setBrandForm({
      name: brand.name || '',
      slug: brand.slug || '',
      logoFile: null,
      existingLogo: brand.logo || '',
      removeLogo: false,
    });
    setBrandErrors({});
    setErrorMessage('');
    setSuccessMessage('');
    if (logoInputRef.current) {
      logoInputRef.current.value = '';
    }
  };

  const handleLogoFileChange = (event) => {
    const file = event.target.files?.[0] || null;
    setBrandErrors((prev) => ({ ...prev, logo: '' }));
    setBrandForm((prev) => ({
      ...prev,
      logoFile: file,
      removeLogo: false,
    }));
  };

  const handleSubmitBrand = async (event) => {
    event.preventDefault();
    setBrandErrors({});
    setErrorMessage('');
    setSuccessMessage('');

    if (!brandForm.name.trim()) {
      setBrandErrors({ name: 'Vui lòng nhập tên hãng.' });
      return;
    }

    setSubmittingBrand(true);
    try {
      const payload = {
        name: brandForm.name.trim(),
        slug: brandForm.slug.trim(),
        logoFile: brandForm.logoFile,
        removeLogo: brandForm.removeLogo,
      };

      if (editingBrandId) {
        const result = await updateAdminBrand(editingBrandId, payload);
        setSuccessMessage(result?.message || 'Cập nhật thương hiệu thành công.');
      } else {
        const result = await createAdminBrand(payload);
        setSuccessMessage(result?.message || 'Tạo thương hiệu thành công.');
      }

      resetBrandForm();
      await fetchBrands();
    } catch (error) {
      const parsed = parseApiError(error, 'Không thể lưu thương hiệu.');
      setBrandErrors(parsed.fieldErrors);
      setErrorMessage(parsed.message);
    } finally {
      setSubmittingBrand(false);
    }
  };

  // ---------- Xử lý xóa có hỏi xác nhận ----------

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;

    setIsDeleting(true);
    setErrorMessage('');
    setSuccessMessage('');

    try {
      if (deleteTarget.kind === 'category') {
        const result = await deleteAdminCategory(deleteTarget.item.id);
        setSuccessMessage(result?.message || 'Xóa danh mục thành công.');
        if (editingCategoryId === deleteTarget.item.id) {
          resetCategoryForm();
        }
        setDeleteTarget(null);
        await fetchCategories();
      } else {
        const result = await deleteAdminBrand(deleteTarget.item.id);
        setSuccessMessage(result?.message || 'Xóa thương hiệu thành công.');
        if (editingBrandId === deleteTarget.item.id) {
          resetBrandForm();
        }
        setDeleteTarget(null);
        await fetchBrands();
      }
    } catch (error) {
      const parsed = parseApiError(error, 'Không thể xóa mục đã chọn.');
      setErrorMessage(parsed.message);
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const displayedLogoPreview =
    logoPreviewUrl ||
    (!brandForm.removeLogo && brandForm.existingLogo
      ? resolveAssetUrl(brandForm.existingLogo)
      : '');

  return (
    <section>
      <h1 className="catalog-page__title">Danh mục và hãng</h1>

      <div className="catalog-tabs" role="tablist" aria-label="Chọn mục quản lý">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'categories'}
          className={`catalog-tabs__btn ${
            activeTab === 'categories' ? 'catalog-tabs__btn--active' : ''
          }`}
          onClick={() => handleSwitchTab('categories')}
        >
          Danh mục
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'brands'}
          className={`catalog-tabs__btn ${
            activeTab === 'brands' ? 'catalog-tabs__btn--active' : ''
          }`}
          onClick={() => handleSwitchTab('brands')}
        >
          Hãng
        </button>
      </div>

      {errorMessage && (
        <div className="catalog-alert catalog-alert--error" role="alert">
          <span>{errorMessage}</span>
          <div className="catalog-alert__actions">
            <button
              type="button"
              className="catalog-alert__btn"
              onClick={activeTab === 'categories' ? fetchCategories : fetchBrands}
            >
              Thử lại
            </button>
            <button
              type="button"
              className="catalog-alert__btn"
              onClick={() => setErrorMessage('')}
            >
              Đóng
            </button>
          </div>
        </div>
      )}

      {successMessage && (
        <div className="catalog-toast" role="status" aria-live="polite">
          <span>{successMessage}</span>
          <button
            type="button"
            className="catalog-toast__close"
            onClick={() => setSuccessMessage('')}
          >
            Đóng
          </button>
        </div>
      )}

      {activeTab === 'categories' ? (
        <div className="catalog-grid">
          <div className="catalog-table-wrap">
            {loadingCategories ? (
              <div className="catalog-state-box">Đang tải danh sách danh mục...</div>
            ) : categories.length === 0 ? (
              <div className="catalog-state-box">
                Chưa có danh mục nào. Hãy thêm danh mục mới ở biểu mẫu bên cạnh.
              </div>
            ) : (
              <table className="catalog-table">
                <thead>
                  <tr>
                    <th>Tên</th>
                    <th>Đường dẫn</th>
                    <th>Loại</th>
                    <th className="catalog-table__num">Sản phẩm</th>
                    <th>Trạng thái</th>
                    <th className="catalog-table__actions" aria-label="Thao tác" />
                  </tr>
                </thead>
                <tbody>
                  {categories.map((category) => (
                    <tr
                      key={category.id}
                      className={
                        editingCategoryId === category.id
                          ? 'catalog-table__row--editing'
                          : ''
                      }
                    >
                      <td className="catalog-table__name">{category.name}</td>
                      <td className="catalog-table__slug">{category.slug}</td>
                      <td>
                        {category.type === 'accessory' ? 'Phụ kiện' : 'Xe đạp'}
                      </td>
                      <td className="catalog-table__num">
                        {category.products_count ?? 0}
                      </td>
                      <td>
                        <span
                          className={`catalog-badge ${
                            category.is_active
                              ? 'catalog-badge--active'
                              : 'catalog-badge--hidden'
                          }`}
                        >
                          {category.is_active ? 'Đang hiện' : 'Đang ẩn'}
                        </span>
                      </td>
                      <td className="catalog-table__actions">
                        <button
                          type="button"
                          className="catalog-action-btn"
                          onClick={() => handleStartEditCategory(category)}
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          className="catalog-action-btn"
                          onClick={() =>
                            setDeleteTarget({ kind: 'category', item: category })
                          }
                        >
                          Xóa
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <aside className="catalog-form-card">
            <h2 className="catalog-form-card__title">
              {editingCategoryId ? 'Sửa danh mục' : 'Thêm danh mục'}
            </h2>

            <form onSubmit={handleSubmitCategory} noValidate>
              <div className="catalog-field">
                <label className="catalog-field__label" htmlFor="category-name">
                  Tên
                </label>
                <input
                  id="category-name"
                  type="text"
                  className={`catalog-field__input ${
                    categoryErrors.name ? 'catalog-field__input--error' : ''
                  }`}
                  value={categoryForm.name}
                  onChange={(event) =>
                    setCategoryForm((prev) => ({
                      ...prev,
                      name: event.target.value,
                    }))
                  }
                  placeholder="Ví dụ: Mũ bảo hiểm"
                  disabled={submittingCategory}
                />
                {categoryErrors.name && (
                  <p className="catalog-field__error">{categoryErrors.name}</p>
                )}
              </div>

              <div className="catalog-field">
                <label className="catalog-field__label" htmlFor="category-slug">
                  Đường dẫn
                </label>
                <input
                  id="category-slug"
                  type="text"
                  className={`catalog-field__input ${
                    categoryErrors.slug ? 'catalog-field__input--error' : ''
                  }`}
                  value={categoryForm.slug}
                  onChange={(event) =>
                    setCategoryForm((prev) => ({
                      ...prev,
                      slug: event.target.value,
                    }))
                  }
                  placeholder="ten-danh-muc"
                  disabled={submittingCategory}
                />
                <p className="catalog-field__hint">
                  Để trống sẽ tự tạo đường dẫn từ tên.
                </p>
                {categoryErrors.slug && (
                  <p className="catalog-field__error">{categoryErrors.slug}</p>
                )}
              </div>

              <div className="catalog-field">
                <label className="catalog-field__label" htmlFor="category-type">
                  Loại
                </label>
                <select
                  id="category-type"
                  className={`catalog-field__select ${
                    categoryErrors.type ? 'catalog-field__select--error' : ''
                  }`}
                  value={categoryForm.type}
                  onChange={(event) =>
                    setCategoryForm((prev) => ({
                      ...prev,
                      type: event.target.value,
                    }))
                  }
                  disabled={submittingCategory}
                >
                  <option value="bicycle">Xe đạp</option>
                  <option value="accessory">Phụ kiện</option>
                </select>
                {categoryErrors.type && (
                  <p className="catalog-field__error">{categoryErrors.type}</p>
                )}
              </div>

              <div className="catalog-field catalog-field--checkbox">
                <label className="catalog-checkbox">
                  <input
                    type="checkbox"
                    checked={categoryForm.is_active}
                    onChange={(event) =>
                      setCategoryForm((prev) => ({
                        ...prev,
                        is_active: event.target.checked,
                      }))
                    }
                    disabled={submittingCategory}
                  />
                  <span>Hiện trên website</span>
                </label>
              </div>

              <div className="catalog-form-actions">
                <button
                  type="submit"
                  className="admin-btn admin-btn--primary"
                  disabled={submittingCategory}
                >
                  {submittingCategory
                    ? 'Đang lưu...'
                    : editingCategoryId
                      ? 'Lưu thay đổi'
                      : 'Thêm danh mục'}
                </button>

                {editingCategoryId && (
                  <button
                    type="button"
                    className="admin-btn admin-btn--secondary"
                    onClick={resetCategoryForm}
                    disabled={submittingCategory}
                  >
                    Hủy sửa
                  </button>
                )}
              </div>
            </form>
          </aside>
        </div>
      ) : (
        <div className="catalog-grid">
          <div className="catalog-table-wrap">
            {loadingBrands ? (
              <div className="catalog-state-box">Đang tải danh sách hãng...</div>
            ) : brands.length === 0 ? (
              <div className="catalog-state-box">
                Chưa có hãng nào. Hãy thêm hãng mới ở biểu mẫu bên cạnh.
              </div>
            ) : (
              <table className="catalog-table">
                <thead>
                  <tr>
                    <th>Logo</th>
                    <th>Tên</th>
                    <th>Đường dẫn</th>
                    <th className="catalog-table__num">Sản phẩm</th>
                    <th className="catalog-table__actions" aria-label="Thao tác" />
                  </tr>
                </thead>
                <tbody>
                  {brands.map((brand) => (
                    <tr
                      key={brand.id}
                      className={
                        editingBrandId === brand.id
                          ? 'catalog-table__row--editing'
                          : ''
                      }
                    >
                      <td>
                        <div className="brand-logo-cell">
                          {brand.logo ? (
                            <img
                              src={resolveAssetUrl(brand.logo)}
                              alt={`Logo ${brand.name}`}
                            />
                          ) : (
                            <span>{brand.name?.slice(0, 2).toUpperCase()}</span>
                          )}
                        </div>
                      </td>
                      <td className="catalog-table__name">{brand.name}</td>
                      <td className="catalog-table__slug">{brand.slug}</td>
                      <td className="catalog-table__num">
                        {brand.products_count ?? 0}
                      </td>
                      <td className="catalog-table__actions">
                        <button
                          type="button"
                          className="catalog-action-btn"
                          onClick={() => handleStartEditBrand(brand)}
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          className="catalog-action-btn"
                          onClick={() =>
                            setDeleteTarget({ kind: 'brand', item: brand })
                          }
                        >
                          Xóa
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <aside className="catalog-form-card">
            <h2 className="catalog-form-card__title">
              {editingBrandId ? 'Sửa hãng' : 'Thêm hãng'}
            </h2>

            <form onSubmit={handleSubmitBrand} noValidate>
              <div className="catalog-field">
                <label className="catalog-field__label" htmlFor="brand-name">
                  Tên
                </label>
                <input
                  id="brand-name"
                  type="text"
                  className={`catalog-field__input ${
                    brandErrors.name ? 'catalog-field__input--error' : ''
                  }`}
                  value={brandForm.name}
                  onChange={(event) =>
                    setBrandForm((prev) => ({
                      ...prev,
                      name: event.target.value,
                    }))
                  }
                  placeholder="Ví dụ: Giant"
                  disabled={submittingBrand}
                />
                {brandErrors.name && (
                  <p className="catalog-field__error">{brandErrors.name}</p>
                )}
              </div>

              <div className="catalog-field">
                <label className="catalog-field__label" htmlFor="brand-slug">
                  Đường dẫn
                </label>
                <input
                  id="brand-slug"
                  type="text"
                  className={`catalog-field__input ${
                    brandErrors.slug ? 'catalog-field__input--error' : ''
                  }`}
                  value={brandForm.slug}
                  onChange={(event) =>
                    setBrandForm((prev) => ({
                      ...prev,
                      slug: event.target.value,
                    }))
                  }
                  placeholder="ten-hang"
                  disabled={submittingBrand}
                />
                <p className="catalog-field__hint">
                  Để trống sẽ tự tạo đường dẫn từ tên.
                </p>
                {brandErrors.slug && (
                  <p className="catalog-field__error">{brandErrors.slug}</p>
                )}
              </div>

              <div className="catalog-field">
                <label className="catalog-field__label" htmlFor="brand-logo">
                  Logo
                </label>
                <input
                  ref={logoInputRef}
                  id="brand-logo"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="catalog-file-input-hidden"
                  onChange={handleLogoFileChange}
                  disabled={submittingBrand}
                />
                <label
                  htmlFor="brand-logo"
                  className={`catalog-upload-btn ${
                    submittingBrand ? 'catalog-upload-btn--disabled' : ''
                  }`}
                >
                  {displayedLogoPreview ? 'Đổi ảnh logo' : 'Chọn ảnh logo'}
                </label>
                <p className="catalog-field__hint">
                  JPG, PNG, WebP (tối đa 2MB).
                </p>
                {brandErrors.logo && (
                  <p className="catalog-field__error">{brandErrors.logo}</p>
                )}

                {displayedLogoPreview && (
                  <div className="catalog-logo-preview">
                    <img
                      src={displayedLogoPreview}
                      alt="Xem trước logo"
                      className="catalog-logo-preview__img"
                    />
                    <div className="catalog-logo-preview__meta">
                      <div className="catalog-logo-preview__name">
                        {brandForm.logoFile
                          ? brandForm.logoFile.name
                          : 'Logo hiện tại'}
                      </div>
                      <button
                        type="button"
                        className="catalog-logo-preview__remove"
                        onClick={() => {
                          setBrandForm((prev) => ({
                            ...prev,
                            logoFile: null,
                            removeLogo: Boolean(prev.existingLogo),
                          }));
                          if (logoInputRef.current) {
                            logoInputRef.current.value = '';
                          }
                        }}
                      >
                        Gỡ logo
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="catalog-form-actions">
                <button
                  type="submit"
                  className="admin-btn admin-btn--primary"
                  disabled={submittingBrand}
                >
                  {submittingBrand
                    ? 'Đang lưu...'
                    : editingBrandId
                      ? 'Lưu thay đổi'
                      : 'Thêm hãng'}
                </button>

                {editingBrandId && (
                  <button
                    type="button"
                    className="admin-btn admin-btn--secondary"
                    onClick={resetBrandForm}
                    disabled={submittingBrand}
                  >
                    Hủy sửa
                  </button>
                )}
              </div>
            </form>
          </aside>
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.kind === 'category'
            ? 'Xác nhận xóa danh mục'
            : 'Xác nhận xóa hãng'
        }
        message={
          deleteTarget
            ? `Bạn có chắc muốn xóa ${
                deleteTarget.kind === 'category' ? 'danh mục' : 'hãng'
              } "${deleteTarget.item.name}" không?`
            : ''
        }
        warning={
          deleteTarget && (deleteTarget.item.products_count ?? 0) > 0
            ? `Lưu ý: Mục này đang có ${deleteTarget.item.products_count} sản phẩm nên hệ thống sẽ không cho xóa.`
            : ''
        }
        isDeleting={isDeleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </section>
  );
}

export default CategoriesBrandsPage;
