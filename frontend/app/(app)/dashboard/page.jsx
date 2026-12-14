'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useData } from '@/lib/store.jsx';
import { displayName, useAuth } from '@/lib/auth.jsx';
import { CustomerTag, StageBadge, StageTracker, StatCard, UsageRing } from '@/components/ui.jsx';
import { BrandMark, Veins } from '@/components/Brand.jsx';
import {
  AlertIcon, CheckIcon, ClockIcon, CopyIcon, DownloadIcon, KanbanIcon, PhoneIcon,
  RefreshIcon, SearchIcon, UserCheckIcon, UserPlusIcon, XIcon,
} from '@/components/Icons.jsx';
import { formatPhone } from '@/lib/phone.js';
import {
  DAY_KEYS, DEFAULT_SCHEDULE, ENQUIRY_FIELDS, LINE_TEXT_LIMIT, MONTHLY_MINUTES, monthMinutesUsed, callerCompany, callerName, durationSec, formatDate,
  formatDuration, formatLongToday, formatTime, greeting, initialOf, isToday, needsFollowUp,
  bangkokDay,
} from '@/lib/format.js';
import { useWorkspacePrefs } from '@/lib/workspace.js';

const FILTERS = [
  ['all', 'ทั้งหมด'],
  ['new', 'ลูกค้าใหม่'],
  ['existing', 'ลูกค้าเก่า'],
  ['failed', 'ส่ง LINE ไม่สำเร็จ'],
];

const STAGE_TEXT = {
  received: 'กำลังถอดความ', transcribed: 'กำลังสรุป', summarized: 'รอส่ง LINE', sent: 'ส่ง LINE แล้ว', failed: 'ส่ง LINE ไม่สำเร็จ',
};

// ---------- เวลาทำการ (อ่านจากหน้าตั้งค่า ถ้ายังไม่เคยตั้ง ใช้ จ.–ศ. 9:00–17:00) ----------
const toMin = (hhmm) => { const [h, m] = String(hhmm || '0:0').split(':').map(Number); return h * 60 + (m || 0); };

const BUCKETS = [
  { key: 'office', label: 'ในเวลาทำการ', color: '#CFC8BC' },
  { key: 'lunch', label: 'พักเที่ยง (12:00–13:00)', color: '#DDBB6E' },
  { key: 'after', label: 'ก่อนเปิด / หลังเลิกงาน', color: '#B8913F' },
  { key: 'holiday', label: 'วันหยุด', color: '#7E5B18' },
];

function bucketOf(iso, schedule) {
  const d = new Date(iso);
  const day = schedule[DAY_KEYS[d.getDay()]];
  if (!day?.on) return 'holiday';
  const m = d.getHours() * 60 + d.getMinutes();
  if (m < toMin(day.open) || m >= toMin(day.close)) return 'after';
  if (m >= 12 * 60 && m < 13 * 60) return 'lunch';
  return 'office';
}

// ---------- ข้อความสรุปที่จะเด้งเข้ากลุ่ม LINE (รูปแบบเดียวกับ backend/src/lib/message.js) ----------
function lineHeader(call, lang) {
  const time = formatTime(call.started_at);
  const phone = formatPhone(call.caller_phone);
  if (lang === 'en') return `Call ${time} · ${call.customer_type === 'new' ? 'New customer' : 'Existing customer'} · ${phone}`;
  return `สายเข้า ${time} · ${call.customer_type === 'new' ? 'ลูกค้าใหม่' : 'ลูกค้าเก่า'} · ${phone}`;
}

function summaryParts(call, view) {
  const parts = [];
  if ((view === 'both' || view === 'th') && call.summary) parts.push({ lang: 'th', text: call.summary });
  if ((view === 'both' || view === 'en') && call.summary_en) parts.push({ lang: 'en', text: call.summary_en });
  return parts;
}

// ---------- กฎห้ามแจ้งราคาในสาย: หาจังหวะที่ลูกค้าถามราคาแล้วบอทส่งต่อให้ฝ่ายขาย ----------
const PRICE_ASK = /ราคา|เท่าไหร่|เท่าไร|ตารางเมตรละ|price|how much/i;
const PRICE_DEFLECT = /ใบเสนอราคา|แจ้งราคา|ฝ่ายขาย|เซลส์|quotation/i;

