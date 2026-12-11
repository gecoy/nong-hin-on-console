'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { BACKEND_URL, supabase, isDemoMode } from './supabase.js';
import { mockCalls, mockCustomers } from './mock.js';
import { bangkokDay, bangkokStart } from './format.js';
import { readCallHistory } from './call-history.js';

const DataContext = createContext(null);

function startOfMonthIso() {
  return bangkokStart(bangkokDay().slice(0, 7) + '-01');
}

export function DataProvider({ children }) {
  const [customers, setCustomers] = useState(isDemoMode ? mockCustomers : []);
  const [calls, setCalls] = useState(isDemoMode ? mockCalls : []);
  const [loading, setLoading] = useState(!isDemoMode);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (isDemoMode) return;
    setLoading(true);
    setError('');
    try {
      const [result, monthCalls] = await Promise.all([
        supabase.from('customers').select('*').order('name'),
        readCallHistory({ from: startOfMonthIso() }),
      ]);
      if (result.error) throw new Error(result.error.message);
      setCustomers(result.data);
      setCalls(monthCalls);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    if (isDemoMode) return undefined;
    // สายใหม่หรือสายที่อัปเดต (เช่น ส่ง LINE แล้ว) ขึ้นหน้าเว็บทันที
    const channel = supabase
      .channel('calls-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'calls' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          setCalls((prev) => prev.filter((x) => x.id !== payload.old.id));
          return;
        }
        // ข้อมูลก้อนใหญ่ (เช่น บทสนทนา) ที่ไม่เปลี่ยน Postgres ไม่ส่งมากับการอัปเดต
        // จึงรวมกับข้อมูลเดิม และถ้ายังไม่มีบทสนทนาให้โหลดแถวนั้นใหม่
        const incoming = Object.fromEntries(Object.entries(payload.new).filter(([, value]) => value !== undefined));
        setCalls((prev) => {
          const old = prev.find((x) => x.id === incoming.id);
          const merged = { ...old, ...incoming };
          if (!Array.isArray(incoming.transcript) && Array.isArray(old?.transcript)) merged.transcript = old.transcript;
          const rest = prev.filter((x) => x.id !== incoming.id);
          return [merged, ...rest].sort((a, b) => b.started_at.localeCompare(a.started_at));
        });
        if (incoming.stage !== 'received' && !(incoming.transcript?.length)) {
          supabase.from('calls').select('*').eq('id', incoming.id).maybeSingle().then(({ data }) => {
            if (data) setCalls((prev) => prev.map((x) => (x.id === data.id ? data : x)));
          });
        }
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [load]);

  // เพิ่มหรืออัปเดตลูกค้าตามเบอร์โทร
  const upsertCustomers = useCallback(
    async (list) => {
      if (isDemoMode) {
        setCustomers((prev) => {
          const map = new Map(prev.map((x) => [x.phone, x]));
          for (const c of list) {
            const old = map.get(c.phone);
            map.set(c.phone, {
              ...(old || {
                id: crypto.randomUUID(),
                created_at: new Date().toISOString(),
              }),
              ...c,
            });
          }
          return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'th'));
        });
        return;
      }
      const { error: e } = await supabase.from('customers').upsert(list, { onConflict: 'phone' });
      if (e) throw new Error(e.message);
      await load();
    },
    [load],
  );

  const deleteCustomer = useCallback(
    async (id) => {
      if (isDemoMode) {
        setCustomers((prev) => prev.filter((x) => x.id !== id));
        return;
      }
      const { error: e } = await supabase.from('customers').delete().eq('id', id);
      if (e) throw new Error(e.message);
      await load();
    },
    [load],
  );

  // ส่งสรุปเข้า LINE ใหม่ (หลังลูกค้าเติมโควตาหรือแก้การตั้งค่าแล้ว)
  const retryPush = useCallback(async (id) => {
    if (isDemoMode) {
      setCalls((prev) => prev.map((c) => (c.id === id ? { ...c, stage: 'sent', line_error: null } : c)));
      return { stage: 'sent', line_error: null };
    }
    // ให้ backend ส่งเข้า LINE ใหม่ (ใช้ token ของพนักงานที่ล็อกอินอยู่)
    try {
      if (!BACKEND_URL) throw new Error('ยังไม่ได้ตั้งค่า NEXT_PUBLIC_BACKEND_URL');
      const { data } = await supabase.auth.getSession();
      const res = await fetch(`${BACKEND_URL}/api/calls/${id}/push`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${data.session?.access_token || ''}`,
        },
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'ส่งใหม่ไม่สำเร็จ');
      // ผลลัพธ์จะเข้ามาทาง Realtime อยู่แล้ว แต่อัปเดตทันทีให้เห็นเร็วขึ้น
      setCalls((prev) => prev.map((c) => (c.id === id ? { ...c, ...body } : c)));
      return body;
    } catch (e) {
      window.alert(e.message);
    }
  }, []);

  const value = useMemo(
    () => ({
      customers,
      calls,
      loading,
      error,
      reload: load,
      upsertCustomers,
      deleteCustomer,
      retryPush,
    }),
    [customers, calls, loading, error, load, upsertCustomers, deleteCustomer, retryPush],
  );
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}
