'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth.jsx';
import { DataProvider } from '@/lib/store.jsx';
import Sidebar from '@/components/Sidebar.jsx';

// ทุกหน้าในกลุ่มนี้ต้องล็อกอินก่อน
export default function AppLayout({ children }) {
  const { user, ready } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (ready && !user) router.replace('/login');
  }, [ready, user, router]);

  if (!ready || !user) return <div className="splash">กำลังโหลด…</div>;

  return (
    <DataProvider>
      <div className="layout">
        <Sidebar />
        {children}
      </div>
    </DataProvider>
  );
}
