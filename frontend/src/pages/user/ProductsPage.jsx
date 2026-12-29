import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AccessorySvg,
  BikeSvg,
} from '../../components/product/BikeIllustrations.jsx';
import { useCartStore } from '../../stores/cartStore.js';
import './ProductsPage.css';

const BICYCLE_CATEGORIES = [
  { slug: 'xe-dap-dia-hinh', name: 'Xe đạp địa hình' },
  { slug: 'xe-dap-dua', name: 'Xe đạp đua' },
  { slug: 'xe-dap-duong-pho', name: 'Xe đạp đường phố' },
  { slug: 'xe-dap-gap', name: 'Xe đạp gấp' },
];

const ACCESSORY_CATEGORIES = [
  { slug: 'bo-khung', name: 'Bộ khung' },
  { slug: 'bo-phanh', name: 'Bộ phanh' },
  { slug: 'bo-truyen-dong', name: 'Bộ truyền động' },
  { slug: 'ghi-dong', name: 'Ghi đông' },
];

const BICYCLE_BRANDS = [
  { slug: 'merida', name: 'Merida' },
  { slug: 'chevaux', name: 'Chevaux' },
  { slug: 'calli', name: 'Calli' },
  { slug: 'dahon', name: 'Dahon' },
];

const ACCESSORY_BRANDS = [
  { slug: 'shimano', name: 'Shimano' },
  { slug: 'quick', name: 'Quick' },
  { slug: 'nesto', name: 'Nesto' },
  { slug: 'promax', name: 'Promax' },
];

const PRICE_RANGES = [
  { id: 'under-5', label: 'Dưới 5 triệu', min: 0, max: 5_000_000 },
  { id: '5-to-15', label: '5 đến 15 triệu', min: 5_000_000, max: 15_000_000 },
  { id: 'over-15', label: 'Trên 15 triệu', min: 15_000_000, max: Infinity },
];

