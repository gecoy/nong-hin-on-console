import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

// ไม่มีค่า env = โหมดข้อมูลตัวอย่าง
export const supabase = url && key ? createClient(url, key) : null;
export const isDemoMode = !supabase;

// ที่อยู่ backend (ส่ง LINE ใหม่, สถานะ LINE ฯลฯ)
export const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || '').replace(/\/$/, '');
