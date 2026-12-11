'use client';

import { useEffect, useState } from 'react';
import { BellIcon, ClockIcon } from '@/components/Icons.jsx';
import { DAY_LABELS, DEFAULT_LOW_MINUTES, MONTHLY_MINUTES } from '@/lib/format.js';
import { saveWorkspacePrefs, useWorkspacePrefs } from '@/lib/workspace.js';

const WEEK = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const SHORT = { mon: 'จ.', tue: 'อ.', wed: 'พ.', thu: 'พฤ.', fri: 'ศ.', sat: 'ส.', sun: 'อา.' };
const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
const ALERT_MAX = 400;

const PRESETS = [
  { label: 'จ.–ศ. 09:00–17:00', days: ['mon', 'tue', 'wed', 'thu', 'fri'], open: '09:00', close: '17:00' },
  { label: 'จ.–ส. 08:00–17:00', days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'], open: '08:00', close: '17:00' },
  { label: 'ทุกวัน 08:00–18:00', days: WEEK, open: '08:00', close: '18:00' },
];

function presetSchedule({ days, open, close }) {
  return Object.fromEntries(WEEK.map((day) => [day, { on: days.includes(day), open, close }]));
}

function sameSchedule(a, b) {
  return WEEK.every((day) => a[day].on === b[day].on && (!a[day].on || (a[day].open === b[day].open && a[day].close === b[day].close)));
}

function TimeSelect({ value, onChange, label }) {
  const options = TIMES.includes(value) ? TIMES : [...TIMES, value].sort();
  return (
    <select className="hours-time" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((time) => <option key={time} value={time}>{time}</option>)}
    </select>
  );
}

export default function BusinessHoursCard({ onNotice }) {
  const workspace = useWorkspacePrefs();
  const [schedule, setSchedule] = useState(null);
  const [lowMinutes, setLowMinutes] = useState(DEFAULT_LOW_MINUTES);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!workspace || dirty) return;
    setSchedule(workspace.schedule);
    setLowMinutes(workspace.lowMinutes);
  }, [workspace, dirty]);

  function change(next) {
    setSchedule(next);
    setDirty(true);
  }

  function setDay(day, patch) {
    change({ ...schedule, [day]: { ...schedule[day], ...patch } });
  }

  async function save() {
    const bad = WEEK.find((day) => schedule[day].on && schedule[day].open >= schedule[day].close);
    if (bad) {
      onNotice({ ok: false, text: `วัน${DAY_LABELS[bad]}: เวลาปิดต้องหลังเวลาเปิด` });
      return;
    }
    setSaving(true);
    try {
      await saveWorkspacePrefs({ schedule, lowMinutes });
      setDirty(false);
      onNotice({ ok: true, text: 'บันทึกเวลาทำการและการแจ้งเตือนแล้ว' });
    } catch (error) {
      onNotice({ ok: false, text: error.message || 'บันทึกเวลาทำการไม่สำเร็จ' });
    } finally {
      setSaving(false);
    }
  }

  const openDays = schedule ? WEEK.filter((day) => schedule[day].on) : [];

  return (
    <section className="card hours-card" aria-labelledby="hours-title">
      <div className="hours-main">
        <div className="settings-head">
          <span className="settings-icon"><ClockIcon width={22} height={22} /></span>
          <div>
            <h2 id="hours-title">เวลาทำการ</h2>
            <p>สายที่เข้ามานอกเวลานี้ Dashboard จะนับเป็น “นอกเวลาทำการ”</p>
          </div>
        </div>

        <div className="hours-presets" role="group" aria-label="เลือกเวลาสำเร็จรูป">
          {PRESETS.map((preset) => {
            const active = schedule && sameSchedule(schedule, presetSchedule(preset));
            return (
              <button key={preset.label} type="button" className={'pill' + (active ? ' active' : '')} aria-pressed={Boolean(active)}
                disabled={!schedule} onClick={() => change(presetSchedule(preset))}>
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="hours-week" aria-label="เวลาทำการรายวัน">
          {schedule ? WEEK.map((day) => {
            const value = schedule[day];
            return (
              <div key={day} className={'hours-row' + (value.on ? '' : ' closed')}>
                <label className="hours-day">
                  <span className="switch">
                    <input type="checkbox" checked={value.on} onChange={(e) => setDay(day, { on: e.target.checked })} />
                    <span />
                  </span>
                  <span className="hours-day-name">{DAY_LABELS[day]}</span>
                </label>
                {value.on ? (
                  <span className="hours-range">
                    <TimeSelect label={`เวลาเปิดวัน${DAY_LABELS[day]}`} value={value.open} onChange={(open) => setDay(day, { open })} />
                    <span className="hours-dash" aria-hidden="true">–</span>
                    <TimeSelect label={`เวลาปิดวัน${DAY_LABELS[day]}`} value={value.close} onChange={(close) => setDay(day, { close })} />
                  </span>
                ) : <span className="hours-closed">ปิดทำการ</span>}
              </div>
            );
          }) : WEEK.map((day) => <div key={day} className="hours-row skeleton-row" aria-hidden="true" />)}
        </div>
        <p className="hint">เปิด {openDays.length} วัน{openDays.length ? ` (${openDays.map((day) => SHORT[day]).join(' ')})` : ''}</p>
      </div>

      <div className="hours-alert">
        <div className="settings-head">
          <span className="settings-icon"><BellIcon width={22} height={22} /></span>
          <div>
            <h2>เตือนเมื่อนาทีใกล้หมด</h2>
            <p>ขึ้นแถบเตือนบน Dashboard และเมนูด้านซ้าย</p>
          </div>
        </div>
        <div className="alert-figure">
          <strong>{lowMinutes === 0 ? 'ปิด' : lowMinutes.toLocaleString('th-TH')}</strong>
          <span>{lowMinutes === 0 ? 'ไม่เตือน' : `นาที จากแพ็กเกจ ${MONTHLY_MINUTES.toLocaleString('th-TH')} นาที`}</span>
        </div>
        <input className="alert-range" type="range" min={0} max={ALERT_MAX} step={10} value={Math.min(lowMinutes, ALERT_MAX)}
          aria-label="เตือนเมื่อนาทีเหลือไม่เกิน" aria-valuetext={lowMinutes === 0 ? 'ปิดการเตือน' : `${lowMinutes} นาที`}
          disabled={!schedule} onChange={(e) => { setLowMinutes(Number(e.target.value)); setDirty(true); }} />
        <div className="alert-scale" aria-hidden="true"><span>ปิด</span><span>{ALERT_MAX} นาที</span></div>

        <div className="hours-save">
          <span className="hint" role="status">{dirty ? 'ยังไม่ได้บันทึก' : ''}</span>
          <button type="button" className="btn btn-gold" disabled={!dirty || saving} onClick={save}>
            {saving ? 'กำลังบันทึก…' : 'บันทึกเวลาทำการ'}
          </button>
        </div>
      </div>
    </section>
  );
}
