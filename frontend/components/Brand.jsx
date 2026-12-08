// โลโก้และลายหินอ่อนที่ใช้ทั้งเว็บ

export function BrandMark({ size = 40 }) {
  // แผ่นหินอ่อนขาว ลายเทา 2 เส้น และลายทอง 1 เส้น
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <rect width="40" height="40" rx="12" fill="#F6F3EE" />
      <path d="M-2 13c6 1 9-4 15-2s8 8 14 7 9-6 15-5" stroke="#C9C1B4" strokeWidth="1.1" fill="none" />
      <path d="M4 42c2-7 7-9 11-13s5-10 11-12" stroke="#B8913F" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M15 29c3 1 6 0 8 2s4 3 7 2" stroke="#D2CBBF" strokeWidth="0.9" fill="none" />
      <path d="M26 17c2 2 5 2 7 5" stroke="#D2CBBF" strokeWidth="0.9" fill="none" />
      <rect x="0.5" y="0.5" width="39" height="39" rx="11.5" fill="none" stroke="#E3DCD0" />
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
