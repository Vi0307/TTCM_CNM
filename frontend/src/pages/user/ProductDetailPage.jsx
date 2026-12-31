import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { resolveAssetUrl } from '../../api/axiosClient.js';
import { fetchProductDetail, getCachedProductDetail } from '../../api/productApi.js';
import {
  AccessorySvg,
  BikeSvg,
} from '../../components/product/BikeIllustrations.jsx';
import { useCartStore } from '../../stores/cartStore.js';
import './ProductDetailPage.css';

const SPEC_LABELS = {
  chat_lieu_khung: 'Khung',
  khung: 'Khung',
  phuoc: 'Phuộc',
  bo_truyen_dong: 'Bộ truyền động',
  he_thong_phanh: 'Phanh',
  phanh: 'Phanh',
  kich_thuoc_banh: 'Bánh xe',
  kich_co_khung: 'Kích cỡ khung',
  dui_dia: 'Đùi đĩa',
  trong_luong: 'Trọng lượng',
  loai_xe: 'Loại xe',
  doi_tuong_su_dung: 'Đối tượng',
  chat_lieu: 'Chất liệu',
  thuong_hieu: 'Thương hiệu',
};

const COLOR_SWATCH_MAP = {
  đen: '#121a26',
  trắng: '#ffffff',
  'xanh dương': '#1440e0',
  'xanh ngọc': '#0d9488',
  'xanh nhạt': '#60a5fa',
  'xanh rêu': '#2c6b4f',
  'xanh lá': '#16a34a',
  xanh: '#2563eb',
  đỏ: '#dc2626',
  'xám đậm': '#475569',
  xám: '#94a3b8',
  ghi: '#64748b',
  tím: '#7c3aed',
  vàng: '#eab308',
  cam: '#ea580c',
  hồng: '#ec4899',
  bạc: '#cbd5e1',
};

function getSwatchColor(colorName) {
  const key = (colorName || '').trim().toLowerCase();
  if (COLOR_SWATCH_MAP[key]) return COLOR_SWATCH_MAP[key];
  for (const [k, hex] of Object.entries(COLOR_SWATCH_MAP)) {
    if (key.includes(k)) return hex;
  }
  return '#64748b';
}

