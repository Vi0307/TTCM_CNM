import { Link } from 'react-router-dom';
import useAuthStore from '../../stores/useAuthStore';

export default function AuthLayout({ title, children }) {
  const { user, logout } = useAuthStore();

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#ffffff', fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', color: '#111827' }}>
      {/* Top Navbar */}
      <header style={{ borderBottom: '1px solid #e5e7eb', backgroundColor: '#ffffff', position: 'sticky', top: 0, zIndex: 20 }}>
        <div style={{ maxWidth: 1280, margin: '0 auto', padding: '0 24px', height: 68, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 32 }}>
            <Link to="/" style={{ fontSize: 20, fontWeight: 700, color: '#111827', textDecoration: 'none', whiteSpace: 'nowrap' }}>
              Shop Xe Đạp
            </Link>
            <nav style={{ display: 'flex', alignItems: 'center', gap: 24, fontSize: 15, fontWeight: 500 }}>
              <Link to="/" style={{ color: '#111827', textDecoration: 'none' }}>Xe đạp ▾</Link>
              <Link to="/" style={{ color: '#111827', textDecoration: 'none' }}>Phụ kiện ▾</Link>
              <Link to="/" style={{ color: '#111827', textDecoration: 'none' }}>Đơn hàng</Link>
            </nav>
          </div>

          <div style={{ flex: 1, maxWidth: 380, position: 'relative' }}>
            <input
              type="text"
              placeholder="Tìm xe hoặc phụ kiện"
              style={{
                width: '100%',
                padding: '9px 38px 9px 14px',
                borderRadius: 8,
                border: '1px solid #d1d5db',
                fontSize: 14,
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#374151"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 20, fontSize: 15, fontWeight: 500, whiteSpace: 'nowrap' }}>
            {user ? (
              <>
                <span style={{ color: '#374151' }}>{user.name}</span>
                <button
                  onClick={logout}
                  style={{ background: 'none', border: 'none', color: '#111827', fontWeight: 500, cursor: 'pointer', fontSize: 15 }}
                >
                  Đăng xuất
                </button>
              </>
            ) : (
              <Link to="/login" style={{ color: '#111827', textDecoration: 'none' }}>
                Đăng nhập
              </Link>
            )}
            <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#111827', textDecoration: 'none' }}>
              <span>Giỏ hàng</span>
              <span style={{
                backgroundColor: '#1239E6',
                color: '#ffffff',
                fontSize: 12,
                fontWeight: 600,
                width: 22,
                height: 22,
                borderRadius: '50%',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
                0
              </span>
            </Link>
          </div>
        </div>
      </header>

      {/* Split-screen Content */}
      <main style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', minHeight: 'calc(100vh - 69px)' }}>
        {/* Left: Form */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '48px 32px', backgroundColor: '#ffffff' }}>
          <div style={{ width: '100%', maxWidth: 460 }}>
            <h1 style={{ fontSize: 36, fontWeight: 700, marginBottom: 32, color: '#111827' }}>{title}</h1>
            {children}
          </div>
        </div>

        {/* Right: Blue Bicycle Illustration */}
        <div style={{
          backgroundColor: '#0E34D6',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          padding: 16,
          position: 'relative',
        }}>
          <svg viewBox="70 95 565 335" width="94%" height="auto" style={{ maxWidth: 780 }}>
            {/* Rear Wheel */}
            <circle cx="190" cy="310" r="105" fill="none" stroke="#1E293B" strokeWidth="18" />
            <circle cx="190" cy="310" r="92" fill="none" stroke="#94A3B8" strokeWidth="3" />
            {/* Spokes */}
            <g stroke="#94A3B8" strokeWidth="1.5" opacity="0.7">
              <line x1="190" y1="218" x2="190" y2="402" />
              <line x1="98" y1="310" x2="282" y2="310" />
              <line x1="125" y1="245" x2="255" y2="375" />
              <line x1="255" y1="245" x2="125" y2="375" />
              <line x1="150" y1="226" x2="230" y2="394" />
              <line x1="230" y1="226" x2="150" y2="394" />
            </g>
            {/* Rear Fender */}
            <path d="M 80 310 A 115 115 0 0 1 255 210" fill="none" stroke="#FFFFFF" strokeWidth="10" strokeLinecap="round" />

            {/* Front Wheel (partially cropped on right) */}
            <circle cx="515" cy="310" r="105" fill="none" stroke="#1E293B" strokeWidth="18" />
            <circle cx="515" cy="310" r="92" fill="none" stroke="#94A3B8" strokeWidth="3" />
            <g stroke="#94A3B8" strokeWidth="1.5" opacity="0.7">
              <line x1="515" y1="218" x2="515" y2="402" />
              <line x1="423" y1="310" x2="607" y2="310" />
              <line x1="450" y1="245" x2="580" y2="375" />
              <line x1="580" y1="245" x2="450" y2="375" />
            </g>

            {/* Chain */}
            <line x1="190" y1="302" x2="340" y2="295" stroke="#475569" strokeWidth="4" />
            <line x1="190" y1="318" x2="340" y2="325" stroke="#475569" strokeWidth="4" />

            {/* Frame */}
            <line x1="190" y1="310" x2="340" y2="310" stroke="#FFFFFF" strokeWidth="12" strokeLinecap="round" />
            <line x1="190" y1="310" x2="305" y2="190" stroke="#FFFFFF" strokeWidth="10" strokeLinecap="round" />
            <line x1="340" y1="310" x2="290" y2="155" stroke="#FFFFFF" strokeWidth="14" strokeLinecap="round" />
            <path d="M 305 190 Q 375 235 450 180" fill="none" stroke="#FFFFFF" strokeWidth="14" strokeLinecap="round" />
            <path d="M 340 310 Q 410 285 455 185" fill="none" stroke="#FFFFFF" strokeWidth="14" strokeLinecap="round" />
            <line x1="445" y1="145" x2="515" y2="310" stroke="#FFFFFF" strokeWidth="14" strokeLinecap="round" />

            {/* Seat & Post */}
            <line x1="290" y1="155" x2="275" y2="115" stroke="#475569" strokeWidth="10" strokeLinecap="round" />
            <path d="M 245 112 Q 280 105 315 112 Q 320 124 295 124 L 250 122 Z" fill="#1E293B" />

            {/* Handlebar */}
            <line x1="445" y1="145" x2="435" y2="115" stroke="#475569" strokeWidth="10" strokeLinecap="round" />
            <path d="M 435 115 Q 405 105 385 125" fill="none" stroke="#1E293B" strokeWidth="12" strokeLinecap="round" />

            {/* Crank & Pedal */}
            <circle cx="340" cy="310" r="22" fill="none" stroke="#1E293B" strokeWidth="8" />
            <circle cx="340" cy="310" r="8" fill="#475569" />
            <line x1="340" y1="310" x2="365" y2="265" stroke="#1E293B" strokeWidth="7" strokeLinecap="round" />
            <line x1="352" y1="265" x2="378" y2="265" stroke="#1E293B" strokeWidth="7" strokeLinecap="round" />
            <circle cx="190" cy="310" r="14" fill="#475569" />
          </svg>
        </div>
      </main>
    </div>
  );
}
