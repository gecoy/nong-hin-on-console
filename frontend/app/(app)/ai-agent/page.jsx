'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// หน้า AI Agent ย้ายไปอยู่ในหน้าตั้งค่าแล้ว ลิงก์เดิมพาไปที่หมวดนั้น
export default function AgentRedirect() {
  const router = useRouter();
  useEffect(() => { router.replace('/settings?section=agent'); }, [router]);
  return <main className="main"><p className="muted" role="status">กำลังเปิดหน้าตั้งค่าน้องหินอ่อน…</p></main>;
}