function toSlug(text) {
  return (text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const COLOR_FILE_ALIASES = {
  bac: ['bac', 'xam', 'ghi'],
  'xam-dam': ['xam-dam', 'xam', 'ghi'],
  xam: ['xam', 'bac', 'ghi'],
  'xanh-duong': ['xanh-duong', 'xanh'],
  'xanh-nhat': ['xanh-nhat', 'xanh'],
  'xanh-ngoc': ['xanh-ngoc', 'xanh'],
  'xanh-reu': ['xanh-reu', 'xanh'],
};

function findImageIndexForColor(images, colorName) {
  if (!colorName || !Array.isArray(images) || images.length === 0) return -1;
  const colorSlug = toSlug(colorName);
  if (!colorSlug) return -1;

  const candidates = COLOR_FILE_ALIASES[colorSlug] || [
    colorSlug,
    colorSlug.split('-')[0],
  ];

  // 1. Ưu tiên khớp đúng token màu trong tên file (vd: -xanh-nhat., -trang., -den., -xam.)
  for (const token of candidates) {
    if (!token) continue;
    const idx = images.findIndex((url) => {
      const filename = (url.split('/').pop() || '').toLowerCase();
      return filename.includes(`-${token}.`) || filename.includes(`-${token}-`);
    });
    if (idx !== -1) return idx;
  }

  // 2. Nếu không có ảnh riêng mang tên màu đó, giữ về ảnh đại diện đầu tiên (-ava) thay vì nhảy sang ảnh góc chụp khác
  return 0;
}

function formatVnd(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '';
  }
  return `${new Intl.NumberFormat('vi-VN').format(Number(value))} ₫`;
}

function formatSpecLabel(key) {
  if (SPEC_LABELS[key]) return SPEC_LABELS[key];
  return key.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

function ProductDetailPage() {
  const { slug } = useParams();
  const addItem = useCartStore((state) => state.addItem);

  const [detail, setDetail] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [selectedColor, setSelectedColor] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [cartNotice, setCartNotice] = useState({ type: '', text: '' });

  useEffect(() => {
    const controller = new AbortController();

    async function loadDetail() {
      const applyDetail = (data) => {
        setDetail(data);
        setActiveImageIndex(0);
        setQuantity(1);

        const variants = data?.product?.variants || [];
        const imgs = data?.product?.images || [];
        const firstAvailable = variants.find((v) => v.stock > 0) || variants[0];
        const initColor = firstAvailable?.color || '';
        setSelectedColor(initColor);
        setSelectedSize(firstAvailable?.size || '');
        const initImgIdx = findImageIndexForColor(imgs, initColor);
        setActiveImageIndex(initImgIdx !== -1 ? initImgIdx : 0);
      };

      const cached = getCachedProductDetail(slug);
      if (cached) {
        setError('');
        setCartNotice({ type: '', text: '' });
        applyDetail(cached);
        setIsLoading(false);
        return;
      }

      try {
        setIsLoading(true);
        setError('');
        setCartNotice({ type: '', text: '' });
        const data = await fetchProductDetail(slug, controller.signal);
        applyDetail(data);
      } catch (err) {
        if (err.name !== 'CanceledError' && err.code !== 'ERR_CANCELED') {
          setError('Không tìm thấy sản phẩm hoặc lỗi kết nối máy chủ.');
        }
      } finally {
        setIsLoading(false);
      }
    }

    loadDetail();
    return () => controller.abort();
  }, [slug]);

  const product = detail?.product || null;
  const reviews = detail?.reviews || [];
  const relatedProducts = detail?.related_products || [];
  const variants = product?.variants || [];
  const images = product?.images || [];

  const uniqueColors = useMemo(
    () => Array.from(new Set(variants.map((v) => v.color).filter(Boolean))),
    [variants]
  );

  const sizeOptionsForColor = useMemo(() => {
    if (!selectedColor) return variants;
    return variants.filter((v) => v.color === selectedColor);
  }, [variants, selectedColor]);

  const activeVariant = useMemo(() => {
    return (
      variants.find(
        (v) => v.color === selectedColor && v.size === selectedSize
      ) ||
      sizeOptionsForColor[0] ||
      variants[0] ||
      null
    );
  }, [variants, sizeOptionsForColor, selectedColor, selectedSize]);

  function handleSelectColor(color) {
    setSelectedColor(color);
    const matching = variants.filter((v) => v.color === color);
    const preferred = matching.find((v) => v.stock > 0) || matching[0];
    if (preferred) {
      setSelectedSize(preferred.size);
    }
    const matchedImageIdx = findImageIndexForColor(images, color);
    if (matchedImageIdx !== -1) {
      setActiveImageIndex(matchedImageIdx);
    }
    setQuantity(1);
    setCartNotice({ type: '', text: '' });
  }

  async function handleAddToCart() {
    const isAuthenticated = Boolean(
      window.localStorage.getItem('auth_token') ||
        window.localStorage.getItem('token') ||
        window.localStorage.getItem('access_token')
    );

    if (!isAuthenticated) {
      setCartNotice({
        type: 'error',
        text: 'Vui lòng đăng nhập để thêm sản phẩm vào giỏ hàng.',
      });
      return;
    }

    if (!activeVariant || activeVariant.stock <= 0) return;

    await addItem({
      product_variant_id: activeVariant.id,
      product_id: product.id,
      quantity,
    });
    setCartNotice({
      type: 'success',
      text: 'Đã thêm sản phẩm vào giỏ hàng.',
    });
  }

  if (isLoading && !detail) {
    return (
      <section className="product-detail-page">
        <div className="shop-container">
          <div className="detail-skeleton-breadcrumb" />
          <div className="detail-hero-grid">
            <div>
              <div className="detail-gallery-main detail-skeleton-box" />
              <div className="detail-thumbs">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="detail-thumb-btn detail-skeleton-box" />
                ))}
              </div>
            </div>
            <div className="detail-skeleton-info">
              <div className="detail-skeleton-line detail-skeleton-line--sm" />
              <div className="detail-skeleton-line detail-skeleton-line--xl" />
              <div className="detail-skeleton-line detail-skeleton-line--md" />
              <div className="detail-skeleton-line detail-skeleton-line--block" />
              <div className="detail-skeleton-line detail-skeleton-line--btn" />
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (error || !product) {
    return (
      <section className="product-detail-page">
        <div className="shop-container detail-state-box">
          <p>{error || 'Không tìm thấy sản phẩm.'}</p>
          <Link to="/products" className="review-cta-btn">
            Quay lại danh sách sản phẩm
          </Link>
        </div>
      </section>
    );
  }

  const hasSale = product.sale_price !== null && product.sale_price < product.price;
  const displayPrice = hasSale ? product.sale_price : product.price;
  const discountPercent = hasSale
    ? Math.round(((product.price - product.sale_price) / product.price) * 100)
    : 0;
  const mainImage = images[activeImageIndex] || images[0] || null;
  const maxStock = activeVariant?.stock ?? 0;

  const specEntries = Object.entries(product.specifications || {});
  if (product.terrain) {
    specEntries.push(['hợp_đi_ở', product.terrain]);
  }

  return (
    <section className="product-detail-page">
      <div className="shop-container">
        <nav className="detail-breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Trang chủ</Link>
          <span>/</span>
          <Link to={product.type === 'accessory' ? '/accessories' : '/products'}>
            {product.type === 'accessory' ? 'Phụ tùng' : 'Xe đạp'}
          </Link>
          <span>/</span>
          <span>{product.name}</span>
        </nav>

        {/* 1. Gallery + Thông tin chọn mua */}
        <div className="detail-hero-grid">
          <div>
            <div className="detail-gallery-main">
              {mainImage ? (
                <img
                  src={resolveAssetUrl(mainImage)}
                  alt={product.name}
                  className="detail-gallery-img"
                />
              ) : product.type === 'accessory' ? (
                <AccessorySvg type="helmet" className="detail-gallery-svg" />
              ) : (
                <BikeSvg
                  variant="road"
                  frameColor="#1440e0"
                  className="detail-gallery-svg"
                />
              )}
            </div>

            {images.length > 1 && (
              <div className="detail-thumbs">
                {images.slice(0, 6).map((imgUrl, idx) => (
                  <button
                    key={imgUrl}
                    type="button"
                    className={`detail-thumb-btn ${
                      idx === activeImageIndex ? 'is-active' : ''
                    }`}
                    aria-label={`Ảnh ${idx + 1}`}
                    onClick={() => setActiveImageIndex(idx)}
                  >
                    <img
                      src={resolveAssetUrl(imgUrl)}
                      alt={`${product.name} - ảnh ${idx + 1}`}
                      className="detail-thumb-img"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <p className="detail-eyebrow">
              {product.brand}, {product.category_name}
            </p>
            <h1 className="detail-title">{product.name}</h1>

            <div className="detail-price-row">
              <span className="detail-price">{formatVnd(displayPrice)}</span>
              {hasSale && (
                <>
                  <span className="detail-old-price">
                    {formatVnd(product.price)}
                  </span>
                  <span className="detail-discount-badge">
                    Giảm {discountPercent}%
                  </span>
                </>
              )}
            </div>

            {product.description && (
              <p className="detail-description">{product.description}</p>
            )}

            {uniqueColors.length > 0 && (
              <div className="detail-option-block">
                <p className="detail-option-label">Màu: {selectedColor}</p>
                <div className="detail-color-list">
                  {uniqueColors.map((color) => (
                    <button
                      key={color}
                      type="button"
                      className={`detail-color-btn ${
                        selectedColor === color ? 'is-active' : ''
                      }`}
                      title={color}
                      aria-label={`Chọn màu ${color}`}
                      aria-pressed={selectedColor === color}
                      onClick={() => handleSelectColor(color)}
                    >
                      <span
                        className="detail-color-swatch"
                        style={{ backgroundColor: getSwatchColor(color) }}
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {sizeOptionsForColor.length > 0 && (
              <div className="detail-option-block">
                <p className="detail-option-label">
                  {product.type === 'accessory'
                    ? 'Chọn phiên bản / kích cỡ'
                    : 'Chọn size theo chiều cao'}
                </p>
                <div className="detail-size-grid">
                  {sizeOptionsForColor.map((variant) => {
                    const isSelected = activeVariant?.id === variant.id;
                    const isOut = variant.stock <= 0;
                    const heightText =
                      variant.min_height && variant.max_height
                        ? `Cao ${variant.min_height} đến ${variant.max_height} cm`
                        : 'Tiêu chuẩn';

                    return (
                      <button
                        key={variant.id}
                        type="button"
                        disabled={isOut}
                        className={`detail-size-card ${
                          isSelected ? 'is-active' : ''
                        }`}
                        onClick={() => {
                          setSelectedSize(variant.size);
                          setQuantity(1);
                        }}
                      >
                        <span className="detail-size-name">
                          {variant.size ? `Size ${variant.size}` : 'Tiêu chuẩn'}
                        </span>
                        <span className="detail-size-sub">
                          {isOut ? 'Hết hàng' : heightText}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <p className={`detail-stock-text ${maxStock <= 0 ? 'is-out' : ''}`}>
              {maxStock > 0
                ? `Còn ${maxStock} sản phẩm${
                    selectedSize ? ` size ${selectedSize}` : ''
                  }${selectedColor ? `, màu ${selectedColor}` : ''}`
                : 'Phiên bản này hiện đang hết hàng'}
            </p>

            <div className="detail-buy-row">
              <div className="detail-qty-stepper">
                <button
                  type="button"
                  className="detail-qty-btn"
                  aria-label="Giảm số lượng"
                  disabled={quantity <= 1 || maxStock <= 0}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                >
                  −
                </button>
                <span className="detail-qty-val">{quantity}</span>
                <button
                  type="button"
                  className="detail-qty-btn"
                  aria-label="Tăng số lượng"
                  disabled={quantity >= maxStock || maxStock <= 0}
                  onClick={() => setQuantity((q) => Math.min(maxStock, q + 1))}
                >
                  +
                </button>
              </div>

              <button
                type="button"
                className="detail-add-btn"
                disabled={maxStock <= 0}
                onClick={handleAddToCart}
              >
                {maxStock <= 0 ? 'Hết hàng' : 'Thêm vào giỏ'}
              </button>
            </div>

            {cartNotice.text && (
              <p
                className={`detail-cart-feedback ${
                  cartNotice.type === 'error' ? 'is-error' : ''
                }`}
              >
                {cartNotice.text}
                {cartNotice.type === 'success' && (
                  <Link to="/cart">Xem giỏ hàng</Link>
                )}
                {cartNotice.type === 'error' && (
                  <Link to="/login">Đăng nhập ngay</Link>
                )}
              </p>
            )}
          </div>
        </div>

        {/* 2. Thông số kỹ thuật & Đánh giá */}
        <div className="detail-info-grid">
          <div>
            <h2 className="detail-section-title">Thông số</h2>
            <table className="detail-specs-table">
              <tbody>
                {specEntries.length > 0 ? (
                  specEntries.map(([key, value]) => (
                    <tr key={key}>
                      <th>
                        {key === 'hợp_đi_ở' ? 'Hợp đi ở' : formatSpecLabel(key)}
                      </th>
                      <td>{String(value)}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <th>Thương hiệu</th>
                    <td>{product.brand}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div>
            <h2 className="detail-section-title">Đánh giá</h2>
            <div className="detail-reviews-box">
              {reviews.length > 0 ? (
                reviews.map((review) => (
                  <article key={review.id} className="detail-review-item">
                    <div className="detail-review-head">
                      <span className="detail-review-author">
                        {review.customer_name}
                      </span>
                      <span className="detail-review-meta">
                        {review.rating}/5 sao
                        {review.created_at
                          ? `, ${new Date(review.created_at).toLocaleDateString('vi-VN')}`
                          : ''}
                      </span>
                    </div>
                    <p className="detail-review-comment">{review.comment}</p>
                  </article>
                ))
              ) : (
                <p className="detail-review-note">
                  Chưa có đánh giá nào cho sản phẩm này.
                </p>
              )}
              <p className="detail-review-note">
                Bạn có thể đánh giá sau khi đơn hàng hoàn thành.
              </p>
            </div>
          </div>
        </div>

        {/* 3. Sản phẩm liên quan */}
        {relatedProducts.length > 0 && (
          <div>
            <h2 className="detail-section-title">Sản phẩm liên quan</h2>
            <div className="detail-related-grid">
              {relatedProducts.map((item) => {
                const itemSale =
                  item.sale_price !== null && item.sale_price < item.price;
                const itemPrice = itemSale ? item.sale_price : item.price;

                return (
                  <Link
                    key={item.id}
                    to={`/products/${item.slug}`}
                    className="home-product-card"
                  >
                    <div className="home-product-thumb">
                      {item.image ? (
                        <img
                          src={resolveAssetUrl(item.image)}
                          alt={item.name}
                          className="home-product-img"
                          loading="lazy"
                        />
                      ) : (
                        <BikeSvg
                          variant="city"
                          frameColor="#1440e0"
                          className="home-product-svg"
                        />
                      )}
                    </div>
                    <p className="home-product-brand">{item.brand}</p>
                    <h3 className="home-product-name">{item.name}</h3>
                    <div className="home-product-price-row">
                      <span className="home-product-price">
                        {formatVnd(itemPrice)}
                      </span>
                      {itemSale && (
                        <span className="home-product-old-price">
                          {formatVnd(item.price)}
                        </span>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export default ProductDetailPage;
