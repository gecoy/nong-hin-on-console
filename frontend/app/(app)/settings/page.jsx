'use client';

import { useEffect, useRef, useState } from 'react';
import { BACKEND_URL, supabase } from '@/lib/supabase.js';
import { ArrowRightIcon, ChatIcon, ClockIcon, GlobeIcon, PhoneIcon, SendIcon } from '@/components/Icons.jsx';
import LineGroupChat from '@/components/LineGroupChat.jsx';
import BusinessHoursCard from '@/components/BusinessHoursCard.jsx';
import { DAY_KEYS, LINE_TEXT_LIMIT } from '@/lib/format.js';
import { useWorkspacePrefs } from '@/lib/workspace.js';
import { staffRequest } from '@/lib/staff.js';

const STORAGE_KEY = 'nong-hinon-settings';
const STATUS_CACHE = 'nong-hinon-line-status';
const DEFAULT_PREFS = { lang: 'both', includePhone: true };
const SAMPLE_PHONE = '081-111-4521';
const SAMPLE = {
  th: 'สายเข้า 14:32 · ลูกค้าใหม่ · 081-111-4521\nสนใจแกรนิตดำ ขนาด 60 × 60 ซม. จำนวน 20 แผ่น จัดส่งที่บางนา ขอให้ฝ่ายขายติดต่อกลับพร้อมใบเสนอราคา',
  en: 'Call 14:32 · New customer · 081-111-4521\nAsked about 20 black granite tiles, 60 × 60 cm, delivered to Bang Na. Sales should follow up with a quotation.',
};
const SECTIONS = [
  { id: 'line', title: 'LINE Official Account', detail: 'สถานะการเชื่อมต่อ ส่งข้อความทดสอบ และแชทกลุ่ม', Icon: ChatIcon },
  { id: 'summary', title: 'รูปแบบสรุปการโทร', detail: 'เลือกภาษาและข้อมูลที่แสดงในข้อความสรุป', Icon: GlobeIcon },
  { id: 'hours', title: 'เวลาทำการและการแจ้งเตือน', detail: 'กำหนดเวลารายวันและระดับนาทีคงเหลือที่ให้เตือน', Icon: ClockIcon },
  { id: 'forwarding', title: 'โอนสายจากเบอร์เดิม', detail: 'ดูขั้นตอนที่ทีมงานช่วยตั้งค่าและทดสอบ', Icon: PhoneIcon },
];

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

// สถานะ LINE ล่าสุดของแท็บนี้ แสดงทันทีระหว่างรอผลใหม่จาก LINE
function readCachedStatus() {
  try {
    return JSON.parse(sessionStorage.getItem(STATUS_CACHE)) || null;
  } catch {
    return null;
  }
}

function StatusValue({ loading, children, tone }) {
  if (loading) return <span className="status-skeleton" aria-label="กำลังตรวจสอบ" />;
  return <strong className={tone ? `status-${tone}` : undefined}>{children}</strong>;
}

