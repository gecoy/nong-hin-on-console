'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase, isDemoMode } from './supabase.js';

const AuthContext = createContext(null);
const DEMO_KEY = 'marble-demo-user';

function readDemoUser() {
  try {
    const raw = sessionStorage.getItem(DEMO_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (isDemoMode) {
      // อ่าน sessionStorage หลังโหลดหน้าเท่านั้น (ฝั่งเซิร์ฟเวอร์ไม่มี storage)
      setUser(readDemoUser());
      setReady(true);
      return undefined;
    }
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const signIn = useCallback(async (email, password) => {
    if (isDemoMode) throw new Error('ยังไม่ได้ต่อ Supabase กรุณากด "เข้าสู่โหมดเดโม"');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      throw new Error(error.message === 'Invalid login credentials' ? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' : error.message);
    }
  }, []);

  const enterDemo = useCallback(() => {
    const demo = { id: 'demo', email: 'demo@heritage-overseas.com', user_metadata: { name: 'ฝ่ายขาย Heritage Overseas' } };
    try { sessionStorage.setItem(DEMO_KEY, JSON.stringify(demo)); } catch { /* ไม่มี storage ก็ใช้ต่อได้ */ }
    setUser(demo);
  }, []);

  const signOut = useCallback(async () => {
    if (isDemoMode) {
      try { sessionStorage.removeItem(DEMO_KEY); } catch { /* ignore */ }
      setUser(null);
      return;
    }
    return supabase.auth.signOut();
  }, []);

  const value = useMemo(() => ({ user, ready, signIn, signOut, enterDemo }), [user, ready, signIn, signOut, enterDemo]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function displayName(user) {
  return user?.user_metadata?.name || user?.email?.split('@')[0] || 'ผู้ใช้';
}
