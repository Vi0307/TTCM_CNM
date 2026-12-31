// Trang quản lý "Danh mục và hãng" của Admin theo bố cục cải tiến (được leader đồng ý):
// bảng dữ liệu trong khung thẻ có tìm kiếm/lọc, nút biểu tượng SVG Sửa/Xóa, thêm/sửa bằng Drawer trượt từ phải.

import { useEffect, useMemo, useRef, useState } from 'react';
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
import AdminDrawer from '../../components/admin/AdminDrawer.jsx';
import AdminIconButton from '../../components/admin/AdminIconButton.jsx';
import AdminTableCard from '../../components/admin/AdminTableCard.jsx';
import AdminToast from '../../components/admin/AdminToast.jsx';
import ConfirmDeleteModal from '../../components/admin/ConfirmDeleteModal.jsx';
import './CategoriesBrandsPage.css';

const MAX_LOGO_SIZE_BYTES = 2 * 1024 * 1024;
const ALLOWED_LOGO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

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

function hasDuplicateName(items, name, editingId) {
  const normalize = (value) => value.trim().replace(/\s+/g, ' ').toLowerCase();
  const target = normalize(name);
  return items.some((item) => item.id !== editingId && normalize(item.name) === target);
}

// Gom thông báo lỗi chung và lỗi từng trường từ phản hồi Axios/Laravel (422, 401, 403, mất mạng...).
function parseApiError(error, fallbackMessage) {
  if (!error?.response) {
    return {
      message: 'Không thể kết nối tới máy chủ. Vui lòng thử lại sau.',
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
      message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
      fieldErrors,
    };
  }

  if (status === 403) {
    return {
      message: 'Bạn không có quyền thực hiện thao tác này.',
      fieldErrors,
    };
  }

  return {
    message: data?.message || fallbackMessage,
    fieldErrors,
  };
}

