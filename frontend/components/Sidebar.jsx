'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { GridIcon, KanbanIcon, LogoutIcon, SettingsIcon, UsersIcon } from './Icons.jsx';
import { Brand, BrandMark, Veins } from './Brand.jsx';
import { isDemoMode } from '@/lib/supabase.js';
import { displayName, useAuth } from '@/lib/auth.jsx';

const NAV = [
  { href: '/dashboard', label: 'Dashboard', icon: GridIcon },
  { href: '/pipeline', label: 'สถานะงาน', icon: KanbanIcon },
  { href: '/customers', label: 'รายชื่อลูกค้า', icon: UsersIcon },
  { href: '/settings', label: 'ตั้งค่า', icon: SettingsIcon },
];

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, signOut } = useAuth();

  async function logout() {
    await signOut();
    router.replace('/');
  }

  return (
    <nav className="sidebar" aria-label="เมนูหลัก">
      <Veins opacity={0.07} />
      <Link href="/" className="brand-link" aria-label="หน้าแรก น้องหินอ่อน" style={{ textDecoration: 'none' }}>
        <Brand tone="dark" />
      </Link>

      <div>
        <p className="nav-label">เมนู</p>
        <div className="nav-list">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link key={href} href={href} className={'nav-link' + (active ? ' active' : '')} aria-current={active ? 'page' : undefined}>
                <Icon />{label}
              </Link>
            );
          })}
        </div>
      </div>

      <div className="bot-card">
        <div className="bot-card-head">
          <span className="bot-avatar"><BrandMark size={36} /></span>
          <div>
            <div className="bot-card-title">น้องหินอ่อน</div>
            <span className="live">พร้อมรับสาย</span>
          </div>
        </div>
        <span className="bot-card-sub">เสียงผู้หญิง · ไทย / English</span>
        {isDemoMode && <span className="demo-badge">โหมดข้อมูลตัวอย่าง</span>}
      </div>

      <div className="user-box">
        <span className="avatar avatar-dark" aria-hidden="true">{displayName(user).charAt(0).toUpperCase()}</span>
        <span className="user-text">
          <span className="user-name">{displayName(user)}</span>
          <span className="user-email">{user?.email}</span>
        </span>
        <button type="button" className="logout-btn" onClick={logout} aria-label="ออกจากระบบ" title="ออกจากระบบ"><LogoutIcon /></button>
      </div>
    </nav>
  );
}
