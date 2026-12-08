'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth.jsx';
import { isDemoMode } from '@/lib/supabase.js';
import { Brand, BrandMark, Veins } from '@/components/Brand.jsx';

export default function Login() {
  const { user, ready, signIn, enterDemo } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // ล็อกอินสำเร็จ (หรือล็อกอินอยู่แล้ว) ไปหน้า Dashboard
  useEffect(() => {
    if (ready && user) router.replace('/dashboard');
  }, [ready, user, router]);

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('กรุณากรอกอีเมลและรหัสผ่าน');
      return;
    }
    setBusy(true);
    try {
      await signIn(email.trim(), password);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <section className="login-hero">
        <Veins opacity={0.1} />
        <div className="login-hero-content">
          <Link href="/" style={{ textDecoration: 'none' }} aria-label="กลับหน้าแรก"><Brand tone="dark" sub="Heritage Overseas" /></Link>
          <div className="login-hero-text">
            <p className="login-kicker">AI รับสายภาษาไทย</p>
            <p className="login-headline">ทุกสายลูกค้า<br /><em>ไม่หลุดมือ</em></p>
            <p className="login-sub">น้องหินอ่อนรับสาย จำลูกค้าเก่าได้ เก็บรายละเอียดงานจากลูกค้าใหม่ แล้วส่งสรุปเข้า LINE ทั้งภาษาไทยและภาษาอังกฤษ</p>
          </div>
          <div className="login-quote">
            <span className="avatar" style={{ background: '#F4F1EB' }}><BrandMark size={30} /></span>
            <span>“สวัสดีค่ะ Heritage Overseas หินอ่อนยินดีให้บริการค่ะ”</span>
          </div>
        </div>
      </section>

      <section className="login-panel">
        <form className="login-form" onSubmit={submit} noValidate>
          <Link href="/" className="back-link">← กลับหน้าแรก</Link>
          <div className="login-mobile-brand"><Brand sub="Heritage Overseas" /></div>
          <div className="login-title">
            <h1>ยินดีต้อนรับ</h1>
            <p className="muted">ลงชื่อเข้าใช้เพื่อดูสายโทรเข้าและรายชื่อลูกค้า</p>
          </div>

          <label className="input-group">
            อีเมล
            <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@heritage-overseas.com" />
          </label>
          <label className="input-group">
            รหัสผ่าน
            <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>

          {error && <p className="form-error" role="alert">{error}</p>}

          <button type="submit" className="btn btn-dark btn-block" disabled={busy}>
            {busy ? 'กำลังเข้าสู่ระบบ…' : 'เข้าสู่ระบบ'}
          </button>

          {isDemoMode && (
            <>
              <div className="divider"><span>หรือ</span></div>
              <button type="button" className="btn btn-outline btn-block" onClick={enterDemo}>เข้าสู่โหมดเดโม</button>
              <p className="muted small center">ยังไม่ได้ต่อ Supabase จึงใช้ข้อมูลตัวอย่าง</p>
            </>
          )}

          <p className="muted small center">ลืมรหัสผ่านหรือยังไม่มีบัญชี ติดต่อผู้ดูแลระบบ</p>
        </form>
      </section>
    </div>
  );
}