function priceGuardIndexes(transcript = []) {
  const marked = new Set();
  transcript.forEach((t, i) => {
    if (t.role !== 'customer' || !PRICE_ASK.test(t.text)) return;
    const reply = transcript.findIndex((r, j) => j > i && r.role === 'bot');
    if (reply > -1 && PRICE_DEFLECT.test(transcript[reply].text)) marked.add(reply);
  });
  return marked;
}

// ---------- CSV ----------
const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

function downloadCsv(filename, rows) {
  const csv = '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

// ชื่อทีม/ฝ่าย ไม่ต้องมีคำว่า "คุณ" นำหน้า
function greetingLine(name) {
  return /^(ฝ่ายขาย|ทีม)/.test(name) ? `${greeting()} · ${name}` : `${greeting()} คุณ${name}`;
}

export default function Dashboard() {
  const { calls, customers, loading, error, retryPush } = useData();
  const { user } = useAuth();
  const [selectedId, setSelectedId] = useState(null);
  const [range, setRange] = useState('today');
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const prefs = useWorkspacePrefs();
  const schedule = prefs?.schedule ?? DEFAULT_SCHEDULE;
  const lowMinutes = prefs?.lowMinutes ?? null;

  const customerById = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const todayCalls = useMemo(() => calls.filter((c) => isToday(c.started_at)), [calls]);
  const base = range === 'today' ? todayCalls : calls;

  // ค้นหาจาก ชื่อ บริษัท เบอร์ หัวข้อ และคำในบทสรุป (ไทย/อังกฤษ)
  const searched = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return base;
    const qDigits = q.replace(/\D/g, '');
    return base.filter((c) => {
      const cust = customerById.get(c.customer_id);
      const text = [callerName(c, cust), callerCompany(c, cust), c.topic, c.summary, c.summary_en].join(' ').toLowerCase();
      const phoneDigits = formatPhone(c.caller_phone).replace(/\D/g, '');
      return text.includes(q) || (qDigits.length >= 3 && phoneDigits.includes(qDigits));
    });
  }, [base, query, customerById]);

  const counts = useMemo(() => ({
    all: searched.length,
    new: searched.filter((c) => c.customer_type === 'new').length,
    existing: searched.filter((c) => c.customer_type === 'existing').length,
    failed: searched.filter(needsFollowUp).length,
  }), [searched]);

  const list = useMemo(() => searched.filter((c) => {
    if (filter === 'failed') return needsFollowUp(c);
    if (filter === 'all') return true;
    return c.customer_type === filter;
  }), [searched, filter]);

  const stats = useMemo(() => {
    const totalSec = todayCalls.reduce((s, c) => s + durationSec(c), 0);
    const monthMin = monthMinutesUsed(calls);
    return {
      total: todayCalls.length,
      avg: todayCalls.length ? (totalSec / todayCalls.length / 60).toFixed(1) : '0',
      newCount: todayCalls.filter((c) => c.customer_type === 'new').length,
      oldCount: todayCalls.filter((c) => c.customer_type === 'existing').length,
      failed: todayCalls.filter(needsFollowUp).length,
      sent: todayCalls.filter((c) => c.stage === 'sent').length,
      working: todayCalls.filter((c) => ['received', 'transcribed', 'summarized'].includes(c.stage)).length,
      monthMin,
      left: Math.max(0, MONTHLY_MINUTES - monthMin),
    };
  }, [todayCalls, calls]);

  const hours = useMemo(() => {
    const count = Object.fromEntries(BUCKETS.map((b) => [b.key, 0]));
    for (const c of calls) count[bucketOf(c.started_at, schedule)] += 1;
    const total = calls.length;
    const outside = total - count.office;
    return { count, total, outside, max: Math.max(1, ...Object.values(count)) };
  }, [calls, schedule]);

  function exportCsv() {
    const header = ['วันที่', 'เวลา', 'ชื่อ', 'บริษัท', 'เบอร์โทร', 'ประเภทลูกค้า', 'หัวข้อ', 'สถานะ', 'ระยะเวลา', 'สรุป (ไทย)', 'Summary (English)', 'สาเหตุส่ง LINE ไม่สำเร็จ'];
    const rows = list.map((c) => {
      const cust = customerById.get(c.customer_id);
      return [
        formatDate(c.started_at), formatTime(c.started_at), callerName(c, cust), callerCompany(c, cust),
        formatPhone(c.caller_phone), c.customer_type === 'new' ? 'ลูกค้าใหม่' : 'ลูกค้าเก่า', c.topic || '',
        STAGE_TEXT[c.stage] || c.stage, formatDuration(durationSec(c)), c.summary || '', c.summary_en || '', c.line_error || '',
      ];
    });
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsv(`call-history-${stamp}.csv`, [header, ...rows]);
  }

  const selected = calls.find((c) => c.id === selectedId) || null;

  return (
    <main className="main">
      <header className="page-header">
        <div className="page-title">
          <span className="eyebrow">{formatLongToday()}</span>
          <h1>{greetingLine(displayName(user))}</h1>
        </div>
        <div className="actions">
          <Link href="/pipeline" className="btn btn-outline"><KanbanIcon />ดูสถานะงาน</Link>
        </div>
      </header>

      {error && <div className="alert">โหลดข้อมูลไม่สำเร็จ: {error}</div>}
      {lowMinutes !== null && lowMinutes > 0 && !loading && stats.left <= lowMinutes && (
        <div className="alert" role="alert">
          {stats.left === 0
            ? `นาทีของเดือนนี้หมดแล้ว (${MONTHLY_MINUTES} นาที) บอทจะรับสายไม่ได้จนกว่าจะเติมนาที`
            : `นาทีใกล้หมด เหลือ ${stats.left} นาที จาก ${MONTHLY_MINUTES} นาที (แจ้งเตือนเมื่อเหลือไม่เกิน ${lowMinutes} นาที)`}
        </div>
      )}

      <section className="hero-banner" aria-label="สถานะน้องหินอ่อน">
        <Veins opacity={0.09} />
        <div className="hero-left">
          <span className="hero-bot"><BrandMark size={56} /></span>
          <div className="hero-copy">
            <span className="live">น้องหินอ่อนพร้อมรับสาย</span>
            <h2>วันนี้รับสายไปแล้ว {stats.total} สาย</h2>
            <p>
              ส่งสรุปเข้า LINE แล้ว <strong>{stats.sent} สาย</strong>
              {stats.working > 0 && <> · กำลังประมวลผล <strong>{stats.working} สาย</strong></>}
              {stats.failed > 0 && <> · ส่งไม่สำเร็จ <strong className="text-fail">{stats.failed} สาย</strong></>}
            </p>
          </div>
        </div>
        <div className="usage">
          <UsageRing used={stats.monthMin} total={MONTHLY_MINUTES} />
          <div className="usage-text">
            <span className="label">นาทีคงเหลือเดือนนี้</span>
            <span className="value">{stats.left} <small>นาที</small></span>
            <span className="label">ใช้ไป {stats.monthMin} จาก {MONTHLY_MINUTES} นาที</span>
          </div>
        </div>
      </section>

      <section className="stat-grid" aria-label="สรุปตัวเลขวันนี้">
        <StatCard label="สายทั้งหมดวันนี้" value={stats.total} sub={`เฉลี่ย ${stats.avg} นาทีต่อสาย`} icon={<PhoneIcon />} />
        <StatCard label="ลูกค้าใหม่" value={stats.newCount} tone="new" sub="เบอร์ที่ไม่อยู่ในรายชื่อ" icon={<UserPlusIcon />} />
        <StatCard label="ลูกค้าเก่า" value={stats.oldCount} tone="old" sub="จำได้จากเบอร์โทร" icon={<UserCheckIcon />} />
        <StatCard label="ส่ง LINE ไม่สำเร็จ" value={stats.failed} tone="fail" sub="ดูสาเหตุได้ที่สถานะงาน" icon={<AlertIcon />} />
      </section>

      <HoursCard hours={hours} />

      {!loading && <Insights calls={calls} />}

      <div>
        <section className="card call-list" aria-label="รายการสาย">
          <div className="card-head">
            <h2>รายการสาย</h2>
            <div className="pills" role="group" aria-label="ช่วงเวลา">
              <button type="button" className={'pill' + (range === 'today' ? ' active' : '')} aria-pressed={range === 'today'} onClick={() => setRange('today')}>วันนี้</button>
              <button type="button" className={'pill' + (range === 'month' ? ' active' : '')} aria-pressed={range === 'month'} onClick={() => setRange('month')}>ทั้งหมด</button>
            </div>
          </div>
          <div className="toolbar">
            <label className="search" style={{ maxWidth: 'none' }}>
              <SearchIcon />
              <span className="sr-only">ค้นหาสาย</span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ค้นหาชื่อ บริษัท เบอร์ หัวข้อ หรือคำในสรุป"
              />
            </label>
            <button type="button" className="btn btn-outline" onClick={exportCsv} disabled={list.length === 0}>
              <DownloadIcon />ดาวน์โหลดประวัติสาย (CSV)
            </button>
          </div>
          <div className="toolbar">
            <div className="pills" role="group" aria-label="ตัวกรอง">
              {FILTERS.map(([key, label]) => (
                <button key={key} type="button" className={'pill' + (filter === key ? ' active' : '')} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                  {label}<span className="count">{counts[key]}</span>
                </button>
              ))}
            </div>
          </div>
          {loading ? (
            <p className="empty">กำลังโหลด…</p>
          ) : list.length === 0 ? (
            <p className="empty">{query ? `ไม่พบสายที่ตรงกับ "${query}"` : 'ไม่มีสายในหมวดนี้'}</p>
          ) : (
            <ul className="rows">
              {list.map((c) => {
                const cust = customerById.get(c.customer_id);
                const name = callerName(c, cust);
                return (
                  <li key={c.id}>
                    <button type="button" className="call-row" aria-haspopup="dialog" onClick={() => setSelectedId(c.id)}>
                      <span className={'avatar ' + (c.customer_type === 'new' ? 'avatar-new' : 'avatar-old')} aria-hidden="true">{initialOf(name)}</span>
                      <span className="call-main">
                        <span className="call-line1">
                          <span className="call-name">{name}</span>
                          <span className="call-company">{callerCompany(c, cust)}</span>
                        </span>
                        <span className="call-line2">
                          <CustomerTag type={c.customer_type} />
                          {c.topic && <span className="chip">{c.topic}</span>}
                        </span>
                      </span>
                      <span className="call-side">
                        <span className="call-time">{isToday(c.started_at) ? '' : `${formatDate(c.started_at)} · `}{formatTime(c.started_at)} น.</span>
                        <StageBadge stage={c.stage} />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {selected && (
          <CallDetail
            key={selected.id}
            call={selected}
            customer={customerById.get(selected.customer_id)}
            onRetry={() => retryPush(selected.id)}
            onClose={() => setSelectedId(null)}
          />
        )}
      </div>
    </main>
  );
}

// กราฟแท่ง: สายที่เข้ามาในเวลาทำการ เทียบกับนอกเวลา (พนักงานไม่ได้เฝ้าโทรศัพท์ตลอดเวลา)
// ภาพรวมเดือนนี้: หินที่ถามบ่อย, สาย 7 วันล่าสุด, เรื่องที่โทรมา
const TH_DAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const tally = (items) => [...items.reduce((map, key) => map.set(key, (map.get(key) || 0) + 1), new Map())]
  .sort((a, b) => b[1] - a[1]);

function BarList({ rows, empty, unit = 'สาย' }) {
  if (!rows.length) return <p className="hint insight-empty">{empty}</p>;
  const max = rows[0][1];
  return (
    <ol className="bar-list">
      {rows.map(([label, count]) => (
        <li key={label}>
          <span className="bar-label">{label}</span>
          <span className="bar-track" aria-hidden="true"><span style={{ width: `${(count / max) * 100}%` }} /></span>
          <span className="bar-value">{count} {unit}</span>
        </li>
      ))}
    </ol>
  );
}

function Insights({ calls }) {
  const month = bangkokDay().slice(0, 7);
  const monthCalls = calls.filter((call) => call.started_at && bangkokDay(Date.parse(call.started_at)).startsWith(month));
  const stones = tally(monthCalls.map((call) => call.enquiry?.stone_type?.trim()).filter(Boolean)).slice(0, 5);
  const topics = tally(monthCalls.map((call) => call.topic?.trim()).filter(Boolean)).slice(0, 5);
  const days = Array.from({ length: 7 }, (_, i) => {
    const time = Date.now() - (6 - i) * 86400000;
    const key = bangkokDay(time);
    const date = new Date(time + 7 * 3600000);
    return { key, label: i === 6 ? 'วันนี้' : TH_DAYS[date.getUTCDay()], count: calls.filter((call) => call.started_at && bangkokDay(Date.parse(call.started_at)) === key).length };
  });
  const peak = Math.max(1, ...days.map((day) => day.count));
  const week = days.reduce((sum, day) => sum + day.count, 0);
  const newCustomers = monthCalls.filter((call) => call.customer_type === 'new').length;

  return (
    <section className="insights" aria-label="ภาพรวมเดือนนี้">
      <div className="card insight-card">
        <div className="insight-head"><h3>สาย 7 วันล่าสุด</h3><span className="hint">{week} สาย</span></div>
        <div className="week-bars" role="img" aria-label={days.map((day) => `${day.label} ${day.count} สาย`).join(', ')}>
          {days.map((day) => (
            <div key={day.key} className={'week-bar' + (day.label === 'วันนี้' ? ' today' : '')}>
              <span className="week-count">{day.count || ''}</span>
              <span className="week-fill" style={{ height: `${Math.max(4, (day.count / peak) * 100)}%` }} />
              <span className="week-label">{day.label}</span>
            </div>
          ))}
        </div>
        <p className="hint">เดือนนี้ลูกค้าใหม่ {newCustomers} สาย จากทั้งหมด {monthCalls.length} สาย</p>
      </div>
      <div className="card insight-card">
        <div className="insight-head"><h3>หินที่ลูกค้าถามบ่อย</h3><span className="hint">เดือนนี้</span></div>
        <BarList rows={stones} empty="ยังไม่มีสายที่ถามถึงชนิดหินในเดือนนี้" />
        <Link href="/products" className="link-btn insight-link">ดูสินค้าทั้งหมด</Link>
      </div>
      <div className="card insight-card">
        <div className="insight-head"><h3>ลูกค้าโทรมาเรื่องอะไร</h3><span className="hint">เดือนนี้</span></div>
        <BarList rows={topics} empty="ยังไม่มีสายในเดือนนี้" />
        <Link href="/pipeline" className="link-btn insight-link">ดูสถานะงาน</Link>
      </div>
    </section>
  );
}

function HoursCard({ hours }) {
  const pct = hours.total ? Math.round((hours.outside / hours.total) * 100) : 0;
  return (
    <section className="card" aria-labelledby="hours-title" style={{ padding: '20px 22px', display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'center' }}>
      <div style={{ flex: '1 1 260px', display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
        <span className="section-label">ช่วงเวลาที่ลูกค้าโทรเข้า</span>
        <h2 id="hours-title" style={{ fontSize: 18, fontWeight: 600, lineHeight: 1.45 }}>
          {hours.outside} จาก {hours.total} สาย ({pct}%) โทรเข้ามานอกเวลาทำการ
        </h2>
        <p className="hint">ช่วงที่พนักงานอาจไม่ได้อยู่ประจำโทรศัพท์ น้องหินอ่อนรับแทนและสรุปเข้า LINE ให้ทุกสาย · เวลาทำการตามหน้าตั้งค่า</p>
      </div>
      <div role="img" aria-label={BUCKETS.map((b) => `${b.label} ${hours.count[b.key]} สาย`).join(', ')} style={{ flex: '2 1 380px', display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
        {BUCKETS.map((b) => (
          <div key={b.key} style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 170px) minmax(0, 1fr) 48px', alignItems: 'center', gap: 12, fontSize: 13 }}>
            <span style={{ color: 'var(--ink-2)' }}>{b.label}</span>
            <span style={{ height: 14, borderRadius: 999, background: 'var(--surface-2)', overflow: 'hidden', border: '1px solid var(--line-soft)' }}>
              <span style={{ display: 'block', height: '100%', width: `${(hours.count[b.key] / hours.max) * 100}%`, background: b.color, borderRadius: 999 }} />
            </span>
            <span style={{ fontWeight: 600, textAlign: 'right' }}>{hours.count[b.key]} สาย</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function CallDetail({ call, customer, onRetry, onClose }) {
  const [closing, setClosing] = useState(false);
  function close() {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return onClose();
    setClosing(true);
    setTimeout(onClose, 160);
  }
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const hasTh = Boolean(call.summary);
  const hasEn = Boolean(call.summary_en);
  const [view, setView] = useState(hasTh && hasEn ? 'both' : hasEn ? 'en' : 'th');
  const [showLine, setShowLine] = useState(false);
  const [copied, setCopied] = useState('');

  const parts = summaryParts(call, view);
  const summaryText = parts.map((p) => p.text).join('\n\n');
  const lineText = parts.map((p) => `${lineHeader(call, p.lang)}\n${p.text}`).join('\n\n');
  const guarded = useMemo(() => priceGuardIndexes(call.transcript), [call.transcript]);
  const tags = call.enquiry ? ENQUIRY_FIELDS.filter(([k]) => call.enquiry[k]) : [];

  async function copy(text, which) {
    if (await copyText(text)) {
      setCopied(which);
      setTimeout(() => setCopied(''), 1500);
    }
  }

  const stagger = (i) => ({ '--i': i });

  return (
    <div className={'modal-backdrop' + (closing ? ' closing' : '')} onClick={close}>
    <section className="modal card detail detail-modal" role="dialog" aria-modal="true" aria-labelledby="call-detail-title" onClick={(e) => e.stopPropagation()}>
      <header className="detail-hero">
        <Veins color="#9C9384" opacity={0.35} />
        <div className="detail-title">
          <div className="detail-title-row">
            <h2 id="call-detail-title">{callerName(call, customer)}</h2>
            <CustomerTag type={call.customer_type} />
            {call.topic && <span className="chip">{call.topic}</span>}
          </div>
          <div className="detail-meta">
            {callerCompany(call, customer) && <span>{callerCompany(call, customer)}</span>}
            <span><PhoneIcon width={14} height={14} />{formatPhone(call.caller_phone)}</span>
            <span><ClockIcon width={14} height={14} />{isToday(call.started_at) ? '' : `${formatDate(call.started_at)} · `}{formatTime(call.started_at)} น. · {formatDuration(durationSec(call))}</span>
          </div>
        </div>
        <button type="button" className="icon-btn detail-close" aria-label="ปิดรายละเอียดสาย" onClick={close}><XIcon /></button>
      </header>

      <div className="detail-columns">
        <div className="detail-info">
          <div className="detail-block" style={stagger(0)}><StageTracker stage={call.stage} /></div>

          {call.stage === 'failed' && (
            <div className="fail-box detail-block" role="status" style={stagger(1)}>
              <AlertIcon />
              <div>
                <strong>ส่งสรุปเข้า LINE ไม่สำเร็จ</strong>
                <p>{call.line_error}</p>
              </div>
              <button type="button" className="btn btn-outline btn-sm" onClick={onRetry}><RefreshIcon />ส่งใหม่</button>
            </div>
          )}

          {tags.length > 0 && (
            <section className="detail-block" style={stagger(2)} aria-labelledby="enquiry-title">
              <span id="enquiry-title" className="section-label">ข้อมูลที่ลูกค้าให้ไว้</span>
              <dl className="enquiry-grid">
                {tags.map(([k, label]) => (
                  <div key={k}><dt>{label}</dt><dd>{call.enquiry[k]}</dd></div>
                ))}
              </dl>
            </section>
          )}

          <section className="detail-block" style={stagger(3)} aria-labelledby="summary-title">
            <div className="block-head">
              <span id="summary-title" className="section-label">สรุปจากน้องหินอ่อน</span>
              {(hasTh || hasEn) && (
                <div className="segmented segmented-sm" role="group" aria-label="ภาษาของสรุป">
                  <button type="button" aria-pressed={view === 'both'} onClick={() => setView('both')} disabled={!hasTh || !hasEn}>2 ภาษา</button>
                  <button type="button" aria-pressed={view === 'th'} onClick={() => setView('th')} disabled={!hasTh}>TH</button>
                  <button type="button" aria-pressed={view === 'en'} onClick={() => setView('en')} disabled={!hasEn}>EN</button>
                </div>
              )}
            </div>
            {hasTh || hasEn ? (
              <>
                {parts.map((p) => <p key={p.lang} className="summary detail-summary" lang={p.lang}>{p.text}</p>)}
                {view !== 'th' && !hasEn && <p className="hint">สายนี้ยังไม่มีสรุปภาษาอังกฤษ</p>}
                <div className="quick-row">
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => copy(summaryText, 'summary')}>
                    {copied === 'summary' ? <><CheckIcon width={16} height={16} />คัดลอกแล้ว</> : <><CopyIcon width={16} height={16} />คัดลอกสรุป</>}
                  </button>
                  <button type="button" className={'btn btn-sm ' + (showLine ? 'btn-dark' : 'btn-outline')} aria-pressed={showLine} onClick={() => setShowLine((v) => !v)}>
                    ดูข้อความที่ส่งเข้า LINE
                  </button>
                </div>
                {showLine && (
                  <div className="line-preview detail-line" aria-label="ข้อความในกลุ่ม LINE">
                    <div className="line-bubble">{lineText}</div>
                  </div>
                )}
              </>
            ) : <p className="summary pending">กำลังสรุปบทสนทนา…</p>}
          </section>
        </div>

        <section className="detail-transcript detail-block" style={stagger(2)} aria-labelledby="transcript-title">
          <div className="block-head">
            <span id="transcript-title" className="section-label">บทสนทนา</span>
            {call.transcript?.length > 0 && <span className="hint">{call.transcript.length} ประโยค</span>}
          </div>
          {call.transcript?.length > 0 ? (
            <div className="transcript detail-transcript-scroll" tabIndex={0} aria-label="บทสนทนาทั้งหมด เลื่อนดูได้">
              {call.transcript.map((t, i) => (
                <div key={i} className={'bubble-wrap ' + (t.role === 'bot' ? 'bot' : 'customer')}>
                  <span className="bubble-who">{t.role === 'bot' ? 'น้องหินอ่อน' : 'ลูกค้า'}</span>
                  <span className="bubble">{t.text}</span>
                  {guarded.has(i) && <PriceGuardBadge />}
                </div>
              ))}
            </div>
          ) : <p className="hint detail-empty">ยังไม่มีบทสนทนา</p>}
        </section>
      </div>

      <footer className="detail-foot">
        <StageBadge stage={call.stage} />
        <a className="btn btn-dark" href={`tel:${call.caller_phone}`}><PhoneIcon />โทรกลับลูกค้า</a>
      </footer>
    </section>
    </div>
  );
}

// ป้ายสีทอง: บอทไม่แจ้งราคาในสาย ส่งต่อให้ฝ่ายขายทำใบเสนอราคา
function PriceGuardBadge() {
  return (
    <span
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 2, padding: '3px 10px', borderRadius: 999,
        background: 'var(--gold-soft)', color: 'var(--gold-ink)', border: '1px solid #E6D3A6', fontSize: 12, fontWeight: 600,
      }}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
      ปฏิเสธแจ้งราคาในสายตามกติกา
    </span>
  );
}
