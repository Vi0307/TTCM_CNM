import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { fetchNavigationData } from '../api/homeApi.js';
import ChatbotWidget from '../components/chatbot/ChatbotWidget.jsx';
import { useCartStore } from '../stores/cartStore.js';
import useAuthStore from '../stores/useAuthStore.js';
import './UserLayout.css';

function UserLayout() {
  const [searchTerm, setSearchTerm] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const { user, token, logout } = useAuthStore();
  const isAdmin = user?.role === 'admin';
  const checkingUser = Boolean(token && !user);
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const isPreviewProfile =
    location.pathname === '/profile' &&
    searchParams.get('preview') === '1' &&
    !token &&
    !user;
  const displayUser = user || (isPreviewProfile ? { name: 'Nguyễn Văn An' } : null);
  const isAuthenticated = Boolean(token || user || isPreviewProfile);
  const previewSuffix = isPreviewProfile ? '&preview=1' : '';
  const previewOnlyQuery = isPreviewProfile ? '?preview=1' : '';
  const [openNavMenu, setOpenNavMenu] = useState(null); // 'bikes' | 'accessories' | null
  const [bicycleCategories, setBicycleCategories] = useState([]);
  const [accessoryCategories, setAccessoryCategories] = useState([]);
  const [hoveredBikeCatSlug, setHoveredBikeCatSlug] = useState('');

  const accountMenuRef = useRef(null);
  const navRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);
  const fetchCart = useCartStore((state) => state.fetchCart);
  const cartTotalCount = useCartStore((state) =>
    state.items.reduce((sum, item) => sum + item.quantity, 0)
  );

  useEffect(() => {
    if (checkingUser || isAdmin) return;
    const controller = new AbortController();
    fetchCart(controller.signal);
    return () => controller.abort();
  }, [fetchCart, checkingUser, isAdmin]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadNav() {
      try {
        const data = await fetchNavigationData(controller.signal);
        const bikes = data.bicycle_categories || [];
        const accessories = data.accessory_categories || [];
        setBicycleCategories(bikes);
        setAccessoryCategories(accessories);
        if (bikes.length > 0) {
          setHoveredBikeCatSlug(bikes[0].slug);
        }
      } catch {
        // Giữ menu cơ bản nếu chưa kết nối được API
      }
    }

    loadNav();
    return () => controller.abort();
  }, []);

  async function handleLogout() {
    await logout();
    setAccountMenuOpen(false);
    navigate('/');
  }

  useEffect(() => {
    if (!accountMenuOpen && !openNavMenu) return;

    function handleClickOutside(event) {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target)) {
        setAccountMenuOpen(false);
      }
      if (navRef.current && !navRef.current.contains(event.target)) {
        setOpenNavMenu(null);
      }
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setAccountMenuOpen(false);
        setOpenNavMenu(null);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [accountMenuOpen, openNavMenu]);

  function handleSearchSubmit(event) {
    event.preventDefault();
    const query = searchTerm.trim();
    navigate(query ? `/products?q=${encodeURIComponent(query)}` : '/products');
  }

  function closeAllMenus() {
    setOpenNavMenu(null);
    setMobileMenuOpen(false);
  }

  const activeBikeCategory =
    bicycleCategories.find((cat) => cat.slug === hoveredBikeCatSlug) ||
    bicycleCategories[0] ||
    null;

  // Khi tải lại trang, cần biết vai trò trước khi hiện chức năng mua hàng.
  if (checkingUser && location.pathname !== '/auth/social-callback') {
    return <p role="status">Đang kiểm tra phiên đăng nhập…</p>;
  }

  return (
    <div className="user-shell">
      <header className="shop-header">
        <div className="shop-container shop-header-inner">
          <div className="shop-header-left">
            <Link to="/" className="shop-logo" aria-label="VeloTech - Trang chủ">
              <span className="shop-logo-velo">Velo</span>
              <span className="shop-logo-tech">Tech</span>
            </Link>

            <nav
              ref={navRef}
              className={`shop-nav ${mobileMenuOpen ? 'is-open' : ''}`}
              aria-label="Điều hướng chính"
            >
              {/* Dropdown Xe đạp: cột trái loại xe, cột phải hãng theo loại đang hover */}
              <div
                className="shop-nav-item"
                onMouseEnter={() => setOpenNavMenu('bikes')}
                onMouseLeave={() => setOpenNavMenu(null)}
              >
                <div className="shop-nav-trigger-wrap">
                  <NavLink
                    to="/products"
                    className="shop-nav-link"
                    onClick={closeAllMenus}
                  >
                    Xe đạp
                  </NavLink>
                  <button
                    type="button"
                    className="shop-nav-caret-btn"
                    aria-label="Mở danh mục xe đạp"
                    aria-expanded={openNavMenu === 'bikes'}
                    onClick={() =>
                      setOpenNavMenu((prev) => (prev === 'bikes' ? null : 'bikes'))
                    }
                  >
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>
                </div>

                {openNavMenu === 'bikes' && (
                  <div className="shop-mega-dropdown" role="menu">
                    <div className="shop-mega-cats">
                      <Link
                        to="/products"
                        className="shop-mega-all-link"
                        role="menuitem"
                        onClick={closeAllMenus}
                      >
                        Tất cả xe đạp
                      </Link>

                      {bicycleCategories.map((cat) => {
                        const isHovered = activeBikeCategory?.slug === cat.slug;
                        return (
                          <Link
                            key={cat.id}
                            to={`/products?category=${cat.slug}`}
                            className={`shop-mega-cat-item ${
                              isHovered ? 'is-active' : ''
                            }`}
                            role="menuitem"
                            onMouseEnter={() => setHoveredBikeCatSlug(cat.slug)}
                            onFocus={() => setHoveredBikeCatSlug(cat.slug)}
                            onClick={closeAllMenus}
                          >
                            <span>{cat.name}</span>
                            <span aria-hidden="true">›</span>
                          </Link>
                        );
                      })}
                    </div>

                    {activeBikeCategory && (
                      <div className="shop-mega-brands">
                        <p className="shop-mega-brands-title">
                          Hãng {activeBikeCategory.name}
                        </p>
                        <div className="shop-mega-brands-list">
                          <Link
                            to={`/products?category=${activeBikeCategory.slug}`}
                            className="shop-mega-brand-link shop-mega-brand-link--all"
                            onClick={closeAllMenus}
                          >
                            Tất cả hãng
                          </Link>
                          {(activeBikeCategory.brands || []).map((brand) => (
                            <Link
                              key={brand.id}
                              to={`/products?category=${activeBikeCategory.slug}&brand=${brand.slug}`}
                              className="shop-mega-brand-link"
                              onClick={closeAllMenus}
                            >
                              {brand.name}
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Dropdown Phụ tùng: sổ dọc */}
              <div
                className="shop-nav-item"
                onMouseEnter={() => setOpenNavMenu('accessories')}
                onMouseLeave={() => setOpenNavMenu(null)}
              >
                <div className="shop-nav-trigger-wrap">
                  <NavLink
                    to="/accessories"
                    className="shop-nav-link"
                    onClick={closeAllMenus}
                  >
                    Phụ tùng
                  </NavLink>
                  <button
                    type="button"
                    className="shop-nav-caret-btn"
                    aria-label="Mở danh mục phụ tùng"
                    aria-expanded={openNavMenu === 'accessories'}
                    onClick={() =>
                      setOpenNavMenu((prev) =>
                        prev === 'accessories' ? null : 'accessories'
                      )
                    }
                  >
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>
                </div>

                {openNavMenu === 'accessories' && (
                  <div className="shop-vertical-dropdown" role="menu">
                    <Link
                      to="/accessories"
                      className="shop-dropdown-item shop-dropdown-item--all"
                      role="menuitem"
                      onClick={closeAllMenus}
                    >
                      Tất cả phụ tùng
                    </Link>
                    {accessoryCategories.map((cat) => (
                      <Link
                        key={cat.id}
                        to={`/accessories?category=${cat.slug}`}
                        className="shop-dropdown-item"
                        role="menuitem"
                        onClick={closeAllMenus}
                      >
                        {cat.name}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </nav>
          </div>

          <form
            className="shop-search-form"
            role="search"
            onSubmit={handleSearchSubmit}
          >
            <input
              type="search"
              className="shop-search-input"
              placeholder="Tìm xe hoặc phụ tùng"
              aria-label="Tìm xe hoặc phụ tùng"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
            />
            <button
              type="submit"
              className="shop-search-btn"
              aria-label="Tìm kiếm"
            >
              <svg
                width="18"
                height="18"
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
            </button>
          </form>

          <div className="shop-header-actions">
            <div className="shop-account-dropdown" ref={accountMenuRef}>
              <button
                type="button"
                className="shop-icon-btn"
                aria-label={displayUser?.name ? `Tài khoản ${displayUser.name}` : 'Tài khoản'}
                aria-expanded={accountMenuOpen}
                aria-haspopup="true"
                onClick={() => setAccountMenuOpen((prev) => !prev)}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
                {displayUser?.name && (
                  <span className="shop-account-name">{displayUser.name}</span>
                )}
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>

              {accountMenuOpen && (
                <div className="shop-dropdown-menu" role="menu">
                  {isAuthenticated ? (
                    <>
                      {isAdmin ? (
                        <Link
                          to="/admin"
                          className="shop-dropdown-item"
                          role="menuitem"
                          onClick={() => setAccountMenuOpen(false)}
                        >
                          Trang quản trị
                        </Link>
                      ) : (
                        <>
                          <Link
                            to={`/profile?tab=orders${previewSuffix}`}
                            className="shop-dropdown-item"
                            role="menuitem"
                            onClick={() => setAccountMenuOpen(false)}
                          >
                            Đơn hàng
                          </Link>
                          <Link
                            to={`/profile${previewOnlyQuery}`}
                            className="shop-dropdown-item"
                            role="menuitem"
                            onClick={() => setAccountMenuOpen(false)}
                          >
                            Thông tin cá nhân
                          </Link>
                          <Link
                            to={`/profile?tab=password${previewSuffix}`}
                            className="shop-dropdown-item"
                            role="menuitem"
                            onClick={() => setAccountMenuOpen(false)}
                          >
                            Đổi mật khẩu
                          </Link>
                        </>
                      )}
                      <button
                        type="button"
                        className="shop-dropdown-item shop-dropdown-item--btn"
                        role="menuitem"
                        onClick={handleLogout}
                      >
                        Đăng xuất
                      </button>
                    </>
                  ) : (
                    <>
                      <Link
                        to="/login"
                        className="shop-dropdown-item"
                        role="menuitem"
                        onClick={() => setAccountMenuOpen(false)}
                      >
                        Đăng nhập
                      </Link>
                      <Link
                        to="/register"
                        className="shop-dropdown-item"
                        role="menuitem"
                        onClick={() => setAccountMenuOpen(false)}
                      >
                        Đăng ký
                      </Link>
                    </>
                  )}
                </div>
              )}
            </div>

            {isAuthenticated && !isAdmin && (
              <Link
                to="/cart"
                className="shop-icon-btn shop-cart-link"
                aria-label={`Giỏ hàng (${cartTotalCount} sản phẩm)`}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="8" cy="21" r="1" />
                  <circle cx="19" cy="21" r="1" />
                  <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />
                </svg>
                {cartTotalCount > 0 && (
                  <span className="shop-cart-badge">{cartTotalCount}</span>
                )}
              </Link>
            )}

            <button
              type="button"
              className="shop-mobile-menu-btn"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
            >
              Menu
            </button>
          </div>
        </div>
      </header>

      <main className="shop-main">
        <Outlet context={{ isAdmin }} />
      </main>

      <ChatbotWidget />

      <footer className="shop-footer">
        <div className="shop-container shop-footer-inner">
          <div>
            <p className="shop-footer-brand">VeloTech</p>
            <p className="shop-footer-meta">Địa chỉ: 10/3 Hải Sơn</p>
            <p className="shop-footer-meta">
              Số điện thoại:{' '}
              <a href="tel:19001895" className="shop-footer-email">
                1900 1895
              </a>
            </p>
            <p className="shop-footer-meta">
              Email:{' '}
              <a
                href="mailto:VeloTech@kinhdoanh.com"
                className="shop-footer-email"
              >
                VeloTech@kinhdoanh.com
              </a>
            </p>
          </div>

          <div className="shop-footer-links">
            <div className="shop-footer-col">
              <Link to="/products" className="shop-footer-link">
                Xe đạp
              </Link>
              <Link to="/accessories" className="shop-footer-link">
                Phụ tùng
              </Link>
            </div>
            <div className="shop-footer-col">
              {isAdmin ? (
                <Link to="/admin" className="shop-footer-link">
                  Trang quản trị
                </Link>
              ) : isAuthenticated ? (
                <>
                  <Link to="/orders" className="shop-footer-link">
                    Đơn hàng của tôi
                  </Link>
                  <Link to="/cart" className="shop-footer-link">
                    Giỏ hàng
                  </Link>
                </>
              ) : (
                <>
                  <Link to="/login" className="shop-footer-link">
                    Đăng nhập
                  </Link>
                  <Link to="/register" className="shop-footer-link">
                    Đăng ký
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default UserLayout;
