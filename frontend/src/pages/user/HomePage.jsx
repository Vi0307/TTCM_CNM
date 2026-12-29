import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { resolveAssetUrl } from '../../api/axiosClient.js';
import { fetchHomeData } from '../../api/homeApi.js';
import {
  AccessorySvg,
  BikeSvg,
} from '../../components/product/BikeIllustrations.jsx';
import { useCartStore } from '../../stores/cartStore.js';
import './HomePage.css';

const EXPANDING_BANNERS = [
  {
    id: 'mtb',
    title: 'Xe địa hình',
    subtitle: 'Lốp to, đi được đường dốc, đường đất',
    cta: 'Xem xe địa hình',
    image: '/home/xe-dia-hinh.jpg',
    to: '/products?category=mtb',
  },
  {
    id: 'road',
    title: 'Xe đua',
    subtitle: 'Nhẹ, chạy nhanh, hợp đi xa',
    cta: 'Xem xe đua',
    image: '/home/xe-dua.jpg',
    to: '/products?category=road',
  },
  {
    id: 'city',
    title: 'Xe đường phố',
    subtitle: 'Ngồi thẳng lưng, đi học, đi làm',
    cta: 'Xem xe đường phố',
    image: '/home/xe-duong-pho.jpg',
    to: '/products?category=city',
  },
  {
    id: 'folding',
    title: 'Xe gấp',
    subtitle: 'Bánh nhỏ, gấp gọn mang theo',
    cta: 'Xem xe gấp',
    image: '/home/xe-gap.jpg',
    to: '/products?category=folding',
  },
];

const FALLBACK_REVIEWS = [
  {
    id: 'pho-3',
    bike_name: 'Phố 3',
    product_slug: 'pho-3',
    rating: 5,
    quote:
      'Đi học mỗi ngày 6 km thấy nhẹ chân, yên êm, size M vừa với mình.',
    customer: 'Minh Anh, đã mua hàng',
    variant: 'city',
    color: '#2c6b4f',
  },
  {
    id: 'deo-27',
    bike_name: 'Đèo 27',
    product_slug: 'deo-27',
    rating: 4,
    quote:
      'Phuộc nhún êm, chạy đường đá dăm và leo dốc rất đầm tay lái.',
    customer: 'Quốc Bảo, đã mua hàng',
    variant: 'mtb',
    color: '#2563eb',
  },
  {
    id: 'gio-r2',
    bike_name: 'Gió R2',
    product_slug: 'gio-r2',
    rating: 5,
    quote:
      'Xe nhẹ bất ngờ, sang số mượt, cuối tuần đạp 40 km vẫn rất thoải mái.',
    customer: 'Tuấn Kiệt, đã mua hàng',
    variant: 'road',
    color: '#2563eb',
  },
];

function formatVnd(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '';
  }
  return `${new Intl.NumberFormat('vi-VN').format(Number(value))} ₫`;
}

function StarRating({ rating }) {
  return (
    <div className="review-stars" aria-label={`${rating} trên 5 sao`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <span
          key={star}
          className={`review-star ${star <= rating ? 'is-filled' : ''}`}
          aria-hidden="true"
        >
          ★
        </span>
      ))}
    </div>
  );
}

