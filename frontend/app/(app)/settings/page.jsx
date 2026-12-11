'use client';

import { useEffect, useState } from 'react';
import { BACKEND_URL, supabase } from '@/lib/supabase.js';
import { ChatIcon, ClockIcon, GlobeIcon, PhoneIcon, SendIcon } from '@/components/Icons.jsx';
import LineGroupChat from '@/components/LineGroupChat.jsx';
import {
  DAY_LABELS, DEFAULT_LOW_MINUTES, LINE_TEXT_LIMIT, MONTHLY_MINUTES,
} from '@/lib/format.js';
import { saveWorkspacePrefs, useWorkspacePrefs } from '@/lib/workspace.js';
import { staffRequest } from '@/lib/staff.js';

const STORAGE_KEY = 'nong-hinon-settings';
const WEEK = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DEFAULT_PREFS = { lang: 'both', includePhone: true };
const SAMPLE_PHONE = '081-111-4521';
const SAMPLE = {
  th: 'สายเข้า 14:32 · ลูกค้าใหม่ · 081-111-4521\nสนใจแกรนิตดำ ขนาด 60 × 60 ซม. จำนวน 20 แผ่น จัดส่งที่บางนา ขอให้ฝ่ายขายติดต่อกลับพร้อมใบเสนอราคา',
  en: 'Call 14:32 · New customer · 081-111-4521\nAsked about 20 black granite tiles, 60 × 60 cm, delivered to Bang Na. Sales should follow up with a quotation.',
};

function demoPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return {
      lang: ['both', 'th', 'en'].includes(saved?.summaryLang) ? saved.summaryLang : DEFAULT_PREFS.lang,
      includePhone: saved?.includePhone !== false,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export default function SettingsPage() {
  const demo = !supabase;
  const [form, setForm] = useState(DEFAULT_PREFS);
  const [saved, setSaved] = useState(DEFAULT_PREFS);
  const [lineStatus, setLineStatus] = useState(null);
  const [statusError, setStatusError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [schedule, setSchedule] = useState(null);
  const [lowMinutes, setLowMinutes] = useState(String(DEFAULT_LOW_MINUTES));
  const [hoursDirty, setHoursDirty] = useState(false);
  const [savingHours, setSavingHours] = useState(false);
  const workspace = useWorkspacePrefs();

  useEffect(() => {
    if (!workspace || hoursDirty) return;
    setSchedule(workspace.schedule);
    setLowMinutes(String(workspace.lowMinutes));
  }, [workspace, hoursDirty]);

  function setDay(key, patch) {
    setSchedule((current) => ({ ...current, [key]: { ...current[key], ...patch } }));
    setHoursDirty(true);
  }

  async function saveHours(event) {
    event.preventDefault();
    const bad = WEEK.find((key) => schedule[key].on && schedule[key].open >= schedule[key].close);
    if (bad) {
      setNotice({ ok: false, text: `วัน${DAY_LABELS[bad]}: เวลาปิดต้องหลังเวลาเปิด` });
      return;
    }
    const minutes = Number(lowMinutes);
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > MONTHLY_MINUTES) {
      setNotice({ ok: false, text: `ตั้งการแจ้งเตือนได้ 0 ถึง ${MONTHLY_MINUTES} นาที` });
      return;
    }
    setNotice(null);
    setSavingHours(true);
    try {
      await saveWorkspacePrefs({ schedule, lowMinutes: minutes });
      setHoursDirty(false);
      setNotice({ ok: true, text: 'บันทึกเวลาทำการและการแจ้งเตือนนาทีแล้ว' });
    } catch (error) {
      setNotice({ ok: false, text: error.message || 'บันทึกเวลาทำการไม่สำเร็จ' });
    } finally {
      setSavingHours(false);
    }
  }

  useEffect(() => {
    if (demo) {
      const prefs = demoPrefs();
      setSaved(prefs);
      setForm(prefs);
      return;
    }
    if (!BACKEND_URL) return;

    const controller = new AbortController();
    staffRequest('/api/line/status', { signal: controller.signal }).then((status) => {
      if (controller.signal.aborted) return;
      setLineStatus(status);
      if (status.summaryPrefs) {
        setSaved(status.summaryPrefs);
        setForm(status.summaryPrefs);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setStatusError('ตรวจสอบสถานะ LINE ไม่สำเร็จ');
    });
    return () => controller.abort();
  }, [demo, refresh]);

  const dirty = form.lang !== saved.lang || form.includePhone !== saved.includePhone;
  const checking = Boolean(BACKEND_URL && !demo && !lineStatus && !statusError);
  const lineReady = Boolean(lineStatus?.tokenSet && lineStatus?.groupConnected);
  const quota = lineStatus?.quota;
  const preview = (form.lang === 'both' ? [SAMPLE.th, SAMPLE.en] : [SAMPLE[form.lang]])
    .map((text) => form.includePhone ? text : text.replace(` · ${SAMPLE_PHONE}`, ''));

  async function save() {
    setNotice(null);
    setSaving(true);
    try {
      if (demo) {
        const previous = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          ...previous,
          summaryLang: form.lang,
          includePhone: form.includePhone,
        }));
        setSaved(form);
        setNotice({ ok: true, text: 'บันทึกการตั้งค่าเดโมในเครื่องแล้ว' });
      } else {
        const prefs = await staffRequest('/api/settings/summary', { method: 'PUT', body: form });
        setSaved(prefs);
        setForm(prefs);
        setNotice({ ok: true, text: 'บันทึกรูปแบบสรุปสำหรับ LINE แล้ว' });
      }
    } catch (error) {
      setNotice({ ok: false, text: error.message || 'บันทึกการตั้งค่าไม่สำเร็จ' });
    } finally {
      setSaving(false);
    }
  }

  async function testPush() {
    setNotice(null);
    setSending(true);
    try {
      await staffRequest('/api/line/test-push', { method: 'POST' });
      setNotice({ ok: true, text: 'ส่งข้อความทดสอบแล้ว ลองเปิดกลุ่ม LINE ฝ่ายขายเพื่อตรวจสอบ' });
    } catch (error) {
      setNotice({ ok: false, text: error.message || 'ส่งข้อความทดสอบไม่สำเร็จ' });
    } finally {
      setSending(false);
    }
  }

  const connectionLabel = checking ? 'กำลังตรวจสอบ…'
    : demo ? 'โหมดเดโม'
      : lineStatus ? (lineStatus.tokenSet ? 'ตั้งค่าแล้ว' : 'รอทีมตั้งค่า') : 'ตรวจสอบไม่ได้';
  const groupLabel = checking ? 'กำลังตรวจสอบ…'
    : lineStatus ? (lineStatus.groupConnected ? 'เชื่อมแล้ว' : 'รอทีมเชื่อมกลุ่ม') : 'ยังไม่มีสถานะ';

  return (
    <main className="main">
      <header className="page-header">
        <div className="page-title">
          <h1>ตั้งค่า</h1>
          <p className="muted">จัดการการส่งสรุปสายเข้ากลุ่ม LINE ฝ่ายขาย</p>
        </div>
      </header>

      {notice && (
        <div className={`alert${notice.ok ? ' alert-ok' : ''}`} role="status">
          {notice.text}
          <button type="button" className="alert-close" aria-label="ปิดข้อความ" onClick={() => setNotice(null)}>×</button>
        </div>
      )}

      <div className="settings-grid">
        <div className="settings-stack">
          <section className="card settings-card" aria-labelledby="line-title">
            <div className="settings-head">
              <span className="settings-icon line"><ChatIcon width={22} height={22} /></span>
              <div>
                <h2 id="line-title">LINE Official Account</h2>
                <p>ส่งสรุปหลังวางสายเข้ากลุ่มฝ่ายขาย</p>
              </div>
            </div>

            <div className="status-row"><span>การตั้งค่า LINE OA</span><strong>{connectionLabel}</strong></div>
            <div className="status-row"><span>กลุ่ม LINE ฝ่ายขาย</span><strong>{groupLabel}</strong></div>
            {quota?.ok && typeof quota.used === 'number' && (
              <div className="status-row">
                <span>ข้อความที่ใช้เดือนนี้</span>
                <strong>{quota.used.toLocaleString('th-TH')}{quota.limit == null ? '' : ` / ${quota.limit.toLocaleString('th-TH')}`}</strong>
              </div>
            )}
            {quota?.ok === false && <p className="hint">ยังตรวจสอบโควตาจาก LINE ไม่ได้</p>}

            <button type="button" className="btn btn-outline" onClick={testPush} disabled={!lineReady || sending}>
              <SendIcon />{sending ? 'กำลังส่ง…' : 'ส่งข้อความทดสอบเข้ากลุ่ม LINE'}
            </button>

            {statusError && (
              <div className="settings-retry" role="status">
                <span className="hint">{statusError}</span>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => {
                  setStatusError('');
                  setRefresh((value) => value + 1);
                }}>
                  ตรวจสอบอีกครั้ง
                </button>
              </div>
            )}
            {!checking && !statusError && !lineReady && <p className="hint">ทีมงานจะช่วยเชื่อม LINE OA และทดสอบกับกลุ่มที่คุณเลือกก่อนเริ่มใช้งาน</p>}
          </section>

          {lineStatus && 'chatGroup' in lineStatus && (
            <LineGroupChat key={lineStatus.chatGroup?.id} group={lineStatus.chatGroup} request={staffRequest} />
          )}

          <form className="card settings-card" aria-labelledby="hours-title" onSubmit={saveHours}>
            <div className="settings-head">
              <span className="settings-icon"><ClockIcon width={22} height={22} /></span>
              <div>
                <h2 id="hours-title">เวลาทำการและการแจ้งเตือน</h2>
                <p>ใช้แยกสายในเวลาและนอกเวลาทำการบน Dashboard</p>
              </div>
            </div>
            {schedule && (
              <div className="hours-table" role="group" aria-label="เวลาทำการรายสัปดาห์" style={{ display: 'grid', gap: 8 }}>
                {WEEK.map((key) => (
                  <div key={key} style={{ display: 'grid', gridTemplateColumns: 'minmax(110px,1fr) auto auto', gap: 10, alignItems: 'center' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44 }}>
                      <input type="checkbox" checked={schedule[key].on} onChange={(e) => setDay(key, { on: e.target.checked })} />
                      {DAY_LABELS[key]}
                    </label>
                    {schedule[key].on ? (
                      <>
                        <input type="time" aria-label={`เวลาเปิดวัน${DAY_LABELS[key]}`} value={schedule[key].open} onChange={(e) => setDay(key, { open: e.target.value })} />
                        <input type="time" aria-label={`เวลาปิดวัน${DAY_LABELS[key]}`} value={schedule[key].close} onChange={(e) => setDay(key, { close: e.target.value })} />
                      </>
                    ) : <span className="muted small" style={{ gridColumn: 'span 2' }}>ปิดทำการ</span>}
                  </div>
                ))}
              </div>
            )}
            <label className="input-group">
              แจ้งเตือนเมื่อนาทีเหลือไม่เกิน (นาที)
              <input type="number" inputMode="numeric" min={0} max={MONTHLY_MINUTES} step={1} value={lowMinutes} onChange={(e) => { setLowMinutes(e.target.value); setHoursDirty(true); }} />
              <span className="hint">แพ็กเกจ {MONTHLY_MINUTES} นาทีต่อเดือน · ใส่ 0 เพื่อปิดการแจ้งเตือน</span>
            </label>
            <div className="actions">
              <button type="submit" className="btn btn-gold" disabled={!hoursDirty || savingHours}>{savingHours ? 'กำลังบันทึก…' : 'บันทึกเวลาทำการ'}</button>
            </div>
          </form>
          <section className="card settings-card settings-forwarding" aria-labelledby="forwarding-title">
            <div className="settings-head">
              <span className="settings-icon"><PhoneIcon width={22} height={22} /></span>
              <div>
                <h2 id="forwarding-title">โอนสายจากเบอร์มือถือเดิม</h2>
                <p>ทีมงานจะช่วยยืนยันเบอร์ปลายทาง ตั้งค่าโอนสาย และโทรทดสอบร่วมกับคุณ</p>
              </div>
            </div>
          </section>
        </div>

        <section className="card settings-card" aria-labelledby="summary-title">
          <div className="settings-head">
            <span className="settings-icon"><GlobeIcon width={22} height={22} /></span>
            <div>
              <h2 id="summary-title">รูปแบบสรุปการโทร</h2>
              <p>เลือกภาษาและการแสดงเบอร์ในข้อความที่ส่งเข้า LINE</p>
            </div>
          </div>

          <label className="input-group">
            ภาษาสรุป
            <select value={form.lang} disabled={checking || saving} onChange={(event) => setForm({ ...form, lang: event.target.value })}>
              <option value="both">ไทยและอังกฤษ</option>
              <option value="th">ไทย</option>
              <option value="en">อังกฤษ</option>
            </select>
          </label>

          <label className="switch-row">
            <span>ใส่เบอร์โทรลูกค้าในสรุป</span>
            <span className="switch">
              <input type="checkbox" checked={form.includePhone} disabled={checking || saving} onChange={(event) => setForm({ ...form, includePhone: event.target.checked })} />
              <span />
            </span>
          </label>

          <div className="block-head">
            <span className="section-label">ตัวอย่างข้อความใน LINE</span>
            <span className="hint">{preview.join('\n\n').length.toLocaleString()} / {LINE_TEXT_LIMIT.toLocaleString()} ตัวอักษร</span>
          </div>
          <div className="line-preview">
            {preview.map((text) => <div key={text} className="line-bubble">{text}</div>)}
          </div>
          <div className="actions">
            <button type="button" className="btn btn-gold" onClick={save} disabled={!dirty || saving || (!demo && !lineStatus)}>
              {saving ? 'กำลังบันทึก…' : 'บันทึกรูปแบบสรุป'}
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
