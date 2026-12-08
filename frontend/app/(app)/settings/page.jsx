'use client';

import { useEffect, useMemo, useState } from 'react';
import { useData } from '@/lib/store.jsx';
import { BACKEND_URL } from '@/lib/supabase.js';
import { BellIcon, ChatIcon, CheckIcon, ClockIcon, CopyIcon, GemIcon, GlobeIcon, MicIcon, SendIcon } from '@/components/Icons.jsx';
import { DEMO_LINE_QUOTA, LINE_TEXT_LIMIT, MONTHLY_MINUTES, durationSec } from '@/lib/format.js';

const STORAGE_KEY = 'nong-hinon-settings';

const DAYS = [
  ['mon', 'จันทร์'], ['tue', 'อังคาร'], ['wed', 'พุธ'], ['thu', 'พฤหัสบดี'], ['fri', 'ศุกร์'], ['sat', 'เสาร์'], ['sun', 'อาทิตย์'],
];
const weekdays = (open, close) => Object.fromEntries(DAYS.map(([d], i) => [d, { on: i < 5, open, close }]));
const allDay = () => Object.fromEntries(DAYS.map(([d]) => [d, { on: true, open: '00:00', close: '23:59' }]));

const DEFAULTS = {
  groupId: '',
  summaryLang: 'both',
  includePhone: true,
  greeting: 'สวัสดีค่ะ Heritage Overseas หินอ่อนยินดีให้บริการค่ะ',
  voice: 'female-warm',
  schedule: weekdays('09:00', '17:00'),
  answerAfterHours: true,
  englishCallers: true,
  lowMinutes: 30,
  lowMinutesAlert: true,
  stones: 'แกรนิตดำ\nแกรนิตเทา\nแกรนิตแดง\nหินอ่อนขาว\nหินอ่อนคาราร่า\nหินอ่อนเบจ',
};

const SAMPLE = {
  th: 'สายเข้า 14:32 · ลูกค้าใหม่ · 081-111-4521\nคุณวิภาวรรณ จาก บจก. ไลฟ์สไตล์โฮม สนใจแกรนิตดำขัดเงา ขนาด 60×60 ซม. ประมาณ 180 ตร.ม. สำหรับปูพื้นโชว์รูมที่บางนา ต้องการของภายในเดือนมกราคม ขอให้ฝ่ายขายส่งใบเสนอราคาทาง LINE',
  en: 'Call 14:32 · New customer · 081-111-4521\nKhun Wipawan from Lifestyle Home Co., Ltd. is interested in polished black granite, 60×60 cm, about 180 sq.m. for a showroom floor in Bang Na. Needs delivery within January and asks Sales to send a quotation via LINE.',
};

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

