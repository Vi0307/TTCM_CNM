// Trang Danh sách sản phẩm của Admin (dựa Figma 1:3295): tìm kiếm, lọc danh mục/hãng/trạng thái,
// phân trang, bật/tắt nhanh nổi bật và đang bán, sửa/xóa mềm bằng nút biểu tượng SVG.

import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  getAdminBrands,
  getAdminCategories,
} from '../../api/adminCatalogApi.js';
import {
  deleteAdminProduct,
  getAdminProducts,
  updateAdminProduct,
} from '../../api/adminProductApi.js';
import { resolveAssetUrl } from '../../api/axiosClient.js';
import AdminIconButton from '../../components/admin/AdminIconButton.jsx';
import AdminPagination from '../../components/admin/AdminPagination.jsx';
import AdminTableCard from '../../components/admin/AdminTableCard.jsx';
import AdminToast from '../../components/admin/AdminToast.jsx';
import ConfirmDeleteModal from '../../components/admin/ConfirmDeleteModal.jsx';
import './ProductsPage.css';

const PER_PAGE = 10;

function formatVnd(amount) {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) {
    return '0 ₫';
  }
  return `${new Intl.NumberFormat('vi-VN').format(Number(amount))} ₫`;
}

function parseErrorMessage(error, fallback) {
  if (!error?.response) {
    return 'Không thể kết nối tới máy chủ. Vui lòng thử lại sau.';
  }
  if (error.response.status === 401) {
    return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
  }
  if (error.response.status === 403) {
    return 'Bạn không có quyền thực hiện thao tác này.';
  }
  return error.response.data?.message || fallback;
}

function ProductThumbnail({ url, name }) {
  const [failed, setFailed] = useState(false);

  if (!url || failed) {
    return <div className="product-thumb product-thumb--empty">Chưa có ảnh</div>;
  }

  return (
    <div className="product-thumb">
      <img
        src={resolveAssetUrl(url)}
        alt={name}
        loading="lazy"
        onError={() => setFailed(true)}
      />
    </div>
  );
}

