// โลโก้และลายหินอ่อนที่ใช้ทั้งเว็บ

import { useId } from 'react';

export function BrandMark({ size = 40 }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" role="img">
      <defs>
        <linearGradient id={`marble-face-${id}`} x1="5" y1="3" x2="35" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.52" stopColor="#E9E3D9" />
          <stop offset="1" stopColor="#C9C0B2" />
        </linearGradient>
        <linearGradient id={`marble-side-${id}`} x1="8" y1="6" x2="34" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#D9D0C2" />
          <stop offset="1" stopColor="#8F877C" />
        </linearGradient>
        <linearGradient id={`gold-vein-${id}`} x1="8" y1="30" x2="31" y2="9" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#8C672B" />
          <stop offset="0.48" stopColor="#D7B66D" />
          <stop offset="1" stopColor="#9A7436" />
        </linearGradient>
        <clipPath id={`marble-clip-${id}`}><rect x="2" y="2" width="36" height="36" rx="10" /></clipPath>
      </defs>
      <rect x="1" y="1" width="38" height="38" rx="12" fill="#25231F" />
      <g clipPath={`url(#marble-clip-${id})`}>
        <path d="M8 5.5 27 3.5 36 12 33.5 31 19 37 5 29 3.5 13Z" fill={`url(#marble-face-${id})`} stroke="#F8F5EF" strokeWidth="0.8" />
        <path d="M8 5.5 27 3.5 36 12 33.5 31 19 37 5 29 3.5 13Z" fill="none" stroke="#FFFFFF" strokeOpacity="0.38" strokeWidth="0.45" />
        <path d="M10 6.7 26.2 4.8 33.9 12.1" fill="none" stroke="#FFFFFF" strokeOpacity="0.78" strokeWidth="0.7" strokeLinecap="round" />
        <path d="M6.4 28.6 18.8 35.5 32.6 29.8" fill="none" stroke="#766D60" strokeOpacity="0.22" strokeWidth="0.65" strokeLinecap="round" />
        <path d="M27 3.5 36 12 33.5 31 19 37 24 25 22 13Z" fill={`url(#marble-side-${id})`} opacity="0.56" />
        <path d="M8 7 17 5.5 12 13 6 18Z" fill="#FFFFFF" opacity="0.72" />
        <path d="M5 24 11 20 15 22 18 17 22 15 25 10 30 8" fill="none" stroke="#B8AEA0" strokeWidth="0.9" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M7 31 12 26 16 25 19 20 23 18 27 12 33 9" fill="none" stroke={`url(#gold-vein-${id})`} strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" />
        <path d="m16 25-1.5-4.5 1-3.5M22.8 18.1l4 1.2 2.4 3.2M11.8 26.1l-3.5-.4-2.1 1.2" fill="none" stroke="#C7A45E" strokeWidth="0.8" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M9 10 13 8M27 29l4-2" stroke="#FFFFFF" strokeWidth="0.7" opacity="0.72" strokeLinecap="round" />
      </g>
      <rect x="1.5" y="1.5" width="37" height="37" rx="11.5" fill="none" stroke="#D7C6A0" strokeOpacity="0.7" />
    </svg>
  );
}

export function Brand({ size = 40, sub = 'AI รับสาย · Heritage Overseas', tone = 'light' }) {
  return (
    <span className={'brand brand-' + tone}>
      <BrandMark size={size} />
      <span className="brand-text">
        <span className="brand-name">น้องหินอ่อน</span>
        {sub && <span className="brand-sub">{sub}</span>}
      </span>
    </span>
  );
}

// ลายเส้นหินอ่อน วางทับพื้นหลัง (position: absolute)
export function Veins({ color = '#FFFFFF', opacity = 0.12, className = '' }) {
  return (
    <svg className={'veins ' + className} viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true" style={{ opacity }}>
      <g fill="none" stroke={color} strokeLinecap="round">
        <path d="M-40 620 C 160 540, 300 690, 520 610 S 900 430, 1240 520" strokeWidth="2.4" />
        <path d="M-40 160 C 140 230, 260 100, 430 150 S 760 260, 1240 130" strokeWidth="1.4" />
        <path d="M700 -20 C 740 120, 860 190, 900 330 S 1000 560, 1120 820" strokeWidth="2" />
        <path d="M430 150 C 470 230, 560 250, 600 340 S 640 470, 700 520" strokeWidth="1" />
        <path d="M-40 380 C 90 350, 170 420, 260 400 S 380 330, 460 360" strokeWidth="0.9" />
        <path d="M900 330 C 960 330, 1020 290, 1100 300" strokeWidth="0.9" />
        <path d="M200 820 C 230 740, 300 700, 340 640" strokeWidth="1.2" />
      </g>
    </svg>
  );
}
