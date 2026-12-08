'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useData } from '@/lib/store.jsx';
import { displayName, useAuth } from '@/lib/auth.jsx';
import { CustomerTag, StageBadge, StageTracker, StatCard, UsageRing } from '@/components/ui.jsx';
import { BrandMark, Veins } from '@/components/Brand.jsx';
import { AlertIcon, ClockIcon, KanbanIcon, PhoneIcon, RefreshIcon, UserCheckIcon, UserPlusIcon } from '@/components/Icons.jsx';
import { formatPhone } from '@/lib/phone.js';
import {
  LINE_TEXT_LIMIT, MONTHLY_MINUTES, callerCompany, callerName, durationSec, formatDuration,
  formatLongToday, formatTime, greeting, initialOf, isToday, needsFollowUp,
} from '@/lib/format.js';

const FILTERS = [
  ['all', 'ทั้งหมด'],
  ['new', 'ลูกค้าใหม่'],
  ['existing', 'ลูกค้าเก่า'],
  ['failed', 'ส่ง LINE ไม่สำเร็จ'],
];

export default function Dashboard() {
  const { calls, customers, loading, error, retryPush } = useData();
  const { user } = useAuth();
  const [selectedId, setSelectedId] = useState(null);
  const [range, setRange] = useState('today');
  const [filter, setFilter] = useState('all');

  const customerById = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const todayCalls = useMemo(() => calls.filter((c) => isToday(c.started_at)), [calls]);
  const base = range === 'today' ? todayCalls : calls;

  const counts = useMemo(() => ({
    all: base.length,
    new: base.filter((c) => c.customer_type === 'new').length,
    existing: base.filter((c) => c.customer_type === 'existing').length,
    failed: base.filter(needsFollowUp).length,
  }), [base]);

  const list = useMemo(() => base.filter((c) => {
    if (filter === 'failed') return needsFollowUp(c);
    if (filter === 'all') return true;
    return c.customer_type === filter;
  }), [base, filter]);

  const stats = useMemo(() => {
    const totalSec = todayCalls.reduce((s, c) => s + durationSec(c), 0);
    const monthMin = Math.round(calls.reduce((s, c) => s + durationSec(c), 0) / 60);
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

  const selected = list.find((c) => c.id === selectedId) || list[0];

  return (
    <main className="main">
      <header className="page-header">
        <div className="page-title">
          <span className="eyebrow">{formatLongToday()}</span>
          <h1>{greeting()} คุณ{displayName(user)}</h1>
        </div>
        <div className="actions">
          <Link href="/pipeline" className="btn btn-outline"><KanbanIcon />ดูสถานะงาน</Link>
        </div>
      </header>

      {error && <div className="alert">โหลดข้อมูลไม่สำเร็จ: {error}</div>}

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

      <div className="split">
        <section className="card call-list" aria-label="รายการสาย">
          <div className="card-head">
            <h2>รายการสาย</h2>
            <div className="pills" role="group" aria-label="ช่วงเวลา">
              <button type="button" className={'pill' + (range === 'today' ? ' active' : '')} aria-pressed={range === 'today'} onClick={() => setRange('today')}>วันนี้</button>
              <button type="button" className={'pill' + (range === 'month' ? ' active' : '')} aria-pressed={range === 'month'} onClick={() => setRange('month')}>เดือนนี้</button>
            </div>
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
            <p className="empty">ไม่มีสายในหมวดนี้</p>
          ) : (
            <ul className="rows">
              {list.map((c) => {
                const cust = customerById.get(c.customer_id);
                const name = callerName(c, cust);
                const active = selected?.id === c.id;
                return (
                  <li key={c.id}>
                    <button type="button" className={'call-row' + (active ? ' active' : '')} aria-pressed={active} onClick={() => setSelectedId(c.id)}>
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
                        <span className="call-time">{formatTime(c.started_at)} น.</span>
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
            call={selected}
            customer={customerById.get(selected.customer_id)}
            onRetry={() => retryPush(selected.id)}
          />
        )}
      </div>
    </main>
  );
}

function CallDetail({ call, customer, onRetry }) {
  const summaryLen = call.summary?.length || 0;
  return (
    <aside className="card detail" aria-label="รายละเอียดสาย">
      <div className="detail-hero">
        <Veins color="#9C9384" opacity={0.35} />
        <div className="detail-title">
          <span className="eyebrow">รายละเอียดสาย</span>
          <h2>{callerName(call, customer)}</h2>
          <div className="detail-meta">
            {callerCompany(call, customer) && <span>{callerCompany(call, customer)}</span>}
            <span><PhoneIcon width={14} height={14} />{formatPhone(call.caller_phone)}</span>
            <span><ClockIcon width={14} height={14} />{formatTime(call.started_at)} น. · {formatDuration(durationSec(call))}</span>
          </div>
        </div>
        <CustomerTag type={call.customer_type} />
      </div>

      <div className="detail-body">
        <StageTracker stage={call.stage} />

        {call.stage === 'failed' && (
          <div className="fail-box" role="status">
            <AlertIcon />
            <div>
              <strong>ส่งสรุปเข้า LINE ไม่สำเร็จ</strong>
              <p>{call.line_error}</p>
              <p className="muted small">น้องหินอ่อนรับสาย ถอดความ และสรุปเรียบร้อยแล้ว ปัญหาอยู่ที่บัญชี LINE ของลูกค้า</p>
            </div>
            <button type="button" className="btn btn-outline" onClick={onRetry}><RefreshIcon />ส่งใหม่</button>
          </div>
        )}

        <div className="block">
          <div className="block-head">
            <span className="section-label">สรุปจากน้องหินอ่อน</span>
            {call.topic && <span className="chip">{call.topic}</span>}
          </div>
          {call.summary ? (
            <>
              <p className="summary">{call.summary}</p>
              <span className="hint">{summaryLen.toLocaleString()} / {LINE_TEXT_LIMIT.toLocaleString()} ตัวอักษร (ข้อความ LINE ส่งได้สูงสุด 5,000 ตัวอักษร)</span>
            </>
          ) : (
            <p className="summary pending">กำลังสรุปบทสนทนา…</p>
          )}
        </div>

        {call.transcript?.length > 0 && (
          <div className="block">
            <span className="section-label">บทสนทนา</span>
            <div className="transcript">
              {call.transcript.map((t, i) => (
                <div key={i} className={'bubble-wrap ' + (t.role === 'bot' ? 'bot' : 'customer')}>
                  <span className="bubble-who">{t.role === 'bot' ? 'น้องหินอ่อน' : 'ลูกค้า'}</span>
                  <span className="bubble">{t.text}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="detail-foot">
        <StageBadge stage={call.stage} />
        <a className="btn btn-dark" href={`tel:${call.caller_phone}`}><PhoneIcon />โทรกลับลูกค้า</a>
      </div>
    </aside>
  );
}
