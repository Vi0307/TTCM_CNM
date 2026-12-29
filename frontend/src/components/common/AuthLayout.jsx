export default function AuthLayout({ title, children }) {
  return (
    <div style={{ backgroundColor: '#ffffff', fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', color: '#111827' }}>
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
            <style>{`
              @keyframes spinWheel {
                from { transform: rotate(0deg); }
                to { transform: rotate(360deg); }
              }
              .wheel-rear {
                transform-origin: 190px 310px;
                animation: spinWheel 4s linear infinite;
              }
              .wheel-front {
                transform-origin: 515px 310px;
                animation: spinWheel 4s linear infinite;
              }
            `}</style>
            {/* Rear Wheel */}
            <circle cx="190" cy="310" r="105" fill="none" stroke="#1E293B" strokeWidth="18" />
            <circle cx="190" cy="310" r="92" fill="none" stroke="#94A3B8" strokeWidth="3" />
            {/* Spokes */}
            <g className="wheel-rear" stroke="#94A3B8" strokeWidth="2" opacity="0.8">
              <line x1="190" y1="218" x2="190" y2="402" />
              <line x1="98" y1="310" x2="282" y2="310" />
              <line x1="125" y1="245" x2="255" y2="375" />
              <line x1="255" y1="245" x2="125" y2="375" />
              <line x1="150" y1="226" x2="230" y2="394" />
              <line x1="230" y1="226" x2="150" y2="394" />
            </g>
            {/* Rear Fender */}
            <path d="M 80 310 A 115 115 0 0 1 255 210" fill="none" stroke="#FFFFFF" strokeWidth="10" strokeLinecap="round" />

            {/* Front Wheel */}
            <circle cx="515" cy="310" r="105" fill="none" stroke="#1E293B" strokeWidth="18" />
            <circle cx="515" cy="310" r="92" fill="none" stroke="#94A3B8" strokeWidth="3" />
            <g className="wheel-front" stroke="#94A3B8" strokeWidth="2" opacity="0.8">
              <line x1="515" y1="218" x2="515" y2="402" />
              <line x1="423" y1="310" x2="607" y2="310" />
              <line x1="450" y1="245" x2="580" y2="375" />
              <line x1="580" y1="245" x2="450" y2="375" />
              <line x1="475" y1="226" x2="555" y2="394" />
              <line x1="555" y1="226" x2="475" y2="394" />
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