export default function SettingsPage() {
  const demo = !supabase;
  const [form, setForm] = useState(DEFAULT_PREFS);
  const [saved, setSaved] = useState(DEFAULT_PREFS);
  const [lineStatus, setLineStatus] = useState(null);
  const [fresh, setFresh] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [section, setSection] = useState('');
  const workspace = useWorkspacePrefs();
  const sectionHeading = useRef(null);
  const previousTile = useRef(null);

  useEffect(() => {
    if (section) sectionHeading.current?.focus();
    else if (previousTile.current) {
      document.getElementById(`settings-tile-${previousTile.current}`)?.focus();
      previousTile.current = null;
    }
  }, [section]);

  useEffect(() => {
    if (demo) {
      const prefs = demoPrefs();
      setSaved(prefs);
      setForm(prefs);
      return;
    }
    if (!BACKEND_URL) return;

    const cached = readCachedStatus();
    if (cached) {
      setLineStatus(cached);
      if (cached.summaryPrefs) {
        setSaved(cached.summaryPrefs);
        setForm(cached.summaryPrefs);
      }
    }
    const controller = new AbortController();
    staffRequest('/api/line/status', { signal: controller.signal }).then((status) => {
      if (controller.signal.aborted) return;
      setLineStatus(status);
      setFresh(true);
      try { sessionStorage.setItem(STATUS_CACHE, JSON.stringify(status)); } catch { /* ไม่มี storage ก็ใช้ต่อได้ */ }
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
  const updating = Boolean(BACKEND_URL && !demo && !fresh && !statusError);
  const lineReady = Boolean(lineStatus?.tokenSet && lineStatus?.groupConnected);
  const quota = lineStatus?.quota;
  const quotaKnown = quota?.ok && typeof quota.used === 'number';
  const quotaPercent = quotaKnown && quota.limit ? Math.min(100, (quota.used / quota.limit) * 100) : 0;
  const preview = (form.lang === 'both' ? [SAMPLE.th, SAMPLE.en] : [SAMPLE[form.lang]])
    .map((text) => form.includePhone ? text : text.replace(` · ${SAMPLE_PHONE}`, ''));

  async function save() {
    setNotice(null);
    setSaving(true);
    try {
      if (demo) {
        const previous = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...previous, summaryLang: form.lang, includePhone: form.includePhone }));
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

  const connection = demo ? ['โหมดเดโม', null]
    : lineStatus ? (lineStatus.tokenSet ? ['ตั้งค่าแล้ว', 'ok'] : ['รอทีมตั้งค่า', 'wait']) : ['ตรวจสอบไม่ได้', 'wait'];
  const group = demo ? ['ตัวอย่าง', null]
    : lineStatus ? (lineStatus.groupConnected ? ['เชื่อมแล้ว', 'ok'] : ['รอทีมเชื่อมกลุ่ม', 'wait']) : ['ยังไม่มีสถานะ', 'wait'];
  const showChat = lineStatus && 'chatGroup' in lineStatus;

  const SHORT_DAYS = { sun: 'อา.', mon: 'จ.', tue: 'อ.', wed: 'พ.', thu: 'พฤ.', fri: 'ศ.', sat: 'ส.' };
  const openDays = workspace ? DAY_KEYS.filter((day) => workspace.schedule[day]?.on) : [];
  const firstOpen = openDays.length ? workspace.schedule[openDays[0]] : null;
  const tileStatus = {
    line: demo ? ['โหมดเดโม', ''] : lineReady ? ['เชื่อมแล้ว', 'ok'] : lineStatus ? ['ยังไม่พร้อม', 'wait'] : null,
    summary: [{ both: 'ไทยและอังกฤษ', th: 'ภาษาไทย', en: 'ภาษาอังกฤษ' }[saved.lang] + (saved.includePhone ? ' · มีเบอร์โทร' : ''), ''],
    hours: workspace ? [openDays.length
      ? `เปิด ${openDays.length} วัน · ${firstOpen.open}–${firstOpen.close} · เตือนเมื่อเหลือ ${workspace.lowMinutes} นาที`
      : 'ยังไม่ได้ตั้งเวลาทำการ', ''] : null,
    forwarding: ['ทีมงานช่วยตั้งค่าให้', ''],
  };

  return (
    <main className="main">
      <header className="page-header">
        <div className="page-title">
          {section && (
            <button type="button" className="link-btn settings-back" onClick={() => {
              previousTile.current = section;
              setSection('');
              setNotice(null);
            }}><ArrowRightIcon width={16} height={16} />กลับไปหน้าตั้งค่า</button>
          )}
          <h1 ref={sectionHeading} tabIndex={-1}>{SECTIONS.find(({ id }) => id === section)?.title ?? 'ตั้งค่า'}</h1>
        </div>
      </header>

      {notice && (
        <div className={`alert${notice.ok ? ' alert-ok' : ''}`} role="status">
          {notice.text}
          <button type="button" className="alert-close" aria-label="ปิดข้อความ" onClick={() => setNotice(null)}>×</button>
        </div>
      )}

      {!section && (
        <div className="settings-grid" aria-label="หมวดตั้งค่า">
          {SECTIONS.map(({ id, title, detail, Icon }) => (
            <button key={id} id={`settings-tile-${id}`} type="button" className="card settings-tile" onClick={() => {
              setNotice(null);
              setSection(id);
            }}>
              <span className={`settings-icon${id === 'line' ? ' line' : ''}`} aria-hidden="true"><Icon width={22} height={22} /></span>
              <span><strong>{title}</strong><small>{detail}</small>
                {tileStatus[id] && <em className={'settings-tile-status' + (tileStatus[id][1] ? ` ${tileStatus[id][1]}` : '')}>{tileStatus[id][0]}</em>}
              </span>
              <ArrowRightIcon className="settings-tile-arrow" width={18} height={18} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      <div hidden={section !== 'hours'}><BusinessHoursCard onNotice={setNotice} /></div>

      {section === 'line' && (
        <div className="line-section">
        <section className="card settings-card" aria-labelledby="line-title" aria-busy={updating}>
          <div className="settings-head">
            <span className="settings-icon line"><ChatIcon width={22} height={22} /></span>
            <div>
              <h2 id="line-title">LINE Official Account</h2>
              <p>ส่งสรุปหลังวางสายเข้ากลุ่มฝ่ายขาย</p>
            </div>
            {updating && lineStatus && <span className="status-refresh" role="status">กำลังอัปเดต…</span>}
          </div>

          <dl className="status-list">
            <div className="status-row"><dt>การตั้งค่า LINE OA</dt><dd><StatusValue loading={checking} tone={connection[1]}>{connection[0]}</StatusValue></dd></div>
            <div className="status-row"><dt>กลุ่ม LINE ฝ่ายขาย</dt><dd><StatusValue loading={checking} tone={group[1]}>{group[0]}</StatusValue></dd></div>
            <div className="status-row status-quota">
              <dt>ข้อความ LINE ที่ใช้เดือนนี้</dt>
              <dd>
                <StatusValue loading={checking}>
                  {demo ? 'ดูได้เมื่อเชื่อม LINE จริง'
                    : quotaKnown ? `${quota.used.toLocaleString('th-TH')}${quota.limit == null ? '' : ` / ${quota.limit.toLocaleString('th-TH')}`}`
                      : quota?.ok === false ? 'ตรวจสอบไม่ได้' : '–'}
                </StatusValue>
              </dd>
              <span className="quota-meter" aria-hidden="true"><span style={{ width: `${quotaPercent}%` }} /></span>
            </div>
          </dl>

          <button type="button" className="btn btn-outline" onClick={testPush} disabled={!lineReady || sending}>
            <SendIcon />{sending ? 'กำลังส่ง…' : 'ส่งข้อความทดสอบเข้ากลุ่ม LINE'}
          </button>

          {statusError ? (
            <div className="settings-retry" role="status">
              <span className="hint">{statusError}</span>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => {
                setStatusError('');
                setRefresh((value) => value + 1);
              }}>
                ตรวจสอบอีกครั้ง
              </button>
            </div>
          ) : (
            <p className="hint">
              {lineReady || demo ? 'โควตาข้อความเป็นของบัญชี LINE OA และนับตามจำนวนคนในกลุ่ม แยกจากนาทีของน้องหินอ่อน'
                : 'ทีมงานจะช่วยเชื่อม LINE OA และทดสอบกับกลุ่มที่คุณเลือกก่อนเริ่มใช้งาน'}
            </p>
          )}
        </section>
        {showChat && <LineGroupChat key={lineStatus.chatGroup?.id} group={lineStatus.chatGroup} request={staffRequest} />}
        </div>
      )}

      {section === 'summary' && (
        <section className="card settings-card summary-compact" aria-labelledby="summary-title">
          <div className="settings-head">
            <span className="settings-icon"><GlobeIcon width={22} height={22} /></span>
            <div>
              <h2 id="summary-title">รูปแบบสรุปการโทร</h2>
              <p>เลือกภาษาและการแสดงเบอร์ในข้อความที่ส่งเข้า LINE</p>
            </div>
          </div>

          <div className="summary-body">
          <div className="summary-controls">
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

          <div className="actions">
            <button type="button" className="btn btn-gold" onClick={save} disabled={!dirty || saving || (!demo && !lineStatus)}>
              {saving ? 'กำลังบันทึก…' : 'บันทึกรูปแบบสรุป'}
            </button>
          </div>
          </div>
          <div className="summary-preview">
          <div className="block-head">
            <span className="section-label">ตัวอย่างข้อความใน LINE</span>
            <span className="hint">{preview.join('\n\n').length.toLocaleString()} / {LINE_TEXT_LIMIT.toLocaleString()} ตัวอักษร</span>
          </div>
          <div className="line-preview">
            {preview.map((text) => <div key={text} className="line-bubble">{text}</div>)}
          </div>
          </div>
          </div>
        </section>
      )}



      {section === 'forwarding' && (
        <section className="card settings-note" aria-label="วิธีตั้งค่าโอนสาย">
          <span className="settings-icon"><PhoneIcon width={20} height={20} /></span>
          <div>
            <h2>ตั้งค่ากับทีมงาน</h2>
            <p>ทีมงานจะช่วยยืนยันเบอร์ปลายทาง ตั้งค่าโอนสาย และโทรทดสอบร่วมกับคุณ</p>
          </div>
        </section>
      )}
    </main>
  );
}
