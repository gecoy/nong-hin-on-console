import { BACKEND_URL, supabase } from './supabase.js';

export async function staffRequest(path, { method = 'GET', body, signal } = {}) {
  if (!BACKEND_URL) throw new Error('ยังไม่ได้ตั้งค่าเซิร์ฟเวอร์');
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) throw new Error('กรุณาเข้าสู่ระบบใหม่');
  const response = await fetch(`${BACKEND_URL}${path}`, {
    method,
    signal,
    headers: {
      Authorization: `Bearer ${data.session.access_token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error || 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ');
  return result;
}

export function readDemoValue(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
