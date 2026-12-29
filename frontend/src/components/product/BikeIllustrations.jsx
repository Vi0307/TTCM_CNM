// Bộ minh họa vector SVG cho các dòng xe đạp và phụ kiện trên trang chủ.

export function BikeSvg({ variant = 'city', frameColor = '#1440e0', className = '' }) {
  const isMtb = variant === 'mtb';
  const isRoad = variant === 'road';
  const isKids = variant === 'kids';
  const wheelRadius = isKids ? 28 : 34;
  const tireWidth = isMtb ? 7 : isRoad ? 3.5 : 5;

  return (
    <svg
      viewBox="0 0 240 140"
      className={className}
      fill="none"
      aria-hidden="true"
    >
      {/* Rear Wheel */}
      <circle
        cx="58"
        cy="94"
        r={wheelRadius}
        stroke="#1e293b"
        strokeWidth={tireWidth}
      />
      <circle cx="58" cy="94" r={wheelRadius - 6} stroke="#94a3b8" strokeWidth="1.5" />
      <circle cx="58" cy="94" r="4" fill="#1e293b" />

      {/* Front Wheel */}
      <circle
        cx="182"
        cy="94"
        r={wheelRadius}
        stroke="#1e293b"
        strokeWidth={tireWidth}
      />
      <circle cx="182" cy="94" r={wheelRadius - 6} stroke="#94a3b8" strokeWidth="1.5" />
      <circle cx="182" cy="94" r="4" fill="#1e293b" />

      {/* Frame */}
      {variant === 'city' ? (
        <path
          d="M58 94 L112 94 L158 54 L182 94 M112 94 L94 48 M58 94 L94 48 C110 66 134 72 158 54"
          stroke={frameColor}
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M58 94 L114 94 L158 52 L96 52 Z M158 52 L182 94 M114 94 L96 42"
          stroke={frameColor}
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {/* Fork & Handlebar */}
      <path
        d="M158 52 L152 38 L168 36"
        stroke="#121a26"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {isRoad && (
        <path
          d="M168 36 C178 36 178 52 167 52"
          stroke="#121a26"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
      )}

      {/* Saddle */}
      <path
        d="M84 42 L106 42"
        stroke="#121a26"
        strokeWidth="5"
        strokeLinecap="round"
      />

      {/* Crankset */}
      <circle cx="114" cy="94" r="8" fill="#ffffff" stroke="#121a26" strokeWidth="3" />
    </svg>
  );
}

export function AccessorySvg({ type = 'helmet', className = '' }) {
  if (type === 'helmet') {
    return (
      <svg viewBox="0 0 120 90" className={className} fill="none" aria-hidden="true">
        <path
          d="M22 56 C22 30 42 18 64 18 C88 18 102 34 102 54 L22 56 Z"
          fill="#1440e0"
        />
        <path d="M40 30 L52 30 M62 28 L76 28 M46 42 L66 42" stroke="#121a26" strokeWidth="3" strokeLinecap="round" />
        <path d="M22 56 L102 54 L96 64 L26 64 Z" fill="#1e293b" />
      </svg>
    );
  }

  if (type === 'light') {
    return (
      <svg viewBox="0 0 120 90" className={className} fill="none" aria-hidden="true">
        <rect x="24" y="34" width="56" height="24" rx="6" fill="#1e293b" />
        <path d="M80 30 L94 24 L94 68 L80 62 Z" fill="#f59e0b" />
        <rect x="46" y="58" width="14" height="12" rx="2" fill="#64748b" />
      </svg>
    );
  }

  if (type === 'lock') {
    return (
      <svg viewBox="0 0 120 90" className={className} fill="none" aria-hidden="true">
        <circle cx="60" cy="44" r="24" stroke="#1e293b" strokeWidth="7" />
        <rect x="42" y="56" width="36" height="14" rx="4" fill="#1440e0" />
        <circle cx="52" cy="63" r="2" fill="#ffffff" />
        <circle cx="60" cy="63" r="2" fill="#ffffff" />
        <circle cx="68" cy="63" r="2" fill="#ffffff" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 120 90" className={className} fill="none" aria-hidden="true">
      <rect x="46" y="16" width="28" height="10" rx="3" fill="#1e293b" />
      <rect x="42" y="26" width="36" height="50" rx="10" fill="#1440e0" />
      <rect x="42" y="42" width="36" height="8" fill="#60a5fa" />
    </svg>
  );
}