function HomePage() {
  const [activeBannerId, setActiveBannerId] = useState('mtb');
  const [isBannerPaused, setIsBannerPaused] = useState(false);
  const [featuredBikes, setFeaturedBikes] = useState([]);
  const [accessories, setAccessories] = useState([]);
  const [reviews, setReviews] = useState(FALLBACK_REVIEWS);
  const [activeReviewId, setActiveReviewId] = useState(FALLBACK_REVIEWS[0].id);
  const [isLoading, setIsLoading] = useState(true);
  const [apiError, setApiError] = useState('');
  const [addedHomeId, setAddedHomeId] = useState(null);
  const addItem = useCartStore((state) => state.addItem);

  useEffect(() => {
    const controller = new AbortController();

    async function loadHome() {
      try {
        setIsLoading(true);
        setApiError('');
        const data = await fetchHomeData(controller.signal);
        setFeaturedBikes(data.featured_bikes || []);
        setAccessories(data.accessories || []);
        if (Array.isArray(data.reviews) && data.reviews.length > 0) {
          setReviews(data.reviews);
          setActiveReviewId(data.reviews[0].id);
        }
      } catch (error) {
        if (error.name !== 'CanceledError' && error.code !== 'ERR_CANCELED') {
          setApiError('Không thể tải dữ liệu sản phẩm từ máy chủ.');
        }
      } finally {
        setIsLoading(false);
      }
    }

    loadHome();
    return () => controller.abort();
  }, []);

  const activeReview =
    reviews.find((item) => item.id === activeReviewId) || reviews[0];

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (isBannerPaused || prefersReducedMotion) return undefined;

    const timer = window.setInterval(() => {
      setActiveBannerId((currentId) => {
        const currentIndex = EXPANDING_BANNERS.findIndex(
          (item) => item.id === currentId
        );
        const nextIndex = (currentIndex + 1) % EXPANDING_BANNERS.length;
        return EXPANDING_BANNERS[nextIndex].id;
      });
    }, 4000);

    return () => window.clearInterval(timer);
  }, [isBannerPaused]);

  return (
    <>
      {/* 1. Banner chuyển động mở rộng theo dòng xe */}
      <section className="promo-section" aria-label="Khám phá các dòng xe">
        <div className="shop-container">
          <div
            className="accordion-banner"
            onMouseEnter={() => setIsBannerPaused(true)}
            onMouseLeave={() => setIsBannerPaused(false)}
            onFocus={() => setIsBannerPaused(true)}
            onBlur={() => setIsBannerPaused(false)}
          >
            {EXPANDING_BANNERS.map((item) => {
              const isActive = item.id === activeBannerId;
              return (
                <article
                  key={item.id}
                  className={`accordion-panel ${isActive ? 'is-active' : ''}`}
                  onMouseEnter={() => setActiveBannerId(item.id)}
                >
                  <div className="accordion-media">
                    <img
                      src={item.image}
                      alt={item.title}
                      className="accordion-img"
                    />
                  </div>

                  {isActive ? (
                    <div className="accordion-bar accordion-bar--active">
                      <div className="accordion-copy">
                        <h2 className="accordion-title">{item.title}</h2>
                        <p className="accordion-subtitle">{item.subtitle}</p>
                      </div>
                      <Link to={item.to} className="accordion-cta">
                        {item.cta}
                      </Link>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="accordion-bar accordion-bar--idle"
                      aria-expanded={false}
                      onClick={() => setActiveBannerId(item.id)}
                    >
                      <span className="accordion-idle-title">{item.title}</span>
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. Xe nổi bật */}
      <section className="home-section">
        <div className="shop-container">
          <div className="section-head">
            <h2 className="section-title">Xe nổi bật</h2>
            <Link to="/products" className="section-link">
              Xem tất cả xe
            </Link>
          </div>

          {apiError && <p className="home-api-error">{apiError}</p>}

          <div className="home-product-grid">
            {isLoading
              ? [1, 2, 3, 4].map((skeleton) => (
                  <div key={skeleton} className="home-product-card home-product-card--skeleton">
                    <div className="home-product-thumb" />
                    <div className="skeleton-line skeleton-line--sm" />
                    <div className="skeleton-line skeleton-line--lg" />
                  </div>
                ))
              : featuredBikes.map((bike) => {
                  const hasSale =
                    bike.sale_price !== null && bike.sale_price < bike.price;
                  const displayPrice = hasSale ? bike.sale_price : bike.price;

                  return (
                    <article key={bike.id} className="home-product-card">
                      <Link
                        to={`/products?highlight=${bike.slug}`}
                        className="home-product-link"
                      >
                        <div className="home-product-thumb">
                          {bike.image ? (
                            <img
                              src={resolveAssetUrl(bike.image)}
                              alt={bike.name}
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
                        <p className="home-product-brand">{bike.brand}</p>
                        <h3 className="home-product-name">{bike.name}</h3>
                        <div className="home-product-price-row">
                          <span className="home-product-price">
                            {formatVnd(displayPrice)}
                          </span>
                          {hasSale && (
                            <span className="home-product-old-price">
                              {formatVnd(bike.price)}
                            </span>
                          )}
                        </div>
                      </Link>
                      <div className="home-card-actions">
                        <button
                          type="button"
                          className="home-add-cart-btn"
                          onClick={() => {
                            addItem({
                              product_variant_id: bike.id * 100 + 1,
                              quantity: 1,
                              product: {
                                id: bike.id,
                                name: bike.name,
                                slug: bike.slug,
                                price: bike.price,
                                sale_price: bike.sale_price,
                                category_type: 'bicycle',
                                illustration: 'road',
                                frame_color: '#1440e0',
                                image_url: bike.image || null,
                              },
                              variant: {
                                id: bike.id * 100 + 1,
                                size: 'M',
                                color: 'tiêu chuẩn',
                                stock: 10,
                              },
                            });
                            setAddedHomeId(`bike-${bike.id}`);
                          }}
                        >
                          {addedHomeId === `bike-${bike.id}`
                            ? 'Đã thêm vào giỏ ✓'
                            : 'Thêm vào giỏ'}
                        </button>
                        {addedHomeId === `bike-${bike.id}` && (
                          <Link to="/cart" className="home-view-cart-link">
                            Xem giỏ hàng
                          </Link>
                        )}
                      </div>
                    </article>
                  );
                })}
          </div>
        </div>
      </section>

      {/* 3. Phụ tùng nổi bật */}
      <section className="accessories-section">
        <div className="shop-container">
          <div className="accessories-box">
            <div className="accessories-cta-panel">
              <h2 className="accessories-cta-title">
                Bạn muốn thay thế lại phụ tùng cho em xe đạp của mình ?
              </h2>
              <Link to="/accessories" className="btn-white">
                Xem phụ tùng
              </Link>
            </div>

            <div className="accessories-list">
              {accessories.map((item) => {
                const hasSale =
                  item.sale_price !== null && item.sale_price < item.price;
                const displayPrice = hasSale ? item.sale_price : item.price;

                return (
                  <article key={item.id} className="accessory-item">
                    <Link
                      to={`/accessories?highlight=${item.slug}`}
                      className="home-product-link"
                    >
                      <div className="accessory-visual">
                        {item.image ? (
                          <img
                            src={resolveAssetUrl(item.image)}
                            alt={item.name}
                            className="accessory-img"
                            loading="lazy"
                          />
                        ) : (
                          <AccessorySvg type="helmet" className="accessory-svg" />
                        )}
                      </div>
                      <h3 className="accessory-name">{item.name}</h3>
                      <p className="accessory-price">{formatVnd(displayPrice)}</p>
                    </Link>
                    <div className="home-card-actions">
                      <button
                        type="button"
                        className="home-add-cart-btn"
                        onClick={() => {
                          addItem({
                            product_variant_id: item.id * 100 + 2,
                            quantity: 1,
                            product: {
                              id: item.id,
                              name: item.name,
                              slug: item.slug,
                              price: item.price,
                              sale_price: item.sale_price,
                              category_type: 'accessory',
                              illustration: 'helmet',
                              frame_color: '#1440e0',
                              image_url: item.image || null,
                            },
                            variant: {
                              id: item.id * 100 + 2,
                              size: 'M',
                              color: 'tiêu chuẩn',
                              stock: 15,
                            },
                          });
                          setAddedHomeId(`acc-${item.id}`);
                        }}
                      >
                        {addedHomeId === `acc-${item.id}`
                          ? 'Đã thêm vào giỏ ✓'
                          : 'Thêm vào giỏ'}
                      </button>
                      {addedHomeId === `acc-${item.id}` && (
                        <Link to="/cart" className="home-view-cart-link">
                          Xem giỏ hàng
                        </Link>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 4. Đánh giá từ khách đã mua */}
      <section className="home-section">
        <div className="shop-container">
          <div className="section-head">
            <h2 className="section-title">Khách mua rồi nói gì</h2>
          </div>

          <div className="reviews-grid">
            <article className="review-featured-card">
              <StarRating rating={activeReview.rating} />
              <blockquote className="review-quote">
                “{activeReview.quote}”
              </blockquote>
              <p className="review-author">{activeReview.customer}</p>

              <div className="review-featured-footer">
                <Link
                  to={`/products?highlight=${activeReview.product_slug}`}
                  className="review-cta-btn"
                >
                  Xem {activeReview.bike_name}
                </Link>
                {activeReview.image ? (
                  <img
                    src={resolveAssetUrl(activeReview.image)}
                    alt={activeReview.bike_name}
                    className="review-featured-img"
                  />
                ) : (
                  <BikeSvg
                    variant={activeReview.variant || 'city'}
                    frameColor={activeReview.color || '#2c6b4f'}
                    className="review-featured-svg"
                  />
                )}
              </div>
            </article>

            <div className="review-list" role="tablist" aria-label="Chọn đánh giá sản phẩm">
              {reviews.map((item) => {
                const isSelected = item.id === activeReview.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    className={`review-list-item ${isSelected ? 'is-active' : ''}`}
                    onClick={() => setActiveReviewId(item.id)}
                  >
                    {item.image ? (
                      <img
                        src={resolveAssetUrl(item.image)}
                        alt={item.bike_name}
                        className="review-thumb-img"
                      />
                    ) : (
                      <BikeSvg
                        variant={item.variant || 'city'}
                        frameColor={item.color || '#2c6b4f'}
                        className="review-thumb-svg"
                      />
                    )}
                    <div className="review-item-meta">
                      <StarRating rating={item.rating} />
                      <p className="review-item-title">{item.bike_name}</p>
                      <p className="review-item-author">{item.customer}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

export default HomePage;
