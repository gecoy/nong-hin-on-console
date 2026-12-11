'use client';

import { useEffect, useState } from 'react';
import { isDemoMode } from '@/lib/supabase.js';
import { readDemoValue, staffRequest } from '@/lib/staff.js';
import { BrandMark } from '@/components/Brand.jsx';
import { CheckIcon } from '@/components/Icons.jsx';

const DEMO_KEY = 'nong-hinon-demo-agent-profile';
const EMPTY_PROFILE = { greeting: '', persona: '', instructions: '' };
const DEFAULT_GREETING = 'สวัสดีค่ะ Heritage Overseas ค่ะ น้องหินอ่อนรับสายแทนฝ่ายขาย สนใจหินแบบไหนคะ';

const TONES = [
  { id: 'formal', name: 'สุภาพ เป็นทางการ', example: 'เรียกลูกค้าว่า “คุณลูกค้า” ใช้คำลงท้าย “ค่ะ”', text: 'พูดสุภาพแบบพนักงานต้อนรับของบริษัท ใช้คำลงท้าย "ค่ะ" เรียกลูกค้าว่า "คุณลูกค้า" หรือตามชื่อที่ลูกค้าบอก ไม่ใช้ภาษาพูดเล่น' },
  { id: 'warm', name: 'เป็นกันเอง อบอุ่น', example: 'ชวนคุยสบาย ๆ แต่ยังสุภาพ', text: 'พูดเป็นกันเองและอบอุ่นเหมือนพนักงานขายที่รู้จักลูกค้า ยังสุภาพและใช้คำลงท้าย "ค่ะ" ชมหรือขอบคุณลูกค้าได้ตามจังหวะ' },
  { id: 'brief', name: 'สั้น กระชับ', example: 'ถามทีละเรื่อง ไม่พูดยาว', text: 'พูดสั้นและตรงประเด็น ถามทีละคำถาม ไม่อธิบายยาว เหมาะกับลูกค้าหน้างานหรือผู้รับเหมาที่รีบ' },
];

const QUICK_LINES = [
  { label: 'เวลาเปิดร้าน', text: 'ถ้าลูกค้าถามเวลาเปิดร้าน: ร้านเปิด [วัน] เวลา [เวลา]' },
  { label: 'การจัดส่ง', text: 'ถ้าลูกค้าถามเรื่องจัดส่ง: ส่งได้ใน [พื้นที่] ฝ่ายขายจะแจ้งค่าส่งพร้อมใบเสนอราคา' },
  { label: 'ขอคุยกับพนักงาน', text: 'ถ้าลูกค้าขอคุยกับพนักงาน: รับชื่อและเบอร์ไว้ แล้วแจ้งว่าฝ่ายขายจะโทรกลับภายใน [เวลา]' },
  { label: 'หน้าร้าน / โชว์รูม', text: 'ถ้าลูกค้าอยากดูของจริง: เชิญมาที่ [ที่อยู่หน้าร้าน] และแนะนำให้นัดล่วงหน้า' },
];

const ALWAYS = [
  'ไม่บอกราคาในสาย ส่งต่อให้ฝ่ายขายทำใบเสนอราคา',
  'ถามชื่อ บริษัท ชนิดหิน ขนาด จำนวน และที่ส่ง ให้ครบ',
  'ส่งสรุปสายเข้ากลุ่ม LINE ฝ่ายขายทันทีหลังวางสาย',
];