export default function SettingsPage() {
  const { calls } = useData();
  const [saved, setSaved] = useState(DEFAULTS);
  const [form, setForm] = useState(DEFAULTS);
  const [secret, setSecret] = useState('');
  const [token, setToken] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('/api/line/webhook');
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    const s = loadSettings();
    setSaved(s);
    setForm(s);
    setWebhookUrl(`${BACKEND_URL || window.location.origin}/api/line/webhook`);
  }, []);

  const usedMin = Math.round(calls.reduce((s, c) => s + durationSec(c), 0) / 60);
  const leftMin = Math.max(0, MONTHLY_MINUTES - usedMin);
  const q = DEMO_LINE_QUOTA;

  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(saved) || secret || token, [form, saved, secret, token]);
  const connected = Boolean(token && form.groupId);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const setDay = (d, patch) => setForm((f) => ({ ...f, schedule: { ...f.schedule, [d]: { ...f.schedule[d], ...patch } } }));

  const preview = (form.summaryLang === 'both' ? [SAMPLE.th, SAMPLE.en] : [SAMPLE[form.summaryLang]])
    .map((t) => (form.includePhone ? t : t.replace(/ · 081-111-4521/, '')));
  const previewLen = preview.join('\n\n').length;

  async function copyWebhook() {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setNotice({ ok: false, text: 'คัดลอกไม่สำเร็จ กรุณาคัดลอกเอง' });
    }
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(form)); } catch { /* บันทึกไม่ได้ก็ใช้หน้านี้ต่อได้ */ }
    setSaved(form);
    setSecret('');
    setToken('');
    setNotice({ ok: true, text: 'บันทึกการตั้งค่าแล้ว' });
  }

  return (
    <main className="main">
      <header className="page-header">
        <div className="page-title">
          <span className="eyebrow">ตั้งค่าน้องหินอ่อน</span>
          <h1>ตั้งค่า</h1>
        </div>
      </header>

      {notice && (
        <div className={'alert ' + (notice.ok ? 'alert-ok' : '')} role="status">
          {notice.text}
          <button type="button" className="alert-close" aria-label="ปิดข้อความ" onClick={() => setNotice(null)}>×</button>
        </div>
      )}

      <div className="settings-grid">
        {/* LINE */}
        <section className="card settings-card" aria-labelledby="line-title">
          <div className="settings-head">
            <span className="settings-icon line"><ChatIcon width={22} height={22} /></span>
            <div>
              <h2 id="line-title">เชื่อมต่อ LINE Official Account</h2>
              <p>ใช้ส่งสรุปการโทรเข้ากลุ่ม LINE ของทีมขาย</p>
            </div>
          </div>

          <div className="status-row">
            <span>สถานะ</span>
            <span className={'stage-badge ' + (connected ? 'ok' : 'busy')}><span className="dot" />{connected ? 'พร้อมเชื่อมต่อ' : 'ยังไม่ได้เชื่อมต่อ'}</span>
          </div>

          <div className="input-group">
            Webhook URL
            <div className="copy-field">
              <code>{webhookUrl}</code>
              <button type="button" className="btn btn-outline btn-sm" onClick={copyWebhook}>
                {copied ? <><CheckIcon />คัดลอกแล้ว</> : <><CopyIcon />คัดลอก</>}
              </button>
            </div>
            <span className="hint">นำไปวางที่ LINE Developers › Messaging API › Webhook settings แล้วเปิด Use webhook</span>
          </div>

          <label className="input-group">
            Channel secret
            <input type="password" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="••••••••••••" />
          </label>
          <label className="input-group">
            Channel access token
            <input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder="••••••••••••" />
          </label>
          <label className="input-group">
            Group ID (กลุ่ม LINE ที่จะรับสรุป)
            <input value={form.groupId} onChange={set('groupId')} placeholder="Cxxxxxxxxxxxxxxxx" />
            <span className="hint">เชิญบอทเข้ากลุ่ม LINE ของทีมขาย ระบบจะได้ Group ID มาจาก Webhook เอง ไม่ต้องหาเอง</span>
          </label>

          <div className="quota-box">
            <div className="quota-row">
              <span>โควตาข้อความ LINE เดือนนี้ ({q.plan})</span>
              <strong>{q.used} / {q.limit}</strong>
            </div>
            <div className="bar"><span style={{ width: `${Math.min(100, (q.used / q.limit) * 100)}%` }} /></div>
            <span className="hint">ส่งสรุปเข้ากลุ่ม 1 ครั้ง LINE นับตามจำนวนสมาชิกในกลุ่ม (กลุ่มนี้ {q.groupMembers} คน = {q.groupMembers} ข้อความ) ค่าข้อความเป็นค่าใช้จ่ายของบัญชี LINE ลูกค้า · ตัวเลขตัวอย่าง</span>
          </div>

          <span className="hint">ค่าลับ (Channel secret / access token) ใส่ที่ environment ของ backend เท่านั้น ช่องในหน้านี้เป็น Mock ยังไม่บันทึกค่า</span>
          <button type="button" className="btn btn-outline" disabled={!connected} onClick={() => setNotice({ ok: true, text: 'ส่งข้อความทดสอบเข้ากลุ่มแล้ว (โหมดตัวอย่าง)' })}>
            <SendIcon />ส่งข้อความทดสอบ
          </button>
        </section>

        {/* Summary */}
        <section className="card settings-card" aria-labelledby="summary-title">
          <div className="settings-head">
            <span className="settings-icon"><GlobeIcon width={22} height={22} /></span>
            <div>
              <h2 id="summary-title">สรุปการโทร</h2>
              <p>น้องหินอ่อนสรุปเนื้อหาที่ลูกค้าพูดเป็นข้อความสั้น ๆ ใช้ได้ทุกเรื่อง ไม่ว่าจะถามสินค้า การขนส่ง หรือการชำระเงิน</p>
            </div>
          </div>

          <label className="input-group">
            ภาษาของสรุป
            <select value={form.summaryLang} onChange={set('summaryLang')}>
              <option value="th">ไทย</option>
              <option value="en">English</option>
              <option value="both">ไทย + English</option>
            </select>
          </label>

          <div className="switch-row">
            <span>ใส่เบอร์โทรลูกค้าในสรุป</span>
            <label className="switch"><input type="checkbox" checked={form.includePhone} onChange={set('includePhone')} aria-label="ใส่เบอร์โทรลูกค้าในสรุป" /><span /></label>
          </div>

          <div className="block-head">
            <span className="section-label">ตัวอย่างข้อความใน LINE</span>
            <span className="hint">{previewLen.toLocaleString()} / {LINE_TEXT_LIMIT.toLocaleString()} ตัวอักษร</span>
          </div>
          <div className="line-preview">
            {preview.map((t, i) => (
              <div key={i} className="line-bubble">{t}</div>
            ))}
          </div>
          <span className="hint">ข้อความ LINE 1 ข้อความยาวได้ไม่เกิน 5,000 ตัวอักษร ถ้าสรุปยาวเกิน ระบบจะย่อให้สั้นลงก่อนส่ง</span>
        </section>

        {/* Schedule */}
        <section className="card settings-card" aria-labelledby="schedule-title">
          <div className="settings-head">
            <span className="settings-icon"><ClockIcon width={22} height={22} /></span>
            <div>
              <h2 id="schedule-title">เวลาทำการ</h2>
              <p>ตั้งเวลาของแต่ละวันในสัปดาห์ นอกเวลานี้น้องหินอ่อนจะแจ้งลูกค้าว่าฝ่ายขายจะติดต่อกลับในวันทำการ</p>
            </div>
          </div>
          <div className="quick-row">
            <button type="button" className="pill" onClick={() => setForm((f) => ({ ...f, schedule: weekdays('09:00', '17:00') }))}>จ.–ศ. 9:00–17:00</button>
            <button type="button" className="pill" onClick={() => setForm((f) => ({ ...f, schedule: allDay() }))}>24 ชั่วโมงทุกวัน</button>
          </div>
          <div className="week">
            {DAYS.map(([d, label]) => {
              const day = form.schedule[d];
              return (
                <div key={d} className={'week-row' + (day.on ? '' : ' off')}>
                  <label className="switch"><input type="checkbox" checked={day.on} onChange={(e) => setDay(d, { on: e.target.checked })} aria-label={`เปิดทำการวัน${label}`} /><span /></label>
                  <span className="week-day">{label}</span>
                  {day.on ? (
                    <span className="week-times">
                      <input type="time" value={day.open} onChange={(e) => setDay(d, { open: e.target.value })} aria-label={`เวลาเปิดวัน${label}`} />
                      <span aria-hidden="true">–</span>
                      <input type="time" value={day.close} onChange={(e) => setDay(d, { close: e.target.value })} aria-label={`เวลาปิดวัน${label}`} />
                    </span>
                  ) : (
                    <span className="muted small">ปิด</span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="switch-row">
            <span>รับสายนอกเวลาทำการด้วย (จดเรื่องไว้ให้)</span>
            <label className="switch"><input type="checkbox" checked={form.answerAfterHours} onChange={set('answerAfterHours')} aria-label="รับสายนอกเวลาทำการ" /><span /></label>
          </div>
        </section>

        {/* Package & alerts */}
        <section className="card settings-card" aria-labelledby="plan-title">
          <div className="settings-head">
            <span className="settings-icon"><BellIcon width={22} height={22} /></span>
            <div>
              <h2 id="plan-title">แพ็กเกจและการแจ้งเตือน</h2>
              <p>นาทีโทรที่เหลือในเดือนนี้</p>
            </div>
          </div>
          <div className="quota-box">
            <div className="quota-row">
              <span>นาทีคงเหลือ</span>
              <strong>{leftMin} นาที</strong>
            </div>
            <div className="bar"><span style={{ width: `${Math.min(100, (usedMin / MONTHLY_MINUTES) * 100)}%` }} /></div>
            <span className="hint">ใช้ไป {usedMin} จาก {MONTHLY_MINUTES} นาที</span>
          </div>
          <div className="switch-row">
            <span>แจ้งเตือนเมื่อนาทีเหลือน้อย</span>
            <label className="switch"><input type="checkbox" checked={form.lowMinutesAlert} onChange={set('lowMinutesAlert')} aria-label="แจ้งเตือนเมื่อนาทีเหลือน้อย" /><span /></label>
          </div>
          <label className="input-group">
            แจ้งเตือนเมื่อเหลือต่ำกว่า (นาที)
            <input type="number" min="0" step="5" value={form.lowMinutes} onChange={set('lowMinutes')} disabled={!form.lowMinutesAlert} />
            <span className="hint">ระบบจะแจ้งในกลุ่ม LINE และแสดงบน Dashboard</span>
          </label>
        </section>

        {/* Bot */}
        <section className="card settings-card" aria-labelledby="bot-title">
          <div className="settings-head">
            <span className="settings-icon"><MicIcon width={22} height={22} /></span>
            <div>
              <h2 id="bot-title">เสียงและคำทักทาย</h2>
              <p>สิ่งที่ลูกค้าได้ยินเมื่อน้องหินอ่อนรับสาย</p>
            </div>
          </div>
          <label className="input-group">
            คำทักทายเมื่อรับสาย
            <textarea rows={2} value={form.greeting} onChange={set('greeting')} />
          </label>
          <label className="input-group">
            เสียง
            <select value={form.voice} onChange={set('voice')}>
              <option value="female-warm">ผู้หญิง · นุ่มนวล สุภาพ</option>
              <option value="female-bright">ผู้หญิง · สดใส กระฉับกระเฉง</option>
            </select>
          </label>
          <div className="switch-row">
            <span>คุยกับลูกค้าที่พูดภาษาอังกฤษได้</span>
            <label className="switch"><input type="checkbox" checked={form.englishCallers} onChange={set('englishCallers')} aria-label="คุยภาษาอังกฤษได้" /><span /></label>
          </div>
        </section>

        {/* Stones */}
        <section className="card settings-card" aria-labelledby="stone-title">
          <div className="settings-head">
            <span className="settings-icon"><GemIcon width={22} height={22} /></span>
            <div>
              <h2 id="stone-title">รายชื่อหิน</h2>
              <p>ช่วยให้น้องหินอ่อนฟังและสะกดชื่อหินได้แม่นขึ้น</p>
            </div>
          </div>
          <label className="input-group">
            ชนิดหินที่ขาย (บรรทัดละ 1 ชนิด)
            <textarea rows={6} value={form.stones} onChange={set('stones')} />
          </label>
          <span className="hint">น้องหินอ่อนจะไม่บอกราคาในสาย และจะแจ้งลูกค้าว่าฝ่ายขายจะติดต่อกลับพร้อมใบเสนอราคา</span>
        </section>
      </div>

      {dirty && (
        <div className="save-bar" role="region" aria-label="บันทึกการตั้งค่า">
          <span>มีการเปลี่ยนแปลงที่ยังไม่ได้บันทึก</span>
          <div className="actions">
            <button type="button" className="btn btn-ghost-light" onClick={() => { setForm(saved); setSecret(''); setToken(''); }}>ยกเลิก</button>
            <button type="button" className="btn btn-gold" onClick={save}>บันทึก</button>
          </div>
        </div>
      )}
    </main>
  );
}