function ProductsPage() {
  const navigate = useNavigate();
  const location = useLocation();

  const [products, setProducts] = useState([]);
  const [meta, setMeta] = useState({
    current_page: 1,
    last_page: 1,
    per_page: PER_PAGE,
    total: 0,
    from: null,
    to: null,
  });
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pageError, setPageError] = useState('');
  const [toast, setToast] = useState({ message: '', type: 'success' });

  // Bộ lọc & phân trang
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  // Theo dõi các nút đang xử lý để khóa tránh bấm đúp
  const [busyToggleMap, setBusyToggleMap] = useState({});
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const hasLoadedOnceRef = useRef(false);

  // Nhận thông báo thành công khi vừa lưu từ trang Thêm/Sửa sản phẩm quay về.
  useEffect(() => {
    if (location.state?.toastMessage) {
      setToast({
        message: location.state.toastMessage,
        type: location.state.toastType || 'success',
      });
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.pathname, location.state, navigate]);

  // Trì hoãn 400ms khi gõ tìm kiếm để không gọi API liên tục từng ký tự.
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Tải danh mục và hãng cho 2 ô lọc.
  useEffect(() => {
    let active = true;
    Promise.all([getAdminCategories(), getAdminBrands()])
      .then(([catList, brandList]) => {
        if (!active) return;
        setCategories(catList);
        setBrands(brandList);
      })
      .catch(() => {
        // Lỗi tải danh mục/hãng không chặn việc hiển thị bảng sản phẩm.
      });
    return () => {
      active = false;
    };
  }, []);

  const fetchProducts = async ({ silent = false } = {}) => {
    if (!silent && !hasLoadedOnceRef.current) {
      setLoading(true);
    } else if (!silent) {
      setRefreshing(true);
    }
    setPageError('');

    try {
      const params = {
        page,
        per_page: PER_PAGE,
      };
      if (debouncedSearch) params.search = debouncedSearch;
      if (categoryFilter) params.category_id = categoryFilter;
      if (brandFilter) params.brand_id = brandFilter;
      if (statusFilter !== '') params.is_active = statusFilter;

      const result = await getAdminProducts(params);
      setProducts(result.data);
      setMeta(result.meta);
      hasLoadedOnceRef.current = true;
    } catch (error) {
      setPageError(
        parseErrorMessage(error, 'Không thể tải danh sách sản phẩm.')
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchProducts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, debouncedSearch, categoryFilter, brandFilter, statusFilter]);

  const hasFilters =
    searchInput.trim() !== '' ||
    categoryFilter !== '' ||
    brandFilter !== '' ||
    statusFilter !== '';

  const handleResetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setCategoryFilter('');
    setBrandFilter('');
    setStatusFilter('');
    setPage(1);
  };

  // Bật/tắt nhanh Nổi bật hoặc Đang bán ngay trên bảng (giữ nguyên bảng, chỉ khóa nút đang xử lý).
  const handleQuickToggle = async (product, field) => {
    const busyKey = `${product.id}-${field}`;
    if (busyToggleMap[busyKey]) return;

    const nextValue = !product[field];
    setBusyToggleMap((prev) => ({ ...prev, [busyKey]: true }));

    try {
      const result = await updateAdminProduct(product.id, {
        version: product.version,
        [field]: nextValue,
      });

      setProducts((prev) =>
        prev.map((item) =>
          item.id === product.id ? { ...item, [field]: nextValue, version: result.data.version } : item
        )
      );

      const label =
        field === 'is_featured'
          ? nextValue
            ? `Đã bật nổi bật cho "${product.name}".`
            : `Đã tắt nổi bật cho "${product.name}".`
          : nextValue
            ? `Đã chuyển "${product.name}" sang Đang bán.`
            : `Đã ẩn sản phẩm "${product.name}".`;

      setToast({
        type: 'success',
        message: label || result?.message || 'Cập nhật thành công.',
      });
    } catch (error) {
      if (error.response?.status === 409) {
        setPageError(parseErrorMessage(error, 'Sản phẩm đã thay đổi. Vui lòng tải lại danh sách.'));
        return;
      }
      setToast({
        type: 'error',
        message: parseErrorMessage(error, 'Không thể cập nhật sản phẩm.'),
      });
    } finally {
      setBusyToggleMap((prev) => {
        const next = { ...prev };
        delete next[busyKey];
        return next;
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isDeleting) return;

    setIsDeleting(true);
    try {
      const result = await deleteAdminProduct(deleteTarget.id);
      const deletedName = deleteTarget.name;
      setDeleteTarget(null);

      // Nếu xóa sản phẩm cuối cùng ở trang hiện tại (> 1) thì lùi về trang trước.
      if (products.length === 1 && page > 1) {
        setPage((prev) => prev - 1);
      } else {
        await fetchProducts({ silent: true });
      }

      setToast({
        type: 'success',
        message: result?.message || `Đã xóa sản phẩm "${deletedName}".`,
      });
    } catch (error) {
      setDeleteTarget(null);
      setToast({
        type: 'error',
        message: parseErrorMessage(error, 'Không thể xóa sản phẩm.'),
      });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <section>
      <header className="products-header">
        <h1 className="products-header__title">Sản phẩm</h1>
        <button
          type="button"
          className="admin-btn admin-btn--primary"
          onClick={() => navigate('/admin/products/new')}
        >
          <span aria-hidden="true">+</span>
          <span>Thêm sản phẩm</span>
        </button>
      </header>

      {pageError && (
        <div className="products-page-error" role="alert">
          <span>{pageError}</span>
          <div className="products-page-error__actions">
            <button
              type="button"
              className="products-page-error__btn"
              onClick={() => fetchProducts()}
            >
              Thử lại
            </button>
            <button
              type="button"
              className="products-page-error__btn"
              onClick={() => setPageError('')}
            >
              Đóng
            </button>
          </div>
        </div>
      )}

      <AdminTableCard
        loading={loading}
        loadingText="Đang tải danh sách sản phẩm..."
        isEmpty={!loading && products.length === 0}
        emptyTitle={
          hasFilters ? 'Không tìm thấy sản phẩm phù hợp' : 'Chưa có sản phẩm nào'
        }
        emptyDescription={
          hasFilters
            ? 'Hãy thử đổi từ khóa hoặc xóa bộ lọc đang chọn.'
            : 'Bấm "+ Thêm sản phẩm" ở góc trên bên phải để thêm xe đạp hoặc phụ kiện đầu tiên.'
        }
        emptyAction={
          hasFilters ? (
            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              onClick={handleResetFilters}
            >
              Xóa bộ lọc
            </button>
          ) : (
            <button
              type="button"
              className="admin-btn admin-btn--primary"
              onClick={() => navigate('/admin/products/new')}
            >
              + Thêm sản phẩm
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
                maxLength={255}
                className="admin-search-box__input"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Tìm theo tên hoặc đường dẫn..."
                aria-label="Tìm sản phẩm"
              />
            </div>

            <select
              className="admin-filter-select"
              value={categoryFilter}
              onChange={(event) => {
                setCategoryFilter(event.target.value);
                setPage(1);
              }}
              aria-label="Lọc theo danh mục"
            >
              <option value="">Mọi danh mục</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>

            <select
              className="admin-filter-select"
              value={brandFilter}
              onChange={(event) => {
                setBrandFilter(event.target.value);
                setPage(1);
              }}
              aria-label="Lọc theo hãng"
            >
              <option value="">Mọi hãng</option>
              {brands.map((brand) => (
                <option key={brand.id} value={brand.id}>
                  {brand.name}
                </option>
              ))}
            </select>

            <select
              className="admin-filter-select"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value);
                setPage(1);
              }}
              aria-label="Lọc theo trạng thái"
            >
              <option value="">Mọi trạng thái</option>
              <option value="1">Đang bán</option>
              <option value="0">Đang ẩn</option>
            </select>

            {hasFilters && (
              <button
                type="button"
                className="admin-filter-reset"
                onClick={handleResetFilters}
              >
                Xóa lọc
              </button>
            )}
          </>
        }
        meta={
          refreshing
            ? 'Đang cập nhật...'
            : `${meta.total} sản phẩm`
        }
      >
        <table className="admin-data-table">
          <thead>
            <tr>
              <th>Sản phẩm</th>
              <th>Danh mục</th>
              <th>Hãng</th>
              <th className="admin-data-table__th-right">Giá</th>
              <th className="admin-data-table__th-right">Tồn kho</th>
              <th>Nổi bật</th>
              <th>Trạng thái</th>
              <th className="admin-data-table__actions">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {products.map((product) => {
              const hasDiscount =
                product.sale_price !== null &&
                product.sale_price !== undefined &&
                Number(product.sale_price) < Number(product.price);
              const totalStock = Number(product.total_stock ?? 0);
              const stockClass =
                totalStock === 0
                  ? 'product-stock product-stock--out'
                  : totalStock <= 3
                    ? 'product-stock product-stock--low'
                    : 'product-stock';

              const isTogglingFeatured = Boolean(
                busyToggleMap[`${product.id}-is_featured`]
              );
              const isTogglingActive = Boolean(
                busyToggleMap[`${product.id}-is_active`]
              );

              return (
                <tr key={product.id} className="products-table__row">
                  <td>
                    <div className="product-cell">
                      <ProductThumbnail
                        url={product.thumbnail}
                        name={product.name}
                      />
                      <div className="product-cell__info">
                        <div className="product-cell__name">{product.name}</div>
                        <div className="product-cell__slug">{product.slug}</div>
                      </div>
                    </div>
                  </td>
                  <td>{product.category?.name || '—'}</td>
                  <td>{product.brand?.name || '—'}</td>
                  <td className="product-price">
                    <div className="product-price__current">
                      {formatVnd(hasDiscount ? product.sale_price : product.price)}
                    </div>
                    {hasDiscount && (
                      <div className="product-price__original">
                        {formatVnd(product.price)}
                      </div>
                    )}
                  </td>
                  <td className="admin-data-table__td-right">
                    <span className={stockClass}>{totalStock}</span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className={`product-toggle-btn ${
                        product.is_featured
                          ? 'product-toggle-btn--featured-on'
                          : 'product-toggle-btn--featured-off'
                      }`}
                      disabled={isTogglingFeatured}
                      onClick={() => handleQuickToggle(product, 'is_featured')}
                      title="Bấm để bật hoặc tắt nổi bật"
                    >
                      {isTogglingFeatured
                        ? '...'
                        : product.is_featured
                          ? 'Có'
                          : 'Không'}
                    </button>
                  </td>
                  <td>
                    <button
                      type="button"
                      className={`product-toggle-btn ${
                        product.is_active
                          ? 'product-toggle-btn--active'
                          : 'product-toggle-btn--hidden'
                      }`}
                      disabled={isTogglingActive}
                      onClick={() => handleQuickToggle(product, 'is_active')}
                      title="Bấm để chuyển Đang bán hoặc Đang ẩn"
                    >
                      {isTogglingActive
                        ? '...'
                        : product.is_active
                          ? 'Đang bán'
                          : 'Đang ẩn'}
                    </button>
                  </td>
                  <td className="admin-data-table__actions">
                    <div className="admin-data-table__action-group">
                      <AdminIconButton
                        icon="edit"
                        tooltip="Sửa"
                        ariaLabel={`Sửa sản phẩm ${product.name}`}
                        disabled={isDeleting}
                        onClick={() =>
                          navigate(`/admin/products/${product.id}/edit`)
                        }
                      />
                      <AdminIconButton
                        icon="delete"
                        tooltip="Xóa"
                        ariaLabel={`Xóa sản phẩm ${product.name}`}
                        variant="danger"
                        disabled={isDeleting}
                        onClick={() => setDeleteTarget(product)}
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <AdminPagination
          currentPage={meta.current_page}
          lastPage={meta.last_page}
          total={meta.total}
          from={meta.from}
          to={meta.to}
          itemLabel="sản phẩm"
          disabled={refreshing}
          onPageChange={(nextPage) => setPage(nextPage)}
        />
      </AdminTableCard>

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="Xác nhận xóa sản phẩm"
        message={
          deleteTarget
            ? `Bạn có chắc muốn xóa sản phẩm "${deleteTarget.name}" không? Sản phẩm sẽ được chuyển vào trạng thái xóa mềm và không hiển thị bán nữa.`
            : ''
        }
        cancelLabel="Hủy"
        confirmLabel="Xóa"
        confirmBusyLabel="Đang xóa..."
        confirmVariant="danger"
        isDeleting={isDeleting}
        onCancel={() => setDeleteTarget(null)}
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

export default ProductsPage;
