'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { GridIcon, KanbanIcon, LogoutIcon, SettingsIcon, UsersIcon } from './Icons.jsx';
import { Brand, BrandMark, Veins } from './Brand.jsx';
import { isDemoMode } from '@/lib/supabase.js';
import { displayName, useAuth } from '@/lib/auth.jsx';
import { useData } from '@/lib/store.jsx';
import { MONTHLY_MINUTES, bangkokDay, durationSec, loadLowMinutes } from '@/lib/format.js';

export const APP_LINKS = [
  { href: '/dashboard', label: 'Dashboard', icon: GridIcon },
  { href: '/pipeline', label: 'สถานะงาน', icon: KanbanIcon },
  { href: '/customers', label: 'รายชื่อลูกค้า', icon: UsersIcon },
  { href: '/products', label: 'สินค้า', icon: GridIcon },
  { href: '/ai-agent', label: 'AI Agent', icon: SettingsIcon },
  { href: '/settings', label: 'ตั้งค่า', icon: SettingsIcon },
];

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, signOut } = useAuth();
  const { calls = [], customers = [] } = useData();
  const [clock, setClock] = useState(() => Date.now());
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [preferenceLoaded, setPreferenceLoaded] = useState(false);
  const [lowMinutes, setLowMinutes] = useState(null);

  useEffect(() => {
    const load = () => setLowMinutes(loadLowMinutes());
    load();
    window.addEventListener('nong-hinon-settings', load);
    window.addEventListener('storage', load);
    return () => { window.removeEventListener('nong-hinon-settings', load); window.removeEventListener('storage', load); };
  }, []);

  useEffect(() => {
    const saved = window.localStorage.getItem('nong-hin-on-sidebar-collapsed');
    if (saved !== null) setIsCollapsed(saved === 'true');
    setPreferenceLoaded(true);
  }, []);

  useEffect(() => {
    if (preferenceLoaded) {
      window.localStorage.setItem('nong-hin-on-sidebar-collapsed', String(isCollapsed));
    }
  }, [isCollapsed, preferenceLoaded]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const month = bangkokDay(clock).slice(0, 7);
  const usedSeconds = calls.filter((call) => call.started_at && bangkokDay(Date.parse(call.started_at)).startsWith(month)).reduce((total, call) => {
    const seconds = call.ended_at
      ? durationSec(call)
      : ['received', 'transcribed', 'summarized'].includes(call.stage)
        ? Math.max(0, Math.floor((clock - new Date(call.started_at).getTime()) / 1000))
        : 0;
    return total + seconds;
  }, 0);
  const usedMinutes = Math.ceil(usedSeconds / 60);
  const minuteLimit = MONTHLY_MINUTES;
  const remainingMinutes = Math.max(0, minuteLimit - usedMinutes);
  const usagePercent = Math.min(100, (usedMinutes / minuteLimit) * 100);
  const lowOnMinutes = lowMinutes !== null && lowMinutes > 0 && remainingMinutes <= lowMinutes;
  const failedCalls = calls.filter((call) => call.stage === 'failed').length;
  const activeCalls = calls.filter((call) => ['received', 'transcribed', 'summarized'].includes(call.stage)).length;

  const badges = { '/pipeline': failedCalls || activeCalls, '/customers': customers.length };

  async function logout() {
    await signOut();
    router.replace('/');
  }

  return (
    <nav className={'sidebar' + (isCollapsed ? ' collapsed' : '')} aria-label="เมนูหลัก">
      <style jsx global>{`
        .sidebar { position: sticky; top: 0; align-self: flex-start; height: 100vh; flex: 0 0 260px; isolation: isolate; background: radial-gradient(ellipse at 0% 0%,rgba(194,158,91,.12),transparent 38%),linear-gradient(180deg,#211f1b 0%,#171715 100%); border-right: 1px solid rgba(218,194,143,.16); box-shadow: 8px 0 28px rgba(24,21,16,.06); }
        .sidebar::after { content: ''; position: absolute; inset: 0; z-index: -1; pointer-events: none; opacity: .12; background-image: linear-gradient(rgba(255,255,255,.035) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.035) 1px,transparent 1px); background-size: 48px 48px; mask-image: linear-gradient(to bottom,black,transparent 76%); }
        .sidebar { transition: flex-basis .32s cubic-bezier(.2,.75,.25,1),width .32s cubic-bezier(.2,.75,.25,1),max-width .32s cubic-bezier(.2,.75,.25,1),min-width .32s cubic-bezier(.2,.75,.25,1),padding .28s ease,gap .28s ease; }
        .sidebar.collapsed .nav-label { height: 0; margin: 0; padding: 0; overflow: hidden; opacity: 0; transition: height .22s ease,opacity .16s ease,margin .22s ease; }
        .sidebar.collapsed .nav-list { gap: 9px; }
        .sidebar.collapsed .nav-link { min-height: 48px; position: relative; }
        .sidebar.collapsed .nav-link:hover { transform: translateY(-1px); }
        .sidebar.collapsed .nav-link:focus-visible { outline-offset: 2px; }
        .sidebar .brand-row { display: grid; grid-template-columns: minmax(0,1fr) 34px; align-items: center; gap: 8px; min-width: 0; padding-bottom: 22px; border-bottom: 1px solid rgba(226,204,159,.13); }
        .sidebar .brand-text { flex: 1 1 auto; min-width: 0; max-width: 124px; overflow: hidden; transition: max-width .24s ease,opacity .18s ease; }
        .sidebar .brand-name,.sidebar .brand-sub { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .sidebar .nav-link-label { display: inline-block; max-width: 170px; overflow: hidden; white-space: nowrap; opacity: 1; transition: max-width .24s ease,opacity .18s ease; }
        .sidebar .brand-link { min-width: 0; width: 100%; overflow: hidden; padding: 0; border: 0; }
        .sidebar .brand-link .brand { display: flex; width: 100%; min-width: 0; gap: 8px; white-space: nowrap; }
        .sidebar .brand-link .brand > svg { flex: 0 0 36px; width: 36px; height: 36px; }
        .sidebar .collapse-toggle { width: 34px; height: 34px; flex: 0 0 34px; display: inline-flex; align-items: center; justify-content: center; border: 1px solid rgba(226,204,159,.2); border-radius: 10px; color: #e2d2ae; background: rgba(255,255,255,.055); cursor: pointer; transition: background .2s ease,border-color .2s ease,transform .3s ease; }
        .sidebar .collapse-toggle:hover { background: rgba(199,164,94,.16); border-color: rgba(218,194,143,.45); }
        .sidebar .collapse-toggle svg { transition: transform .28s cubic-bezier(.2,.75,.25,1); }
        .sidebar.collapsed { flex: 0 0 78px; width: 78px; max-width: 78px; min-width: 78px; padding-left: 12px; padding-right: 12px; gap: 24px; }
        .sidebar.collapsed .brand-row { grid-template-columns: minmax(0,1fr); justify-items: center; gap: 12px; padding-bottom: 18px; }
        .sidebar.collapsed .brand-link { width: 42px; height: 42px; display: flex; align-items: center; justify-content: center; }
        .sidebar.collapsed .brand { width: auto; gap: 0; }
        .sidebar.collapsed .brand-link .brand > svg { flex-basis: 42px; width: 42px; height: 42px; }
        .sidebar.collapsed .brand-text { max-width: 0; opacity: 0; }
        .sidebar.collapsed .collapse-toggle { width: 42px; height: 34px; flex-basis: 42px; }
        .sidebar.collapsed .collapse-toggle svg { transform: rotate(180deg); }
        .sidebar.collapsed .nav-label { width: 0; height: 0; padding: 0; margin: 0; overflow: hidden; opacity: 0; }
        .sidebar.collapsed .nav-link { justify-content: center; gap: 0; padding: 0; width: 52px; margin: 0 auto; }
        .sidebar.collapsed .nav-link-label { max-width: 0; opacity: 0; }
        .sidebar.collapsed .nav-link > svg { flex: 0 0 20px; }
        .sidebar.collapsed .nav-link > span[aria-label] { position: absolute; top: 2px; right: 1px; min-width: 17px !important; height: 17px !important; padding: 0 4px !important; font-size: 9px !important; border: 1px solid #211f1b; }
        .sidebar.collapsed .bot-card { width: 100%; min-width: 0; align-items: center; padding: 9px 4px; gap: 0; border-radius: 15px; }
        .sidebar.collapsed .bot-usage { display: none !important; }
        .sidebar.collapsed .bot-card-head { justify-content: center; }
        .sidebar.collapsed .bot-card-head > div,
        .sidebar.collapsed .bot-card-sub,
        .sidebar.collapsed .bot-card > div:not(.bot-card-head),
        .sidebar.collapsed .demo-badge { display: none; }
        .sidebar.collapsed .bot-avatar { width: 40px; height: 40px; }
        @media (min-width: 761px) {
          .sidebar.collapsed .profile-trigger { justify-content: center; padding-inline: 0; }
          .sidebar.collapsed .user-text,
          .sidebar.collapsed .profile-chevron,
          .sidebar.collapsed .logout-label { display: none; }
          .sidebar.collapsed .logout-btn { justify-content: center; padding-inline: 0; }
        }
        .sidebar .nav-link[title] { cursor: pointer; }
        @media (max-width: 760px) {
          .sidebar { position: relative; top: auto; align-self: stretch; height: auto; flex: 1 1 100%; }
          .sidebar.collapsed { flex: 1 1 100%; width: 100%; max-width: none; min-width: 0; padding: 16px; gap: 14px; }
          .sidebar.collapsed .brand-row { grid-template-columns: minmax(0,1fr) 34px; justify-items: stretch; padding-bottom: 12px; }
          .sidebar.collapsed .brand-link { width: 100%; height: auto; justify-content: flex-start; }
          .sidebar.collapsed .brand { width: 100%; gap: 8px; }
          .sidebar.collapsed .brand-text { max-width: 124px; opacity: 1; overflow: hidden; }
          .sidebar.collapsed .collapse-toggle { width: 34px; flex-basis: 34px; }
          .sidebar.collapsed .collapse-toggle svg { transform: none; }
          .sidebar.collapsed .nav-label { display: none; }
          .sidebar.collapsed .nav-link { width: auto; margin: 0; justify-content: flex-start; gap: 12px; padding: 0 12px; }
          .sidebar.collapsed .nav-link-label { max-width: 170px; opacity: 1; }
          .sidebar.collapsed .nav-link > span[aria-label] { position: static; min-width: 22px !important; height: 22px !important; padding: 0 6px !important; font-size: 11px !important; border: 0; margin-left: auto; }
          .sidebar.collapsed .bot-card { display: none; }
        }
        .sidebar .nav-label { color: #b8ad99; letter-spacing: .12em; font-size: 10px; font-weight: 700; text-transform: uppercase; }
        .sidebar .nav-list { gap: 7px; }
        .sidebar .nav-link { position: relative; min-height: 46px; border: 1px solid transparent; border-radius: 12px; color: #c9c4ba; transition: color .18s ease,background .18s ease,border-color .18s ease,transform .18s ease; }
        .sidebar .nav-link:hover { color: #fff; background: rgba(255,255,255,.065); border-color: rgba(255,255,255,.07); transform: translateX(2px); }
        .sidebar .nav-link.active { color: #f3dfb4; background: linear-gradient(100deg,rgba(191,155,87,.2),rgba(191,155,87,.07)); border-color: rgba(207,174,111,.25); box-shadow: inset 3px 0 #c7a45e,0 6px 18px rgba(0,0,0,.1); }
        .sidebar .nav-link.active svg { color: #d8b975; }
        .sidebar .bot-card { border: 1px solid rgba(218,194,143,.2); border-radius: 18px; background: linear-gradient(145deg,rgba(255,255,255,.095),rgba(255,255,255,.035)); box-shadow: 0 14px 30px rgba(0,0,0,.16),inset 0 1px rgba(255,255,255,.06); }
        .sidebar .bot-avatar { border: 1px solid rgba(218,194,143,.35); border-radius: 12px; box-shadow: 0 5px 14px rgba(0,0,0,.2); }
        .sidebar .live { color: #d6bd86; }
        .sidebar .live::before { box-shadow: 0 0 0 3px rgba(133,177,130,.13),0 0 10px rgba(133,177,130,.35); }
        .sidebar .demo-badge { border: 1px solid rgba(218,194,143,.2); border-radius: 8px; background: rgba(196,164,99,.12); color: #e1c995; }
        .sidebar .user-box { display: block; border-top: 1px solid rgba(226,204,159,.14); }
        .sidebar .avatar-dark { border: 1px solid rgba(218,194,143,.24); background: #373128; color: #e4d0a6; }
        .sidebar .profile-trigger { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 4px; border-radius: 10px; cursor: pointer; list-style: none; color: #e2d2ae; }
        .sidebar .profile-trigger::-webkit-details-marker { display: none; }
        .sidebar .profile-trigger:hover,.sidebar .user-box[open] .profile-trigger { background: rgba(255,255,255,.065); }
        .sidebar .profile-chevron { flex-shrink: 0; }
        .sidebar .user-box[open] .profile-chevron { transform: rotate(180deg); }
        .sidebar .profile-actions { position: absolute; inset: auto 0 calc(100% + 4px); z-index: 2; padding: 4px; border: 1px solid rgba(226,204,159,.2); border-radius: 12px; background: #29251e; box-shadow: 0 6px 20px rgba(0,0,0,.2); }
        .sidebar .user-box:not([open]) .profile-actions { display: none; }
        .sidebar .logout-btn { width: 100%; height: auto; min-height: 44px; justify-content: flex-start; gap: 8px; padding: 0 10px; border-radius: 8px; font-size: 13px; transition: background .18s ease,color .18s ease; }
        .sidebar .logout-btn:hover { color: #f2d9a4; background: rgba(255,255,255,.08); }
        .sidebar a:focus-visible,.sidebar button:focus-visible,.sidebar summary:focus-visible { outline: 2px solid #d4b36e; outline-offset: 3px; }
        @media (prefers-reduced-motion: reduce) {
          .sidebar,.sidebar * { scroll-behavior: auto !important; transition-duration: .01ms !important; animation-duration: .01ms !important; animation-iteration-count: 1 !important; }
          .sidebar .nav-link:hover { transform: none; }
        }
      `}</style>
      <Veins opacity={0.07} />
      <div className="brand-row">
        <Link href="/" className="brand-link" aria-label="หน้าแรก น้องหินอ่อน" style={{ textDecoration: 'none' }}>
          <Brand tone="dark" />
        </Link>
        <button
          type="button"
          className="collapse-toggle"
          onClick={() => setIsCollapsed((current) => !current)}
          aria-label={isCollapsed ? 'ขยายเมนูด้านข้าง' : 'ย่อเมนูด้านข้าง'}
          aria-expanded={!isCollapsed}
          title={isCollapsed ? 'ขยายเมนู' : 'ย่อเมนู'}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m14.5 5-7 7 7 7" />
            <path d="M20 5v14" opacity=".55" />
          </svg>
        </button>
      </div>

      <div>
        <p className="nav-label">เมนู</p>
        <div className="nav-list">
          {APP_LINKS.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            const badge = badges[href];
            const alert = href === '/pipeline' && failedCalls > 0;
            return (
              <Link
                key={href}
                href={href}
                className={'nav-link' + (active ? ' active' : '')}
                aria-current={active ? 'page' : undefined}
                aria-label={label}
                title={isCollapsed ? label : undefined}
              >
                <Icon />
                <span className="nav-link-label">{label}</span>
                {badge > 0 && <span aria-label={`${badge} รายการ`} style={{ marginLeft: 'auto', minWidth: 22, height: 22, padding: '0 6px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: 999, background: alert ? '#9F382A' : 'rgba(255,255,255,.12)', color: alert ? '#FFF0EC' : '#E9E6E0', fontSize: 11, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{badge}</span>}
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
        <div className="bot-usage" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, color: '#E9E6E0' }}>
            <span>นาทีคงเหลือ</span>
            <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{remainingMinutes.toLocaleString('th-TH')} / {minuteLimit.toLocaleString('th-TH')}</strong>
          </div>
          <div role="progressbar" aria-label="นาทีที่ใช้ไปจากโควตารายเดือน" aria-valuemin={0} aria-valuemax={minuteLimit} aria-valuenow={Math.min(minuteLimit, usedMinutes)} style={{ height: 6, borderRadius: 999, overflow: 'hidden', background: 'rgba(255,255,255,.12)' }}>
            <span style={{ display: 'block', width: `${usagePercent}%`, height: '100%', borderRadius: 999, background: lowOnMinutes || usagePercent >= 90 ? '#D98B55' : '#C7A45E', transition: 'width .2s ease' }} />
          </div>
          <span style={{ fontSize: 10, color: lowOnMinutes ? '#F0B48A' : '#A3A6AD' }}>{lowOnMinutes ? (remainingMinutes === 0 ? 'นาทีหมดแล้ว · ติดต่อทีมเพื่อเติมนาที' : 'นาทีใกล้หมด · ติดต่อทีมเพื่อเติมนาที') : `ใช้ไป ${usedMinutes.toLocaleString('th-TH')} นาทีในเดือนนี้`}</span>
        </div>
        {isDemoMode && <span className="demo-badge">โหมดข้อมูลตัวอย่าง</span>}
      </div>

      <details className="user-box" onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
      }} onKeyDown={(e) => {
        if (e.key === 'Escape' && e.currentTarget.open) {
          e.currentTarget.querySelector('summary')?.focus();
          e.currentTarget.open = false;
        }
      }}>
        <summary className="profile-trigger" aria-label={`เมนูบัญชีของ ${displayName(user)}`}>
          <span className="avatar avatar-dark" aria-hidden="true">{displayName(user).charAt(0).toUpperCase()}</span>
          <span className="user-text">
            <span className="user-name">{displayName(user)}</span>
            <span className="user-email">{user?.email}</span>
          </span>
          <svg className="profile-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m6 15 6-6 6 6" />
          </svg>
        </summary>
        <div className="profile-actions">
          <button type="button" className="logout-btn" onClick={logout} aria-label="ออกจากระบบ" title="ออกจากระบบ">
            <LogoutIcon /><span className="logout-label">ออกจากระบบ</span>
          </button>
        </div>
      </details>
    </nav>
  );
}