// Tạo 2 ký tự viết tắt đẹp cho hãng chưa có logo.
function getBrandInitials(name) {
  const words = (name || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'BR';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

// Chọn màu nền dịu cố định theo tên/ID hãng để bảng hãng nhìn rõ ràng khi chưa có ảnh logo.
function getBrandToneIndex(brand) {
  const seed = Number(brand?.id) || (brand?.name || '').length;
  return Math.abs(seed) % 4;
}

function CategoriesBrandsPage() {
  const [activeTab, setActiveTab] = useState('categories');

  // Dữ liệu danh mục & hãng (tải song song ngay lần đầu để số lượng trên cả 2 tab luôn chính xác)
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [loadingBrands, setLoadingBrands] = useState(true);
  const [pageError, setPageError] = useState('');

  // Thông báo nổi ở góc trên phải
  const [toast, setToast] = useState({ message: '', type: 'success' });

  // Bộ lọc & tìm kiếm cho từng tab
  const [categorySearch, setCategorySearch] = useState('');
  const [categoryTypeFilter, setCategoryTypeFilter] = useState('all');
  const [categoryStatusFilter, setCategoryStatusFilter] = useState('all');
  const [brandSearch, setBrandSearch] = useState('');

  // Trạng thái Drawer thêm / sửa dùng chung cho cả 2 tab
  const [drawerState, setDrawerState] = useState({
    open: false,
    kind: 'category', // 'category' | 'brand'
    editingId: null,
  });
  const [categoryForm, setCategoryForm] = useState(EMPTY_CATEGORY_FORM);
  const [initialCategoryForm, setInitialCategoryForm] = useState(EMPTY_CATEGORY_FORM);
  const [brandForm, setBrandForm] = useState(EMPTY_BRAND_FORM);
  const [initialBrandForm, setInitialBrandForm] = useState(EMPTY_BRAND_FORM);
  const [drawerError, setDrawerError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState('');
  const logoInputRef = useRef(null);

  // Hộp thoại xác nhận bỏ thay đổi đang nhập dở
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  // Hộp thoại xác nhận xóa / giải thích không xóa được
  const [deleteDialog, setDeleteDialog] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Tải danh sách danh mục; silent = true giữ nguyên bảng hiện tại sau khi thêm/sửa/xóa.
  const fetchCategories = async ({ silent = false } = {}) => {
    if (!silent) {
      setLoadingCategories(true);
    }
    setPageError('');
    try {
      const list = await getAdminCategories();
      setCategories(list);
    } catch (error) {
      const parsed = parseApiError(error, 'Không thể tải danh sách danh mục.');
      setPageError(parsed.message);
    } finally {
      if (!silent) {
        setLoadingCategories(false);
      }
    }
  };

  // Tải danh sách hãng; silent = true giữ nguyên bảng hiện tại sau khi thêm/sửa/xóa.
  const fetchBrands = async ({ silent = false } = {}) => {
    if (!silent) {
      setLoadingBrands(true);
    }
    setPageError('');
    try {
      const list = await getAdminBrands();
      setBrands(list);
    } catch (error) {
      const parsed = parseApiError(error, 'Không thể tải danh sách hãng.');
      setPageError(parsed.message);
    } finally {
      if (!silent) {
        setLoadingBrands(false);
      }
    }
  };

  useEffect(() => {
    fetchCategories();
    fetchBrands();
  }, []);

  // Giải phóng URL tạm của ảnh xem trước khi đổi file hoặc đóng drawer để tránh rò rỉ bộ nhớ.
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

  // Lọc danh sách danh mục ngay trên dữ liệu đã tải để tìm kiếm mượt không nháy bảng.
  const filteredCategories = useMemo(() => {
    const keyword = categorySearch.trim().toLowerCase();
    return categories.filter((item) => {
      if (categoryTypeFilter !== 'all' && item.type !== categoryTypeFilter) {
        return false;
      }
      if (categoryStatusFilter === 'active' && !item.is_active) {
        return false;
      }
      if (categoryStatusFilter === 'hidden' && item.is_active) {
        return false;
      }
      if (keyword) {
        const matchName = (item.name || '').toLowerCase().includes(keyword);
        const matchSlug = (item.slug || '').toLowerCase().includes(keyword);
        return matchName || matchSlug;
      }
      return true;
    });
  }, [categories, categorySearch, categoryTypeFilter, categoryStatusFilter]);

  const filteredBrands = useMemo(() => {
    const keyword = brandSearch.trim().toLowerCase();
    if (!keyword) return brands;
    return brands.filter((item) => {
      const matchName = (item.name || '').toLowerCase().includes(keyword);
      const matchSlug = (item.slug || '').toLowerCase().includes(keyword);
      return matchName || matchSlug;
    });
  }, [brands, brandSearch]);

  const hasCategoryFilter =
    categorySearch.trim() !== '' ||
    categoryTypeFilter !== 'all' ||
    categoryStatusFilter !== 'all';

  const hasBrandFilter = brandSearch.trim() !== '';

  // Kiểm tra người dùng có đang nhập dở thay đổi trong Drawer không.
  const isDrawerDirty = useMemo(() => {
    if (!drawerState.open) return false;

    if (drawerState.kind === 'category') {
      return (
        categoryForm.name !== initialCategoryForm.name ||
        categoryForm.slug !== initialCategoryForm.slug ||
        categoryForm.type !== initialCategoryForm.type ||
        Boolean(categoryForm.is_active) !== Boolean(initialCategoryForm.is_active)
      );
    }

    return (
      brandForm.name !== initialBrandForm.name ||
      brandForm.slug !== initialBrandForm.slug ||
      Boolean(brandForm.logoFile) ||
      Boolean(brandForm.removeLogo) !== Boolean(initialBrandForm.removeLogo)
    );
  }, [
    drawerState.open,
    drawerState.kind,
    categoryForm,
    initialCategoryForm,
    brandForm,
    initialBrandForm,
  ]);

  // ---------- Mở / đóng Drawer ----------

  const openCreateDrawer = () => {
    setDrawerError('');
    setFieldErrors({});
    setShowDiscardConfirm(false);

    if (activeTab === 'categories') {
      setCategoryForm(EMPTY_CATEGORY_FORM);
      setInitialCategoryForm(EMPTY_CATEGORY_FORM);
      setDrawerState({ open: true, kind: 'category', editingId: null });
    } else {
      setBrandForm(EMPTY_BRAND_FORM);
      setInitialBrandForm(EMPTY_BRAND_FORM);
      if (logoInputRef.current) logoInputRef.current.value = '';
      setDrawerState({ open: true, kind: 'brand', editingId: null });
    }
  };

  const openEditCategoryDrawer = (category) => {
    const nextForm = {
      name: category.name || '',
      slug: category.slug || '',
      type: category.type || 'bicycle',
      typeLocked: Number(category.products_count) > 0,
      is_active: Boolean(category.is_active),
    };
    setCategoryForm(nextForm);
    setInitialCategoryForm(nextForm);
    setDrawerError('');
    setFieldErrors({});
    setShowDiscardConfirm(false);
    setDrawerState({ open: true, kind: 'category', editingId: category.id });
  };

  const openEditBrandDrawer = (brand) => {
    const nextForm = {
      name: brand.name || '',
      slug: brand.slug || '',
      logoFile: null,
      existingLogo: brand.logo || '',
      removeLogo: false,
    };
    setBrandForm(nextForm);
    setInitialBrandForm(nextForm);
    setDrawerError('');
    setFieldErrors({});
    setShowDiscardConfirm(false);
    if (logoInputRef.current) logoInputRef.current.value = '';
    setDrawerState({ open: true, kind: 'brand', editingId: brand.id });
  };

  const forceCloseDrawer = () => {
    setShowDiscardConfirm(false);
    setDrawerState((prev) => ({ ...prev, open: false }));
    setDrawerError('');
    setFieldErrors({});
    if (logoInputRef.current) logoInputRef.current.value = '';
  };

  const handleRequestCloseDrawer = () => {
    if (isSaving) return;
    if (isDrawerDirty) {
      setShowDiscardConfirm(true);
      return;
    }
    forceCloseDrawer();
  };

  // ---------- Lưu Danh mục / Hãng trong Drawer ----------

  const handleSubmitCategory = async (event) => {
    event.preventDefault();
    if (isSaving) return;

    setDrawerError('');
    setFieldErrors({});

    if (!categoryForm.name.trim()) {
      setFieldErrors({ name: 'Vui lòng nhập tên danh mục.' });
      return;
    }
    if (hasDuplicateName(categories, categoryForm.name, drawerState.editingId)) {
      setFieldErrors({ name: 'Tên danh mục đã tồn tại.' });
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        name: categoryForm.name.trim(),
        slug: categoryForm.slug.trim() || null,
        type: categoryForm.type,
        is_active: Boolean(categoryForm.is_active),
      };

      const result = drawerState.editingId
        ? await updateAdminCategory(drawerState.editingId, payload)
        : await createAdminCategory(payload);

      forceCloseDrawer();
      await fetchCategories({ silent: true });
      setToast({
        type: 'success',
        message:
          result?.message ||
          (drawerState.editingId
            ? 'Cập nhật danh mục thành công.'
            : 'Tạo danh mục thành công.'),
      });
    } catch (error) {
      // Lỗi khi lưu hiển thị ngay trong drawer, giữ nguyên dữ liệu đang nhập và không đóng drawer.
      const parsed = parseApiError(error, 'Không thể lưu danh mục.');
      setFieldErrors(parsed.fieldErrors);
      setDrawerError(parsed.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleLogoFileChange = (event) => {
    const file = event.target.files?.[0] || null;
    setDrawerError('');

    if (!file) {
      setBrandForm((prev) => ({ ...prev, logoFile: null }));
      return;
    }

    if (!ALLOWED_LOGO_TYPES.includes(file.type)) {
      setFieldErrors((prev) => ({
        ...prev,
        logo: 'Logo chỉ chấp nhận ảnh định dạng JPG, PNG hoặc WebP.',
      }));
      if (logoInputRef.current) logoInputRef.current.value = '';
      return;
    }

    if (file.size > MAX_LOGO_SIZE_BYTES) {
      setFieldErrors((prev) => ({
        ...prev,
        logo: 'Ảnh logo vượt quá dung lượng tối đa 2MB. Vui lòng chọn ảnh nhỏ hơn.',
      }));
      if (logoInputRef.current) logoInputRef.current.value = '';
      return;
    }

    setFieldErrors((prev) => ({ ...prev, logo: '' }));
    setBrandForm((prev) => ({
      ...prev,
      logoFile: file,
      removeLogo: false,
    }));
  };

  const handleSubmitBrand = async (event) => {
    event.preventDefault();
    if (isSaving) return;

    setDrawerError('');
    setFieldErrors({});

    if (!brandForm.name.trim()) {
      setFieldErrors({ name: 'Vui lòng nhập tên hãng.' });
      return;
    }
    if (hasDuplicateName(brands, brandForm.name, drawerState.editingId)) {
      setFieldErrors({ name: 'Tên thương hiệu đã tồn tại.' });
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        name: brandForm.name.trim(),
        slug: brandForm.slug.trim(),
        logoFile: brandForm.logoFile,
        removeLogo: brandForm.removeLogo,
      };

      const result = drawerState.editingId
        ? await updateAdminBrand(drawerState.editingId, payload)
        : await createAdminBrand(payload);

      forceCloseDrawer();
      await fetchBrands({ silent: true });
      setToast({
        type: 'success',
        message:
          result?.message ||
          (drawerState.editingId
            ? 'Cập nhật thương hiệu thành công.'
            : 'Tạo thương hiệu thành công.'),
      });
    } catch (error) {
      const parsed = parseApiError(error, 'Không thể lưu thương hiệu.');
      setFieldErrors(parsed.fieldErrors);
      setDrawerError(parsed.message);
    } finally {
      setIsSaving(false);
    }
  };

  // ---------- Hộp thoại xóa & giải thích khi còn sản phẩm ----------

  const handleRequestDelete = (kind, item) => {
    const productsCount = Number(item.products_count ?? 0);
    const label = kind === 'category' ? 'danh mục' : 'hãng';

    if (productsCount > 0) {
      setDeleteDialog({
        kind,
        item,
        blocked: true,
        title: `Không thể xóa ${label}`,
        message: `Hiện vẫn còn ${productsCount} sản phẩm thuộc ${label} "${item.name}".`,
        warning: `Để bảo toàn dữ liệu cửa hàng, bạn cần chuyển các sản phẩm sang ${label} khác hoặc xóa hết sản phẩm liên quan trước khi xóa ${label} này.`,
      });
      return;
    }

    setDeleteDialog({
      kind,
      item,
      blocked: false,
      title: `Xác nhận xóa ${label}`,
      message: `Bạn có chắc muốn xóa ${label} "${item.name}" không? Hành động này không thể hoàn tác.`,
      warning: '',
    });
  };

  const handleConfirmDelete = async () => {
    if (!deleteDialog || deleteDialog.blocked || isDeleting) return;

    setIsDeleting(true);
    try {
      if (deleteDialog.kind === 'category') {
        const result = await deleteAdminCategory(deleteDialog.item.id);
        setDeleteDialog(null);
        await fetchCategories({ silent: true });
        setToast({
          type: 'success',
          message: result?.message || 'Xóa danh mục thành công.',
        });
      } else {
        const result = await deleteAdminBrand(deleteDialog.item.id);
        setDeleteDialog(null);
        await fetchBrands({ silent: true });
        setToast({
          type: 'success',
          message: result?.message || 'Xóa thương hiệu thành công.',
        });
      }
    } catch (error) {
      const parsed = parseApiError(error, 'Không thể xóa mục đã chọn.');
      // Nếu backend từ chối xóa (ví dụ còn sản phẩm đã xóa mềm tham chiếu khóa ngoại), giữ hộp thoại để giải thích rõ.
      setDeleteDialog((prev) =>
        prev
          ? {
              ...prev,
              blocked: true,
              title:
                prev.kind === 'category'
                  ? 'Không thể xóa danh mục'
                  : 'Không thể xóa hãng',
              warning: parsed.message,
            }
          : null
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const displayedLogoPreview =
    logoPreviewUrl ||
    (!brandForm.removeLogo && brandForm.existingLogo
      ? resolveAssetUrl(brandForm.existingLogo)
      : '');

  const drawerTitle =
    drawerState.kind === 'category'
      ? drawerState.editingId
        ? 'Sửa danh mục'
        : 'Thêm danh mục'
      : drawerState.editingId
        ? 'Sửa hãng'
        : 'Thêm hãng';

  const activeFormId =
    drawerState.kind === 'category' ? 'admin-category-form' : 'admin-brand-form';

  return (
    <section>
      <header className="catalog-header">
        <h1 className="catalog-header__title">Danh mục và hãng</h1>
        <button
          type="button"
          className="admin-btn admin-btn--primary"
          onClick={openCreateDrawer}
        >
          <span aria-hidden="true">+</span>
          <span>
            {activeTab === 'categories' ? 'Thêm danh mục' : 'Thêm hãng'}
          </span>
        </button>
      </header>

      <div className="catalog-tabs" role="tablist" aria-label="Chọn mục quản lý">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'categories'}
          className={`catalog-tabs__btn ${
            activeTab === 'categories' ? 'catalog-tabs__btn--active' : ''
          }`}
          onClick={() => setActiveTab('categories')}
        >
          <span>Danh mục</span>
          <span className="catalog-tabs__count">{categories.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'brands'}
          className={`catalog-tabs__btn ${
            activeTab === 'brands' ? 'catalog-tabs__btn--active' : ''
          }`}
          onClick={() => setActiveTab('brands')}
        >
          <span>Hãng</span>
          <span className="catalog-tabs__count">{brands.length}</span>
        </button>
      </div>

      {pageError && (
        <div className="catalog-page-error" role="alert">
          <span>{pageError}</span>
          <div className="catalog-page-error__actions">
            <button
              type="button"
              className="catalog-page-error__btn"
              onClick={() =>
                activeTab === 'categories' ? fetchCategories() : fetchBrands()
              }
            >
              Thử lại
            </button>
            <button
              type="button"
              className="catalog-page-error__btn"
              onClick={() => setPageError('')}
            >
              Đóng
            </button>
          </div>
        </div>
      )}

      {activeTab === 'categories' ? (
        <AdminTableCard
          loading={loadingCategories}
          loadingText="Đang tải danh sách danh mục..."
          isEmpty={filteredCategories.length === 0}
          emptyTitle={
            hasCategoryFilter
              ? 'Không tìm thấy danh mục phù hợp'
              : 'Chưa có danh mục nào'
          }
          emptyDescription={
            hasCategoryFilter
              ? 'Hãy thử đổi từ khóa hoặc xóa bộ lọc đang chọn.'
              : 'Bấm "+ Thêm danh mục" ở góc trên bên phải để tạo danh mục đầu tiên.'
          }
          emptyAction={
            hasCategoryFilter ? (
              <button
                type="button"
                className="admin-btn admin-btn--secondary"
                onClick={() => {
                  setCategorySearch('');
                  setCategoryTypeFilter('all');
                  setCategoryStatusFilter('all');
                }}
              >
                Xóa bộ lọc
              </button>
            ) : (
              <button
                type="button"
                className="admin-btn admin-btn--primary"
                onClick={openCreateDrawer}
              >
                + Thêm danh mục
              </button>
            )
          }
          toolbar={
            <>
              <div className="admin-search-box">
                <svg
                  className="admin-search-box__icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
                <input
                  type="search"
                  className="admin-search-box__input"
                  value={categorySearch}
                maxLength={255}
                  onChange={(event) => setCategorySearch(event.target.value)}
                  placeholder="Tìm tên hoặc đường dẫn danh mục..."
                  aria-label="Tìm danh mục"
                />
              </div>

              <select
                className="admin-filter-select"
                value={categoryTypeFilter}
                onChange={(event) => setCategoryTypeFilter(event.target.value)}
                aria-label="Lọc theo loại danh mục"
              >
                <option value="all">Tất cả loại</option>
                <option value="bicycle">Xe đạp</option>
                <option value="accessory">Phụ kiện</option>
              </select>

              <select
                className="admin-filter-select"
                value={categoryStatusFilter}
                onChange={(event) => setCategoryStatusFilter(event.target.value)}
                aria-label="Lọc theo trạng thái hiển thị"
              >
                <option value="all">Tất cả trạng thái</option>
                <option value="active">Đang hiện</option>
                <option value="hidden">Đang ẩn</option>
              </select>

              {hasCategoryFilter && (
                <button
                  type="button"
                  className="admin-filter-reset"
                  onClick={() => {
                    setCategorySearch('');
                    setCategoryTypeFilter('all');
                    setCategoryStatusFilter('all');
                  }}
                >
                  Xóa lọc
                </button>
              )}
            </>
          }
          meta={`${filteredCategories.length} / ${categories.length} danh mục`}
        >
          <table className="admin-data-table">
            <thead>
              <tr>
                <th>Tên danh mục</th>
                <th>Đường dẫn</th>
                <th>Loại</th>
                <th className="admin-data-table__th-right">Sản phẩm</th>
                <th>Trạng thái</th>
                <th className="admin-data-table__actions">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filteredCategories.map((category) => (
                <tr key={category.id}>
                  <td className="catalog-name">{category.name}</td>
                  <td className="catalog-slug">{category.slug}</td>
                  <td>
                    {category.type === 'accessory' ? 'Phụ kiện' : 'Xe đạp'}
                  </td>
                  <td className="admin-data-table__td-right">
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
                  <td className="admin-data-table__actions">
                    <div className="admin-data-table__action-group">
                      <AdminIconButton
                        icon="edit"
                        tooltip="Sửa"
                        ariaLabel={`Sửa danh mục ${category.name}`}
                        disabled={isSaving || isDeleting}
                        onClick={() => openEditCategoryDrawer(category)}
                      />
                      <AdminIconButton
                        icon="delete"
                        tooltip="Xóa"
                        ariaLabel={`Xóa danh mục ${category.name}`}
                        variant="danger"
                        disabled={isSaving || isDeleting}
                        onClick={() => handleRequestDelete('category', category)}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </AdminTableCard>
      ) : (
        <AdminTableCard
          loading={loadingBrands}
          loadingText="Đang tải danh sách hãng..."
          isEmpty={filteredBrands.length === 0}
          emptyTitle={
            hasBrandFilter ? 'Không tìm thấy hãng phù hợp' : 'Chưa có hãng nào'
          }
          emptyDescription={
            hasBrandFilter
              ? 'Hãy thử đổi từ khóa tìm kiếm hoặc xóa bộ lọc.'
              : 'Bấm "+ Thêm hãng" ở góc trên bên phải để thêm thương hiệu đầu tiên.'
          }
          emptyAction={
            hasBrandFilter ? (
              <button
                type="button"
                className="admin-btn admin-btn--secondary"
                onClick={() => setBrandSearch('')}
              >
                Xóa tìm kiếm
              </button>
            ) : (
              <button
                type="button"
                className="admin-btn admin-btn--primary"
                onClick={openCreateDrawer}
              >
                + Thêm hãng
              </button>
            )
          }
          toolbar={
            <>
              <div className="admin-search-box">
                <svg
                  className="admin-search-box__icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
                <input
                  type="search"
                  className="admin-search-box__input"
                  value={brandSearch}
                maxLength={255}
                  onChange={(event) => setBrandSearch(event.target.value)}
                  placeholder="Tìm tên hoặc đường dẫn hãng..."
                  aria-label="Tìm hãng"
                />
              </div>

              {hasBrandFilter && (
                <button
                  type="button"
                  className="admin-filter-reset"
                  onClick={() => setBrandSearch('')}
                >
                  Xóa lọc
                </button>
              )}
            </>
          }
          meta={`${filteredBrands.length} / ${brands.length} hãng`}
        >
          <table className="admin-data-table">
            <thead>
              <tr>
                <th>Hãng</th>
                <th>Đường dẫn</th>
                <th className="admin-data-table__th-right">Sản phẩm</th>
                <th className="admin-data-table__actions">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filteredBrands.map((brand) => (
                <tr key={brand.id} className="brand-table__row">
                  <td>
                    <div className="brand-identity">
                      {brand.logo ? (
                        <div className="brand-avatar">
                          <img
                            src={resolveAssetUrl(brand.logo)}
                            alt={`Logo ${brand.name}`}
                          />
                        </div>
                      ) : (
                        <div
                          className={`brand-avatar brand-avatar--fallback brand-avatar--tone-${getBrandToneIndex(
                            brand
                          )}`}
                          aria-hidden="true"
                        >
                          {getBrandInitials(brand.name)}
                        </div>
                      )}
                      <span className="catalog-name">{brand.name}</span>
                    </div>
                  </td>
                  <td className="catalog-slug">{brand.slug}</td>
                  <td className="admin-data-table__td-right">
                    {brand.products_count ?? 0}
                  </td>
                  <td className="admin-data-table__actions">
                    <div className="admin-data-table__action-group">
                      <AdminIconButton
                        icon="edit"
                        tooltip="Sửa"
                        ariaLabel={`Sửa hãng ${brand.name}`}
                        disabled={isSaving || isDeleting}
                        onClick={() => openEditBrandDrawer(brand)}
                      />
                      <AdminIconButton
                        icon="delete"
                        tooltip="Xóa"
                        ariaLabel={`Xóa hãng ${brand.name}`}
                        variant="danger"
                        disabled={isSaving || isDeleting}
                        onClick={() => handleRequestDelete('brand', brand)}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </AdminTableCard>
      )}

      {/* Panel trượt từ phải cho cả Thêm và Sửa */}
      <AdminDrawer
        open={drawerState.open}
        title={drawerTitle}
        isBusy={isSaving}
        suspendEsc={showDiscardConfirm}
        onRequestClose={handleRequestCloseDrawer}
        footer={
          <>
            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              onClick={handleRequestCloseDrawer}
              disabled={isSaving}
            >
              Hủy
            </button>
            <button
              type="submit"
              form={activeFormId}
              className="admin-btn admin-btn--primary"
              disabled={isSaving}
            >
              {isSaving
                ? 'Đang lưu...'
                : drawerState.editingId
                  ? 'Lưu thay đổi'
                  : drawerState.kind === 'category'
                    ? 'Thêm danh mục'
                    : 'Thêm hãng'}
            </button>
          </>
        }
      >
        {drawerError && (
          <div className="admin-drawer__error" role="alert">
            {drawerError}
          </div>
        )}

        {drawerState.kind === 'category' ? (
          <form id="admin-category-form" onSubmit={handleSubmitCategory} noValidate>
            <div className="admin-field">
              <label className="admin-field__label" htmlFor="drawer-category-name">
                Tên danh mục
                <span className="admin-field__required" aria-hidden="true">
                  *
                </span>
              </label>
              <input
                id="drawer-category-name"
                type="text"
                className={`admin-field__input ${
                  fieldErrors.name ? 'admin-field__input--error' : ''
                }`}
                value={categoryForm.name}
                onChange={(event) => {
                  setFieldErrors((prev) => ({ ...prev, name: '' }));
                  setCategoryForm((prev) => ({
                    ...prev,
                    name: event.target.value,
                  }));
                }}
                placeholder="Ví dụ: Mũ bảo hiểm"
                disabled={isSaving}
              />
              {fieldErrors.name && (
                <p className="admin-field__error">{fieldErrors.name}</p>
              )}
            </div>

            <div className="admin-field">
              <label className="admin-field__label" htmlFor="drawer-category-slug">
                Đường dẫn (slug)
              </label>
              <input
                id="drawer-category-slug"
                type="text"
                className={`admin-field__input ${
                  fieldErrors.slug ? 'admin-field__input--error' : ''
                }`}
                value={categoryForm.slug}
                onChange={(event) => {
                  setFieldErrors((prev) => ({ ...prev, slug: '' }));
                  setCategoryForm((prev) => ({
                    ...prev,
                    slug: event.target.value,
                  }));
                }}
                placeholder="ten-danh-muc"
                disabled={isSaving}
              />
              <p className="admin-field__hint">
                {drawerState.editingId
                  ? 'Đổi tên hoặc để trống ô này sẽ giữ đường dẫn cũ.'
                  : 'Để trống sẽ tự tạo đường dẫn không dấu từ tên danh mục.'}
              </p>
              {fieldErrors.slug && (
                <p className="admin-field__error">{fieldErrors.slug}</p>
              )}
            </div>

            <div className="admin-field">
              <label className="admin-field__label" htmlFor="drawer-category-type">
                Loại danh mục
              </label>
              <select
                id="drawer-category-type"
                className={`admin-field__select ${
                  fieldErrors.type ? 'admin-field__select--error' : ''
                }`}
                value={categoryForm.type}
                onChange={(event) =>
                  setCategoryForm((prev) => ({
                    ...prev,
                    type: event.target.value,
                  }))
                }
                disabled={isSaving || categoryForm.typeLocked}
              >
                <option value="bicycle">Xe đạp</option>
                <option value="accessory">Phụ kiện</option>
              </select>
              {categoryForm.typeLocked && (
                <p className="admin-field__hint">Không thể đổi loại vì danh mục đang có sản phẩm.</p>
              )}
              {fieldErrors.type && (
                <p className="admin-field__error">{fieldErrors.type}</p>
              )}
            </div>

            <div className="admin-field">
              <label className="admin-checkbox">
                <input
                  type="checkbox"
                  checked={categoryForm.is_active}
                  onChange={(event) =>
                    setCategoryForm((prev) => ({
                      ...prev,
                      is_active: event.target.checked,
                    }))
                  }
                  disabled={isSaving}
                />
                <span>Hiện trên website</span>
              </label>
            </div>
          </form>
        ) : (
          <form id="admin-brand-form" onSubmit={handleSubmitBrand} noValidate>
            {/* Đặt khung xem trước logo lớn (160px) ở ngay đầu Drawer để nhìn rõ ảnh khi thêm hoặc sửa hãng */}
            <div className="admin-field">
              <label className="admin-field__label" htmlFor="drawer-brand-logo">
                Logo thương hiệu
              </label>
              <input
                ref={logoInputRef}
                id="drawer-brand-logo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="catalog-file-input-hidden"
                onChange={handleLogoFileChange}
                disabled={isSaving}
              />

              {displayedLogoPreview ? (
                <div className="brand-logo-preview-card">
                  <div className="brand-logo-preview-stage">
                    <img src={displayedLogoPreview} alt="Xem trước logo thương hiệu" />
                  </div>
                  <div className="brand-logo-preview-footer">
                    <div className="brand-logo-preview-name">
                      {brandForm.logoFile
                        ? brandForm.logoFile.name
                        : 'Logo hiện tại'}
                    </div>
                    <div className="brand-logo-preview-actions">
                      <label
                        htmlFor="drawer-brand-logo"
                        className={`admin-btn admin-btn--secondary ${
                          isSaving ? 'catalog-upload-btn--disabled' : ''
                        }`}
                      >
                        Đổi logo
                      </label>
                      <button
                        type="button"
                        className="admin-btn brand-logo-btn--remove"
                        disabled={isSaving}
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
                </div>
              ) : (
                <div className="brand-logo-empty">
                  <label
                    htmlFor="drawer-brand-logo"
                    className={`brand-logo-empty__btn ${
                      isSaving ? 'catalog-upload-btn--disabled' : ''
                    }`}
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                      <polyline points="17 8 12 3 7 8" />
                      <line x1="12" x2="12" y1="3" y2="15" />
                    </svg>
                    <span>Chọn ảnh logo</span>
                  </label>
                  <p className="admin-field__hint">
                    Chấp nhận ảnh JPG, PNG, WebP (tối đa 2MB).
                  </p>
                </div>
              )}

              {fieldErrors.logo && (
                <p className="admin-field__error">{fieldErrors.logo}</p>
              )}
            </div>

            <div className="admin-field">
              <label className="admin-field__label" htmlFor="drawer-brand-name">
                Tên hãng
                <span className="admin-field__required" aria-hidden="true">
                  *
                </span>
              </label>
              <input
                id="drawer-brand-name"
                type="text"
                className={`admin-field__input ${
                  fieldErrors.name ? 'admin-field__input--error' : ''
                }`}
                value={brandForm.name}
                onChange={(event) => {
                  setFieldErrors((prev) => ({ ...prev, name: '' }));
                  setBrandForm((prev) => ({
                    ...prev,
                    name: event.target.value,
                  }));
                }}
                placeholder="Ví dụ: Giant"
                disabled={isSaving}
              />
              {fieldErrors.name && (
                <p className="admin-field__error">{fieldErrors.name}</p>
              )}
            </div>

            <div className="admin-field">
              <label className="admin-field__label" htmlFor="drawer-brand-slug">
                Đường dẫn (slug)
              </label>
              <input
                id="drawer-brand-slug"
                type="text"
                className={`admin-field__input ${
                  fieldErrors.slug ? 'admin-field__input--error' : ''
                }`}
                value={brandForm.slug}
                onChange={(event) => {
                  setFieldErrors((prev) => ({ ...prev, slug: '' }));
                  setBrandForm((prev) => ({
                    ...prev,
                    slug: event.target.value,
                  }));
                }}
                placeholder="ten-hang"
                disabled={isSaving}
              />
              <p className="admin-field__hint">
                Để trống sẽ tự tạo đường dẫn không dấu từ tên hãng.
              </p>
              {fieldErrors.slug && (
                <p className="admin-field__error">{fieldErrors.slug}</p>
              )}
            </div>
          </form>
        )}
      </AdminDrawer>

      {/* Hộp thoại hỏi lại khi đang nhập dở trong Drawer (không dùng chữ "Xóa") */}
      <ConfirmDeleteModal
        open={showDiscardConfirm}
        title="Bỏ các thay đổi chưa lưu?"
        message="Bạn đang nhập dở thông tin trong bảng nhập liệu. Nếu đóng bây giờ, các thay đổi chưa lưu sẽ bị mất."
        cancelLabel="Tiếp tục nhập"
        confirmLabel="Bỏ thay đổi"
        confirmVariant="warning"
        onCancel={() => setShowDiscardConfirm(false)}
        onConfirm={forceCloseDrawer}
      />

      {/* Hộp thoại xác nhận xóa / giải thích không thể xóa khi còn sản phẩm */}
      <ConfirmDeleteModal
        open={Boolean(deleteDialog)}
        title={deleteDialog?.title || ''}
        message={deleteDialog?.message || ''}
        warning={deleteDialog?.warning || ''}
        cancelLabel={deleteDialog?.blocked ? 'Đã hiểu' : 'Hủy'}
        confirmLabel="Xóa"
        confirmBusyLabel="Đang xóa..."
        confirmVariant="danger"
        hideConfirm={Boolean(deleteDialog?.blocked)}
        isDeleting={isDeleting}
        onCancel={() => setDeleteDialog(null)}
        onConfirm={handleConfirmDelete}
      />

      <AdminToast
        message={toast.message}
        type={toast.type}
        onClose={() => setToast({ message: '', type: 'success' })}
      />
    </section>
  );
}

export default CategoriesBrandsPage;
