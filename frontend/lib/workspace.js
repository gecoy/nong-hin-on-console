'use client';

import { useEffect, useState } from 'react';
import { isDemoMode } from './supabase.js';
import { staffRequest } from './staff.js';
import { loadLowMinutes, loadSchedule, saveLocalSettings } from './format.js';

// เวลาทำการ + จำนวนนาทีที่ให้เตือน
// ของจริงเก็บที่ backend (ตาราง settings) ทุกเครื่องเห็นค่าเดียวกัน
// เบราว์เซอร์เก็บสำเนาไว้ให้หน้าเว็บแสดงได้ทันที · โหมดเดโมเก็บในเบราว์เซอร์อย่างเดียว

const EVENT = 'nong-hinon-settings';
let synced = false;

function readCache() {
  return { schedule: loadSchedule(), lowMinutes: loadLowMinutes() };
}

function syncFromServer() {
  if (isDemoMode || synced) return;
  synced = true;
  staffRequest('/api/settings/workspace')
    .then((prefs) => saveLocalSettings({ schedule: prefs.schedule, lowMinutes: prefs.lowMinutes }))
    .catch(() => { synced = false; });
}

export function useWorkspacePrefs() {
  const [prefs, setPrefs] = useState(null);
  useEffect(() => {
    const read = () => setPrefs(readCache());
    read();
    window.addEventListener(EVENT, read);
    window.addEventListener('storage', read);
    syncFromServer();
    return () => {
      window.removeEventListener(EVENT, read);
      window.removeEventListener('storage', read);
    };
  }, []);
  return prefs;
}

export async function saveWorkspacePrefs(prefs) {
  const saved = isDemoMode ? prefs : await staffRequest('/api/settings/workspace', { method: 'PUT', body: prefs });
  saveLocalSettings({ schedule: saved.schedule, lowMinutes: saved.lowMinutes });
  return saved;
}
