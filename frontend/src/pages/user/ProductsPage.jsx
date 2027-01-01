import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams, useOutletContext } from 'react-router-dom';
import { resolveAssetUrl } from '../../api/axiosClient.js';
import { fetchProducts, getCachedProducts } from '../../api/productApi.js';
import {
  AccessorySvg,
  BikeSvg,
} from '../../components/product/BikeIllustrations.jsx';
import { useCartStore } from '../../stores/cartStore.js';
import './ProductsPage.css';

const PER_PAGE = 9; // 3 cột x 3 dòng mỗi trang

const PRICE_RANGES = [
  { id: 'under-5', label: 'Dưới 5 triệu' },
  { id: '5-to-15', label: '5 đến 15 triệu' },
  { id: 'over-15', label: 'Trên 15 triệu' },
];

function formatVnd(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '';
  }
  return `${new Intl.NumberFormat('vi-VN').format(Number(value))} ₫`;
}

function getStockLabel(stock) {
  if (stock <= 0) return { text: 'Hết hàng', className: 'is-out' };
  if (stock <= 2) return { text: `Còn ${stock} chiếc`, className: 'is-low' };
  return { text: 'Còn hàng', className: '' };
}

function ProductsPage() {
  const { isAdmin } = useOutletContext();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const isAccessoryRoute = location.pathname.startsWith('/accessories');
  const productType = isAccessoryRoute ? 'accessory' : 'bicycle';

  const [selectedCategories, setSelectedCategories] = useState([]);
  const [selectedPrices, setSelectedPrices] = useState([]);
  const [selectedBrands, setSelectedBrands] = useState([]);
  const [sortBy, setSortBy] = useState('newest');
  const [page, setPage] = useState(1);
  const [addedId, setAddedId] = useState(null);
  const [addError, setAddError] = useState('');
  const addItem = useCartStore((state) => state.addItem);

  const [products, setProducts] = useState([]);
  const [pagination, setPagination] = useState({
    current_page: 1,
    last_page: 1,
    per_page: PER_PAGE,
    total: 0,
  });
  const [categoryOptions, setCategoryOptions] = useState([]);
  const [brandOptions, setBrandOptions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [apiError, setApiError] = useState('');

  const searchKeyword = (searchParams.get('q') || '').trim();

  // Đồng bộ filter khi chuyển từ dropdown header hoặc URL (?category=...&brand=...)
  useEffect(() => {
    const catParam = searchParams.get('category');
    const brandParam = searchParams.get('brand');
    setSelectedCategories(catParam ? [catParam] : []);
    setSelectedBrands(brandParam ? [brandParam] : []);
    setSelectedPrices([]);
    setPage(1);
  }, [location.pathname, searchParams]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadProducts() {
      const params = {
        type: productType,
        sort: sortBy,
        page,
        per_page: PER_PAGE,
      };
      if (selectedCategories.length > 0) {
        params.category = selectedCategories.join(',');
      }
      if (selectedBrands.length > 0) {
        params.brand = selectedBrands.join(',');
      }
      if (selectedPrices.length > 0) {
        params.price = selectedPrices.join(',');
      }
      if (searchKeyword) {
        params.q = searchKeyword;
      }

      const cached = getCachedProducts(params);
      if (cached) {
        setProducts(cached.items || []);
        setPagination(
          cached.pagination || {
            current_page: 1,
            last_page: 1,
            per_page: PER_PAGE,
            total: (cached.items || []).length,
          }
        );
        setCategoryOptions(cached.filters?.categories || []);
        setBrandOptions(cached.filters?.brands || []);
        setIsLoading(false);
        return;
      }

      try {
        setIsLoading(true);
        setApiError('');

        const data = await fetchProducts(params, controller.signal);
        setProducts(data.items || []);
        setPagination(
          data.pagination || {
            current_page: 1,
            last_page: 1,
            per_page: PER_PAGE,
            total: (data.items || []).length,
          }
        );
        setCategoryOptions(data.filters?.categories || []);
        setBrandOptions(data.filters?.brands || []);
      } catch (error) {
        if (error.name !== 'CanceledError' && error.code !== 'ERR_CANCELED') {
          setApiError('Không thể tải danh sách sản phẩm từ máy chủ.');
        }
      } finally {
        setIsLoading(false);
      }
    }

    loadProducts();
    return () => controller.abort();
  }, [
    productType,
    selectedCategories,
    selectedBrands,
    selectedPrices,
    searchKeyword,
    sortBy,
    page,
  ]);

  function toggleValue(setList, value) {
    setPage(1);
    setList((prev) =>
      prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value]
    );
  }

  function handleClearFilters() {
    setSelectedCategories([]);
    setSelectedPrices([]);
    setSelectedBrands([]);
    setPage(1);
    if (searchParams.toString()) {
      navigate(isAccessoryRoute ? '/accessories' : '/products');
    }
  }

  function handlePageChange(nextPage) {
    if (nextPage < 1 || nextPage > pagination.last_page || nextPage === page) {
      return;
    }
    setPage(nextPage);
    if (window.scrollY > 120) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }

  return (
    <section className="products-page">
      <div className="shop-container products-layout">
        {/* Bộ lọc bên trái */}
        <aside className="products-sidebar" aria-label="Bộ lọc sản phẩm">
          <div className="type-switch" role="tablist" aria-label="Loại sản phẩm">
            <button
              type="button"
              role="tab"
              aria-selected={!isAccessoryRoute}
              className={`type-switch-btn ${!isAccessoryRoute ? 'is-active' : ''}`}
              onClick={() => navigate('/products')}
            >
              Xe đạp
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isAccessoryRoute}
              className={`type-switch-btn ${isAccessoryRoute ? 'is-active' : ''}`}
              onClick={() => navigate('/accessories')}
            >
              Phụ tùng
            </button>
          </div>

          <div className="filter-group">
            <h2 className="filter-group-title">
              {isAccessoryRoute ? 'Loại phụ tùng' : 'Loại xe'}
            </h2>
            <div className="filter-options">
              {categoryOptions.map((cat) => (
                <label key={cat.slug} className="filter-checkbox-label">
                  <input
                    type="checkbox"
                    className="filter-checkbox"
                    checked={selectedCategories.includes(cat.slug)}
                    onChange={() => toggleValue(setSelectedCategories, cat.slug)}
                  />
                  <span>{cat.name}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="filter-group">
            <h2 className="filter-group-title">Giá</h2>
            <div className="filter-options">
              {PRICE_RANGES.map((range) => (
                <label key={range.id} className="filter-checkbox-label">
                  <input
                    type="checkbox"
                    className="filter-checkbox"
                    checked={selectedPrices.includes(range.id)}
                    onChange={() => toggleValue(setSelectedPrices, range.id)}
                  />
                  <span>{range.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="filter-group">
            <h2 className="filter-group-title">Hãng</h2>
            <div className="filter-options">
              {brandOptions.map((brand) => (
                <label key={brand.slug} className="filter-checkbox-label">
                  <input
                    type="checkbox"
                    className="filter-checkbox"
                    checked={selectedBrands.includes(brand.slug)}
                    onChange={() => toggleValue(setSelectedBrands, brand.slug)}
                  />
                  <span>{brand.name}</span>
                </label>
              ))}
            </div>
          </div>

          <button
            type="button"
            className="clear-filters-btn"
            onClick={handleClearFilters}
          >
            Bỏ hết bộ lọc
          </button>
        </aside>

        {/* Danh sách sản phẩm bên phải */}
        <div>
          <div className="products-main-head">
            <div>
              <h1 className="products-title">
                {isAccessoryRoute ? 'Phụ tùng' : 'Xe đạp'}
              </h1>
              <p className="products-count">
                {isLoading ? 'Đang tải...' : `${pagination.total} sản phẩm`}
                {searchKeyword ? ` cho từ khóa "${searchKeyword}"` : ''}
              </p>
            </div>

            <div className="products-sort-wrap">
              <label htmlFor="products-sort" className="products-sort-label">
                Sắp xếp
              </label>
              <select
                id="products-sort"
                className="products-sort-select"
                value={sortBy}
                onChange={(event) => {
                  setSortBy(event.target.value);
                  setPage(1);
                }}
              >
                <option value="newest">Mới nhất</option>
                <option value="price-asc">Giá tăng dần</option>
                <option value="price-desc">Giá giảm dần</option>
              </select>
            </div>
          </div>

          {apiError && <p className="products-api-error">{apiError}</p>}

          {isLoading && products.length === 0 ? (
            <div className="catalog-grid">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((skeleton) => (
                <div key={skeleton} className="catalog-card">
                  <div className="catalog-thumb" />
                  <div className="catalog-skeleton-line catalog-skeleton-line--sm" />
                  <div className="catalog-skeleton-line catalog-skeleton-line--lg" />
                </div>
              ))}
            </div>
          ) : products.length === 0 ? (
            <div className="products-empty">
              <p>Không tìm thấy sản phẩm phù hợp với bộ lọc hiện tại.</p>
              <button
                type="button"
                className="clear-filters-btn"
                onClick={handleClearFilters}
              >
                Xem tất cả {isAccessoryRoute ? 'phụ tùng' : 'xe đạp'}
              </button>
            </div>
          ) : (
            <>
              <div className="catalog-grid">
                {products.map((item) => {
                  const hasSale =
                    item.sale_price !== null && item.sale_price < item.price;
                  const displayPrice = hasSale ? item.sale_price : item.price;
                  const stockInfo = getStockLabel(item.stock);

                  return (
                    <article
                      key={item.id}
                      className={`catalog-card ${
                        item.stock <= 0 ? 'is-out-of-stock' : ''
                      }`}
                    >
                      <Link
                        to={`/products/${item.slug}`}
                        className="catalog-card-link"
                      >
                        <div className="catalog-thumb">
                          {item.image ? (
                            <img
                              src={resolveAssetUrl(item.image)}
                              alt={item.name}
                              className="catalog-img"
                            />
                          ) : item.type === 'bicycle' ? (
                            <BikeSvg
                              variant="city"
                              frameColor="#1440e0"
                              className="catalog-svg"
                            />
                          ) : (
                            <AccessorySvg type="helmet" className="catalog-svg" />
                          )}
                        </div>
                        <p className="catalog-brand">{item.brand}</p>
                        <h2 className="catalog-name">{item.name}</h2>
                        <div className="catalog-price-row">
                          <span className="catalog-price">
                            {formatVnd(displayPrice)}
                          </span>
                          {hasSale && (
                            <span className="catalog-old-price">
                              {formatVnd(item.price)}
                            </span>
                          )}
                        </div>
                        <p className={`catalog-stock ${stockInfo.className}`}>
                          {stockInfo.text}
                        </p>
                      </Link>

                      {!isAdmin && (
                        <div className="catalog-card-actions">
                          <button
                            type="button"
                            className="catalog-add-cart-btn"
                            disabled={item.stock <= 0}
                            onClick={async () => {
                              const message = await addItem({
                                product_id: item.id,
                                quantity: 1,
                              });
                              setAddError(message);
                              setAddedId(item.id);
                            }}
                          >
                            {item.stock <= 0
                              ? 'Hết hàng'
                              : !addError && addedId === item.id
                                ? 'Đã thêm vào giỏ ✓'
                                : 'Thêm vào giỏ'}
                          </button>
                          {addedId === item.id && addError && <span role="alert">{addError}</span>}
                          {!addError && addedId === item.id && (
                            <Link to="/cart" className="catalog-view-cart-link">
                              Xem giỏ hàng
                            </Link>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>

              {pagination.last_page > 1 && (
                <nav className="products-pagination" aria-label="Phân trang sản phẩm">
                  <button
                    type="button"
                    className="page-btn"
                    disabled={pagination.current_page <= 1}
                    aria-label="Trang trước"
                    onClick={() => handlePageChange(pagination.current_page - 1)}
                  >
                    ‹
                  </button>

                  {Array.from(
                    { length: pagination.last_page },
                    (_, index) => index + 1
                  ).map((pageNum) => (
                    <button
                      key={pageNum}
                      type="button"
                      className={`page-btn ${
                        pageNum === pagination.current_page ? 'is-active' : ''
                      }`}
                      aria-current={
                        pageNum === pagination.current_page ? 'page' : undefined
                      }
                      onClick={() => handlePageChange(pageNum)}
                    >
                      {pageNum}
                    </button>
                  ))}

                  <button
                    type="button"
                    className="page-btn"
                    disabled={pagination.current_page >= pagination.last_page}
                    aria-label="Trang sau"
                    onClick={() => handlePageChange(pagination.current_page + 1)}
                  >
                    ›
                  </button>
                </nav>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

export default ProductsPage;