const MOCK_PRODUCTS = [
  {
    id: 1,
    type: 'bicycle',
    brand: 'Merida',
    brandSlug: 'merida',
    categorySlug: 'xe-dap-dia-hinh',
    name: 'Merida Warrior 300',
    slug: 'xe-dap-dia-hinh-merida-warrior-300',
    price: 8990000,
    salePrice: null,
    stock: 8,
    variant: 'mtb',
    color: '#1440e0',
  },
  {
    id: 2,
    type: 'bicycle',
    brand: 'Merida',
    brandSlug: 'merida',
    categorySlug: 'xe-dap-dia-hinh',
    name: 'Merida Warrior 500',
    slug: 'xe-dap-dia-hinh-merida-warrior-500',
    price: 11390000,
    salePrice: 10490000,
    stock: 2,
    variant: 'mtb',
    color: '#dc4b2a',
  },
  {
    id: 3,
    type: 'bicycle',
    brand: 'Calli',
    brandSlug: 'calli',
    categorySlug: 'xe-dap-dia-hinh',
    name: 'Calli 5900',
    slug: 'xe-dap-dia-hinh-calli-5900',
    price: 7400000,
    salePrice: null,
    stock: 5,
    variant: 'mtb',
    color: '#2c6b4f',
  },
  {
    id: 4,
    type: 'bicycle',
    brand: 'Merida',
    brandSlug: 'merida',
    categorySlug: 'xe-dap-dua',
    name: 'Merida Scultura 6000',
    slug: 'xe-dap-dua-merida-scultura-6000',
    price: 28900000,
    salePrice: 25900000,
    stock: 4,
    variant: 'road',
    color: '#1440e0',
  },
  {
    id: 5,
    type: 'bicycle',
    brand: 'Calli',
    brandSlug: 'calli',
    categorySlug: 'xe-dap-dua',
    name: 'Calli Super R-One',
    slug: 'xe-dap-dua-calli-super-r-one',
    price: 12900000,
    salePrice: null,
    stock: 6,
    variant: 'road',
    color: '#1e293b',
  },
  {
    id: 6,
    type: 'bicycle',
    brand: 'Calli',
    brandSlug: 'calli',
    categorySlug: 'xe-dap-duong-pho',
    name: 'Calli S4000',
    slug: 'xe-dap-calli-s4000',
    price: 5990000,
    salePrice: 5490000,
    stock: 10,
    variant: 'city',
    color: '#2c6b4f',
  },
  {
    id: 7,
    type: 'bicycle',
    brand: 'Chevaux',
    brandSlug: 'chevaux',
    categorySlug: 'xe-dap-duong-pho',
    name: 'Chevaux AK Pro',
    slug: 'xe-dap-chevaux-ak-pro',
    price: 8200000,
    salePrice: null,
    stock: 7,
    variant: 'city',
    color: '#1440e0',
  },
  {
    id: 8,
    type: 'bicycle',
    brand: 'Chevaux',
    brandSlug: 'chevaux',
    categorySlug: 'xe-dap-duong-pho',
    name: 'Chevaux TK Pro',
    slug: 'xe-dap-chevaux-tk-pro',
    price: 6850000,
    salePrice: null,
    stock: 3,
    variant: 'city',
    color: '#dc4b2a',
  },
  {
    id: 9,
    type: 'bicycle',
    brand: 'Dahon',
    brandSlug: 'dahon',
    categorySlug: 'xe-dap-gap',
    name: 'Dahon K3 2027',
    slug: 'xe-dap-gap-dahon-k3-2027',
    price: 14500000,
    salePrice: null,
    stock: 5,
    variant: 'kids',
    color: '#e5a91a',
  },
  {
    id: 10,
    type: 'bicycle',
    brand: 'Dahon',
    brandSlug: 'dahon',
    categorySlug: 'xe-dap-gap',
    name: 'Dahon Dream D6',
    slug: 'xe-dap-gap-dahon-dream-d6',
    price: 4650000,
    salePrice: null,
    stock: 9,
    variant: 'kids',
    color: '#1440e0',
  },
  {
    id: 11,
    type: 'bicycle',
    brand: 'Dahon',
    brandSlug: 'dahon',
    categorySlug: 'xe-dap-gap',
    name: 'Dahon Boardwalk D8',
    slug: 'xe-dap-gap-dahon-boardwalk-d8',
    price: 11900000,
    salePrice: null,
    stock: 2,
    variant: 'kids',
    color: '#2c6b4f',
  },
  {
    id: 12,
    type: 'bicycle',
    brand: 'Merida',
    brandSlug: 'merida',
    categorySlug: 'xe-dap-dua',
    name: 'Merida Scultura 8000',
    slug: 'xe-dap-dua-merida-scultura-8000',
    price: 34500000,
    salePrice: null,
    stock: 0,
    variant: 'road',
    color: '#dc4b2a',
  },
  // Phụ tùng mẫu
  {
    id: 101,
    type: 'accessory',
    brand: 'Nesto',
    brandSlug: 'nesto',
    categorySlug: 'bo-khung',
    name: 'Khung Carbon Nesto Ostrich',
    slug: 'khung-carbon-nesto-ostrich',
    price: 16500000,
    salePrice: null,
    stock: 4,
    accessoryType: 'helmet',
  },
  {
    id: 102,
    type: 'accessory',
    brand: 'Quick',
    brandSlug: 'quick',
    categorySlug: 'bo-khung',
    name: 'Bộ Khung Quick Blade T1000',
    slug: 'bo-khung-quick-blade-t1000',
    price: 14200000,
    salePrice: 12900000,
    stock: 2,
    accessoryType: 'helmet',
  },
  {
    id: 103,
    type: 'accessory',
    brand: 'Shimano',
    brandSlug: 'shimano',
    categorySlug: 'bo-phanh',
    name: 'Bộ Phanh Dầu Shimano MT200',
    slug: 'bo-phanh-dau-shimano-mt200',
    price: 1150000,
    salePrice: null,
    stock: 15,
    accessoryType: 'lock',
  },
  {
    id: 104,
    type: 'accessory',
    brand: 'Shimano',
    brandSlug: 'shimano',
    categorySlug: 'bo-phanh',
    name: 'Bộ Phanh Shimano Deore XT M8100',
    slug: 'bo-phanh-shimano-deore-xt-m8100',
    price: 4850000,
    salePrice: null,
    stock: 6,
    accessoryType: 'lock',
  },
  {
    id: 105,
    type: 'accessory',
    brand: 'Shimano',
    brandSlug: 'shimano',
    categorySlug: 'bo-truyen-dong',
    name: 'Bộ Truyền Động Shimano 105 R7120',
    slug: 'bo-truyen-dong-shimano-105-r7120',
    price: 13800000,
    salePrice: null,
    stock: 3,
    accessoryType: 'light',
  },
  {
    id: 106,
    type: 'accessory',
    brand: 'Promax',
    brandSlug: 'promax',
    categorySlug: 'ghi-dong',
    name: 'Ghi Đông Cuộc Promend Trơn',
    slug: 'ghi-dong-cuoc-promend-tron',
    price: 650000,
    salePrice: null,
    stock: 0,
    accessoryType: 'bottle',
  },
];

function formatVnd(value) {
  return `${new Intl.NumberFormat('vi-VN').format(value)} ₫`;
}

function getStockLabel(stock) {
  if (stock <= 0) return { text: 'Hết hàng', className: 'is-out' };
  if (stock <= 2) return { text: `Còn ${stock} chiếc`, className: 'is-low' };
  return { text: 'Còn hàng', className: '' };
}

function ProductsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const isAccessoryRoute = location.pathname.startsWith('/accessories');
  const productType = isAccessoryRoute ? 'accessory' : 'bicycle';

  const [selectedCategories, setSelectedCategories] = useState([]);
  const [selectedPrices, setSelectedPrices] = useState([]);
  const [selectedBrands, setSelectedBrands] = useState([]);
  const [sortBy, setSortBy] = useState('newest');
  const [addedId, setAddedId] = useState(null);
  const addItem = useCartStore((state) => state.addItem);

  const searchKeyword = (searchParams.get('q') || '').trim().toLowerCase();

  // Đồng bộ filter khi chuyển từ dropdown header hoặc URL (?category=...&brand=...)
  useEffect(() => {
    const catParam = searchParams.get('category');
    const brandParam = searchParams.get('brand');
    setSelectedCategories(catParam ? [catParam] : []);
    setSelectedBrands(brandParam ? [brandParam] : []);
    setSelectedPrices([]);
  }, [location.pathname, searchParams]);

  const categoryOptions = isAccessoryRoute
    ? ACCESSORY_CATEGORIES
    : BICYCLE_CATEGORIES;
  const brandOptions = isAccessoryRoute ? ACCESSORY_BRANDS : BICYCLE_BRANDS;

  function toggleValue(list, setList, value) {
    setList((prev) =>
      prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value]
    );
  }

  function handleClearFilters() {
    setSelectedCategories([]);
    setSelectedPrices([]);
    setSelectedBrands([]);
    if (searchParams.toString()) {
      navigate(isAccessoryRoute ? '/accessories' : '/products');
    }
  }

  const filteredProducts = useMemo(() => {
    const list = MOCK_PRODUCTS.filter((item) => {
      if (item.type !== productType) return false;

      if (
        selectedCategories.length > 0 &&
        !selectedCategories.includes(item.categorySlug)
      ) {
        return false;
      }

      if (
        selectedBrands.length > 0 &&
        !selectedBrands.includes(item.brandSlug)
      ) {
        return false;
      }

      if (selectedPrices.length > 0) {
        const effectivePrice = item.salePrice ?? item.price;
        const matchesAnyRange = selectedPrices.some((rangeId) => {
          const range = PRICE_RANGES.find((r) => r.id === rangeId);
          return (
            range && effectivePrice >= range.min && effectivePrice < range.max
          );
        });
        if (!matchesAnyRange) return false;
      }

      if (searchKeyword) {
        const haystack = `${item.name} ${item.brand}`.toLowerCase();
        if (!haystack.includes(searchKeyword)) return false;
      }

      return true;
    });

    if (sortBy === 'price-asc') {
      return [...list].sort(
        (a, b) => (a.salePrice ?? a.price) - (b.salePrice ?? b.price)
      );
    }

    if (sortBy === 'price-desc') {
      return [...list].sort(
        (a, b) => (b.salePrice ?? b.price) - (a.salePrice ?? a.price)
      );
    }

    return list;
  }, [
    productType,
    selectedCategories,
    selectedBrands,
    selectedPrices,
    searchKeyword,
    sortBy,
  ]);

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
                    onChange={() =>
                      toggleValue(selectedCategories, setSelectedCategories, cat.slug)
                    }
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
                    onChange={() =>
                      toggleValue(selectedPrices, setSelectedPrices, range.id)
                    }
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
                    onChange={() =>
                      toggleValue(selectedBrands, setSelectedBrands, brand.slug)
                    }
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
                {filteredProducts.length} sản phẩm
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
                onChange={(event) => setSortBy(event.target.value)}
              >
                <option value="newest">Mới nhất</option>
                <option value="price-asc">Giá tăng dần</option>
                <option value="price-desc">Giá giảm dần</option>
              </select>
            </div>
          </div>

          {filteredProducts.length === 0 ? (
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
            <div className="catalog-grid">
              {filteredProducts.map((item) => {
                const hasSale =
                  item.salePrice !== null && item.salePrice < item.price;
                const displayPrice = hasSale ? item.salePrice : item.price;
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
                        {item.type === 'bicycle' ? (
                          <BikeSvg
                            variant={item.variant}
                            frameColor={item.color}
                            className="catalog-svg"
                          />
                        ) : (
                          <AccessorySvg
                            type={item.accessoryType}
                            className="catalog-svg"
                          />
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

                    <div className="catalog-card-actions">
                      <button
                        type="button"
                        className="catalog-add-cart-btn"
                        disabled={item.stock <= 0}
                        onClick={() => {
                          addItem({
                            product_variant_id: item.id * 100 + 1,
                            quantity: 1,
                            product: {
                              id: item.id,
                              name: item.name,
                              slug: item.slug,
                              price: item.price,
                              sale_price: item.salePrice,
                              category_type: item.type,
                              illustration:
                                item.type === 'bicycle'
                                  ? item.variant
                                  : item.accessoryType,
                              frame_color: item.color || '#1440e0',
                              image_url: null,
                            },
                            variant: {
                              id: item.id * 100 + 1,
                              size: 'M',
                              color: item.type === 'bicycle' ? 'tiêu chuẩn' : 'tiêu chuẩn',
                              stock: item.stock,
                            },
                          });
                          setAddedId(item.id);
                        }}
                      >
                        {item.stock <= 0
                          ? 'Hết hàng'
                          : addedId === item.id
                            ? 'Đã thêm vào giỏ ✓'
                            : 'Thêm vào giỏ'}
                      </button>
                      {addedId === item.id && (
                        <Link to="/cart" className="catalog-view-cart-link">
                          Xem giỏ hàng
                        </Link>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default ProductsPage;
