'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth.jsx';
import { DataProvider } from '@/lib/store.jsx';
import Sidebar, { APP_LINKS } from '@/components/Sidebar.jsx';

// ทุกหน้าในกลุ่มนี้ต้องล็อกอินก่อน
export default function AppLayout({ children }) {
  const { user, ready } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const current = APP_LINKS.find((item) => item.href === pathname);

  useEffect(() => {
    if (ready && !user) router.replace('/login');
  }, [ready, user, router]);

  if (!ready || !user) return <div className="splash">กำลังโหลด…</div>;

  return (
    <DataProvider>
      <div className="layout">
        <Sidebar />
        <div className="workspace-main">
          <nav className="workspace-topbar" aria-label="ตำแหน่งปัจจุบัน">
            <Link href="/">น้องหินอ่อน</Link>
            {current && <><span aria-hidden="true">/</span><strong aria-current="page">{current.label}</strong></>}
          </nav>
          {children}
        </div>
      </div>
    </DataProvider>
  );
}
