'use client';

import { useEffect, useState } from 'react';
import { isDemoMode } from '@/lib/supabase.js';
import { readDemoValue, staffRequest } from '@/lib/staff.js';

const DEMO_KEY = 'nong-hinon-demo-agent-profile';
const EMPTY_PROFILE = { greeting: '', persona: '', instructions: '' };

export default function AgentPage() {
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (isDemoMode) {
      setForm(readDemoValue(DEMO_KEY, EMPTY_PROFILE));
      return;
    }
    const controller = new AbortController();
    staffRequest('/api/agent-profile', { signal: controller.signal })
      .then(setForm)
      .catch((err) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, []);

  async function save(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setSaved(false);
    setError('');
    try {
      if (isDemoMode) localStorage.setItem(DEMO_KEY, JSON.stringify(form));
      else setForm(await staffRequest('/api/agent-profile', { method: 'PUT', body: form }));
      setSaved(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="main">
      <header className="page-header"><div className="page-title"><h1>AI Agent</h1><p className="muted">ตั้งคำทักทาย บุคลิก และคำสั่งเสริมของน้องหินอ่อน</p></div></header>
      {error && <p className="form-error" role="alert">{error}</p>}
      {saved && <p className="alert alert-ok" role="status">บันทึกการตั้งค่าแล้ว</p>}
      {form ? (
        <form className="card settings-card agent-profile-form" onSubmit={save}>
          <p className="muted small">Agent ใช้ค่าจากหน้านี้เมื่อเชื่อมเครื่องมือ get_agent_profile ใน Botnoi ช่องที่เว้นว่างใช้ค่าจาก Botnoi</p>
          <label className="input-group">คำทักทาย<input maxLength={300} value={form.greeting} onChange={(e) => { setSaved(false); setForm({ ...form, greeting: e.target.value }); }} /></label>
          <label className="input-group">บุคลิก<textarea rows={3} maxLength={1200} value={form.persona} onChange={(e) => { setSaved(false); setForm({ ...form, persona: e.target.value }); }} /></label>
          <label className="input-group">คำสั่งเสริม<textarea rows={8} maxLength={8000} value={form.instructions} onChange={(e) => { setSaved(false); setForm({ ...form, instructions: e.target.value }); }} /></label>
          <div className="actions"><button type="submit" className="btn btn-dark" disabled={saving}>บันทึกการตั้งค่า</button></div>
        </form>
      ) : !error && <p className="muted" role="status">กำลังโหลดการตั้งค่า…</p>}
    </main>
  );
}