export default function AgentPage() {
  const [form, setForm] = useState(null);
  const [savedForm, setSavedForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [editTone, setEditTone] = useState(false);

  useEffect(() => {
    const ready = (profile) => { setForm(profile); setSavedForm(profile); };
    if (isDemoMode) {
      ready(readDemoValue(DEMO_KEY, EMPTY_PROFILE));
      return;
    }
    const controller = new AbortController();
    staffRequest('/api/agent-profile', { signal: controller.signal })
      .then(ready)
      .catch((err) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, []);

  const set = (key, value) => { setSaved(false); setForm((current) => ({ ...current, [key]: value })); };
  const dirty = form && savedForm && ['greeting', 'persona', 'instructions'].some((key) => form[key] !== savedForm[key]);
  const activeTone = form && TONES.find((tone) => tone.text === form.persona.trim());
  const customTone = form && form.persona.trim() && !activeTone;

  function addLine(text) {
    const current = form.instructions.trim();
    if (current.includes(text)) return;
    set('instructions', current ? `${current}\n${text}` : text);
  }

  async function save(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setSaved(false);
    setError('');
    try {
      let next = form;
      if (isDemoMode) localStorage.setItem(DEMO_KEY, JSON.stringify(form));
      else next = await staffRequest('/api/agent-profile', { method: 'PUT', body: form });
      setForm(next);
      setSavedForm(next);
      setSaved(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="main">
      <header className="page-header">
        <div className="page-title">
          <h1>AI Agent</h1>
          <p className="muted">กำหนดว่าน้องหินอ่อนทักลูกค้าอย่างไร พูดแบบไหน และต้องรู้อะไรเพิ่ม</p>
        </div>
      </header>
      {error && <p className="form-error" role="alert">{error}</p>}

      {form ? (
        <form className="agent-layout" onSubmit={save}>
          <div className="agent-form">
            <section className="card agent-section" aria-labelledby="greeting-title">
              <div className="agent-section-head">
                <h2 id="greeting-title">ประโยคแรกเมื่อรับสาย</h2>
                <p>สิ่งที่ลูกค้าได้ยินทันทีที่น้องหินอ่อนรับสาย</p>
              </div>
              <textarea rows={2} maxLength={300} value={form.greeting} placeholder={DEFAULT_GREETING}
                aria-label="ประโยคแรกเมื่อรับสาย" onChange={(e) => set('greeting', e.target.value)} />
              <div className="agent-row">
                {!form.greeting && <button type="button" className="link-btn" onClick={() => set('greeting', DEFAULT_GREETING)}>ใช้ประโยคตัวอย่าง</button>}
                <span className="hint agent-count">{form.greeting.length}/300</span>
              </div>
            </section>

            <section className="card agent-section" aria-labelledby="tone-title">
              <div className="agent-section-head">
                <h2 id="tone-title">น้ำเสียงและบุคลิก</h2>
                <p>เลือกแบบที่ใกล้กับร้านที่สุด</p>
              </div>
              <div className="tone-options" role="radiogroup" aria-labelledby="tone-title">
                {TONES.map((tone) => {
                  const active = activeTone?.id === tone.id;
                  return (
                    <button key={tone.id} type="button" role="radio" aria-checked={active} className={'tone-option' + (active ? ' active' : '')}
                      onClick={() => { set('persona', tone.text); setEditTone(false); }}>
                      <span className="tone-check" aria-hidden="true">{active && <CheckIcon width={14} height={14} />}</span>
                      <strong>{tone.name}</strong>
                      <span>{tone.example}</span>
                    </button>
                  );
                })}
              </div>
              {editTone || customTone ? (
                <label className="input-group">
                  เขียนบุคลิกเอง
                  <textarea rows={3} maxLength={1200} value={form.persona} onChange={(e) => set('persona', e.target.value)}
                    placeholder="เช่น พูดเหมือนพนักงานขายที่รู้เรื่องหินดี ใจเย็น อธิบายง่าย" />
                </label>
              ) : (
                <button type="button" className="link-btn agent-inline-link" onClick={() => setEditTone(true)}>
                  {form.persona ? 'ปรับข้อความเอง' : 'หรือเขียนบุคลิกเอง'}
                </button>
              )}
            </section>

            <section className="card agent-section" aria-labelledby="notes-title">
              <div className="agent-section-head">
                <h2 id="notes-title">เรื่องที่น้องหินอ่อนควรรู้</h2>
                <p>เขียนเป็นข้อ ๆ เหมือนบอกพนักงานใหม่ แตะหัวข้อด้านล่างเพื่อเพิ่มตัวอย่าง แล้วแก้ข้อความใน [ ] ให้ตรงกับร้าน</p>
              </div>
              <div className="quick-lines" role="group" aria-label="เพิ่มตัวอย่าง">
                {QUICK_LINES.map((line) => {
                  const added = form.instructions.includes(line.text);
                  return (
                    <button key={line.label} type="button" className={'pill' + (added ? ' active' : '')} disabled={added} onClick={() => addLine(line.text)}>
                      {added ? <CheckIcon width={14} height={14} /> : '+'} {line.label}
                    </button>
                  );
                })}
              </div>
              <textarea rows={7} maxLength={8000} value={form.instructions} aria-label="เรื่องที่น้องหินอ่อนควรรู้"
                placeholder={'เช่น\nถ้าลูกค้าถามเวลาเปิดร้าน: ร้านเปิด จันทร์–เสาร์ 08:00–17:00\nถ้าลูกค้าเป็นผู้รับเหมา: ถามชื่อโครงการด้วย'}
                onChange={(e) => set('instructions', e.target.value)} />
              {form.instructions.includes('[') && <p className="hint agent-warn">ยังมีข้อความใน [ ] ที่ต้องแก้ให้เป็นข้อมูลจริงของร้าน</p>}
            </section>
          </div>

          <aside className="agent-side" aria-label="ตัวอย่างตอนรับสาย">
            <div className="card agent-preview">
              <span className="section-label">ลูกค้าจะได้ยินแบบนี้</span>
              <div className="agent-call">
                <span className="agent-avatar"><BrandMark size={34} /></span>
                <p className="agent-bubble">{form.greeting.trim() || DEFAULT_GREETING}</p>
              </div>
              <p className="hint">น้ำเสียง: {activeTone ? activeTone.name : form.persona.trim() ? 'ตามที่เขียนเอง' : 'ค่าตั้งต้นของน้องหินอ่อน'}</p>
            </div>
            <div className="card agent-always">
              <h2>น้องหินอ่อนทำเสมอ</h2>
              <ul>{ALWAYS.map((item) => <li key={item}><CheckIcon width={16} height={16} />{item}</li>)}</ul>
              <p className="hint">ข้อเหล่านี้ล็อกไว้ ข้อความในหน้านี้เปลี่ยนไม่ได้</p>
            </div>
          </aside>

          <div className="agent-savebar">
            <span className="hint" role="status">
              {saved ? 'บันทึกแล้ว' : dirty ? 'มีการแก้ไขที่ยังไม่บันทึก' : 'ช่องที่เว้นว่าง น้องหินอ่อนใช้ค่าตั้งต้น'}
            </span>
            <button type="submit" className="btn btn-dark" disabled={saving || !dirty}>{saving ? 'กำลังบันทึก…' : 'บันทึก'}</button>
          </div>
        </form>
      ) : !error && <p className="muted" role="status">กำลังโหลดการตั้งค่า…</p>}
    </main>
  );
}
