'use client';

import { useEffect, useMemo, useState } from 'react';
import { useData } from '@/lib/store.jsx';
import { CustomerTag, StageTracker } from '@/components/ui.jsx';
import { AlertIcon, ChatIcon, CopyIcon, PhoneIcon, RefreshIcon, SearchIcon } from '@/components/Icons.jsx';
import { BANGKOK_TIME_ZONE, DEMO_LINE_QUOTA, bangkokDay, bangkokStart, callerName, formatDate, formatTime, initialOf } from '@/lib/format.js';
import { BACKEND_URL, isDemoMode, supabase } from '@/lib/supabase.js';
import { readCallHistory } from '@/lib/call-history.js';

const COLUMNS = [
  { key: 'received', title: 'รับสายแล้ว', sub: 'กำลังถอดความ', tone: 'busy' },
  { key: 'transcribed', title: 'ถอดความแล้ว', sub: 'กำลังสรุป', tone: 'busy' },
  { key: 'summarized', title: 'สรุปแล้ว', sub: 'รอส่งเข้า LINE', tone: 'busy' },
  { key: 'sent', title: 'ส่ง LINE แล้ว', sub: 'เสร็จสมบูรณ์', tone: 'ok' },
  { key: 'failed', title: 'ส่ง LINE ไม่สำเร็จ', sub: 'ต้องตรวจสอบ', tone: 'fail' },
];

const DEMO_NORMAL_QUOTA = {
  ok: true,
  limit: DEMO_LINE_QUOTA.limit,
  used: 120,
  groupMembers: DEMO_LINE_QUOTA.groupMembers,
};

const DAY_MS = 24 * 60 * 60 * 1000;

function mondayOf(day) {
  const utcDay = new Date(day);
  return new Date(utcDay.getTime() - ((utcDay.getUTCDay() + 6) % 7) * DAY_MS).toISOString().slice(0, 10);
}

export default function PipelinePage() {
  const { calls, customers, retryPush } = useData();
  const [range, setRange] = useState('today');
  const [query, setQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [history, setHistory] = useState({ key: '', calls: [], error: '' });
  const [lineStatus, setLineStatus] = useState({ loading: true, data: null, error: '' });
  const [refreshStatus, setRefreshStatus] = useState(0);
  const [simulateQuotaFull, setSimulateQuotaFull] = useState(false);
  const [simulatedCall, setSimulatedCall] = useState(null);
  const [selectedCallId, setSelectedCallId] = useState(null);
  const [notice, setNotice] = useState(null);
  const customerById = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const today = bangkokDay();
  const month = today.slice(0, 7);
  const monthStart = bangkokStart(month + '-01');
  const from = range === 'today' ? today : range === 'week' ? mondayOf(today) : range === 'custom' ? fromDate : '';
  const to = range === 'custom' ? toDate : today;
  const invalidRange = range === 'custom' && fromDate && toDate && fromDate > toDate;
  const needsDate = range === 'custom' && !fromDate && !toDate;
  const needsHistory = !isDemoMode && !invalidRange && (
    (range === 'custom' && (fromDate || toDate) && (!from || bangkokStart(from) < monthStart)) ||
    (range === 'week' && bangkokStart(from) < monthStart)
  );
  const historyFrom = needsHistory && from ? bangkokStart(from) : '';
  const historyUntil = needsHistory && to
    ? new Date(Math.min(Date.parse(monthStart), Date.parse(bangkokStart(to)) + DAY_MS)).toISOString()
    : monthStart;
  const historyKey = needsHistory ? `${historyFrom}/${historyUntil}` : '';

  useEffect(() => {
    if (!historyKey) return;
    const controller = new AbortController();
    async function loadHistory() {
      try {
        const result = await readCallHistory({ from: historyFrom, until: historyUntil, signal: controller.signal });
        if (!controller.signal.aborted) setHistory({ key: historyKey, calls: result, error: '' });
      } catch (err) {
        if (!controller.signal.aborted) setHistory({ key: historyKey, calls: [], error: err.message || 'โหลดประวัติสายไม่สำเร็จ' });
      }
    }
    loadHistory();
    return () => controller.abort();
  }, [historyKey, historyFrom, historyUntil]);

  const list = useMemo(() => {
    if (invalidRange || needsDate) return [];
    const matchesHistory = historyKey && history.key === historyKey;
    const byId = new Map([...(matchesHistory ? history.calls : []), ...calls].map((call) => [call.id, call]));
    if (simulatedCall) byId.set(simulatedCall.id, simulatedCall);
    const search = query.trim().normalize('NFC').toLocaleLowerCase('th');
    return [...byId.values()].filter((call) => {
      const timestamp = Date.parse(call.started_at);
      if (!Number.isFinite(timestamp)) return false;
      const day = bangkokDay(timestamp);
      if (range === 'month' && !day.startsWith(month)) return false;
      if ((from && day < from) || (to && day > to)) return false;
      return !search || callerName(call, customerById.get(call.customer_id)).normalize('NFC').toLocaleLowerCase('th').includes(search);
    }).sort((a, b) => b.started_at.localeCompare(a.started_at));
  }, [calls, customerById, from, history, historyKey, invalidRange, month, needsDate, query, range, simulatedCall, to]);

  useEffect(() => {
    let active = true;
    async function loadLineStatus() {
      setLineStatus({ loading: true, data: null, error: '' });
      if (isDemoMode) {
        setLineStatus({ loading: false, data: { tokenSet: true, groupConnected: true, quota: DEMO_NORMAL_QUOTA }, error: '' });
        return;
      }
      if (!BACKEND_URL) {
        setLineStatus({ loading: false, data: null, error: 'ยังไม่ได้ตั้งค่า NEXT_PUBLIC_BACKEND_URL' });
        return;
      }
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw new Error(error.message);
        const response = await fetch(`${BACKEND_URL}/api/line/status`, {
          headers: { Authorization: `Bearer ${data.session?.access_token || ''}` },
          cache: 'no-store',
        });
        const body = await response.json().catch(() => null);
        if (!response.ok) throw new Error(body?.error || `โหลดสถานะ LINE ไม่สำเร็จ (HTTP ${response.status})`);
        if (active) setLineStatus({ loading: false, data: body, error: '' });
      } catch (error) {
        if (active) setLineStatus({ loading: false, data: null, error: error.message || 'โหลดสถานะ LINE ไม่สำเร็จ' });
      }
    }
    loadLineStatus();
    return () => { active = false; };
  }, [refreshStatus]);

  const isSimulationRunning = simulatedCall && !['sent', 'failed'].includes(simulatedCall.stage);
  useEffect(() => {
    if (!isSimulationRunning) return undefined;
    const timer = setTimeout(() => {
      setSimulatedCall((current) => {
        if (!current || current.id !== simulatedCall.id) return current;
        if (current.stage === 'received') {
          return {
            ...current,
            stage: 'transcribed',
            transcript: [{ role: 'customer', text: 'สอบถามหินแกรนิตสำหรับโครงการใหม่ครับ' }],
          };
        }
        if (current.stage === 'transcribed') {
          return {
            ...current,
            stage: 'summarized',
            summary: 'ลูกค้าสอบถามหินแกรนิตสำหรับโครงการใหม่ ขอให้ฝ่ายขายติดต่อกลับเพื่อแนะนำสินค้าและเสนอราคา',
            summary_en: 'The caller asked about granite for a new project and requested a follow-up from Sales with product recommendations and a quote.',
            transcript: [
              { role: 'customer', text: 'สอบถามหินแกรนิตสำหรับโครงการใหม่ครับ' },
              { role: 'bot', text: 'ได้ค่ะ ฝ่ายขายจะติดต่อกลับพร้อมแนะนำสินค้าและใบเสนอราคานะคะ' },
            ],
          };
        }
        if (current.stage === 'summarized' && simulateQuotaFull) {
          return {
            ...current,
            stage: 'failed',
            line_error: 'โควตาข้อความ LINE ของเดือนนี้หมดแล้ว ลูกค้าต้องเพิ่มโควตาหรือเปลี่ยนแพ็กเกจใน LINE Official Account',
          };
        }
        return { ...current, stage: 'sent' };
      });
    }, 1500);
    return () => clearTimeout(timer);
  }, [isSimulationRunning, simulatedCall?.id, simulatedCall?.stage, simulateQuotaFull]);

  const liveQuota = lineStatus.data?.quota || (
    lineStatus.data && ('limit' in lineStatus.data || 'used' in lineStatus.data || 'groupMembers' in lineStatus.data)
      ? lineStatus.data
      : null
  );
  const quota = simulateQuotaFull
    ? { ok: true, limit: 300, used: 300, groupMembers: lineStatus.data?.quota?.groupMembers ?? DEMO_LINE_QUOTA.groupMembers }
    : isDemoMode ? DEMO_NORMAL_QUOTA : liveQuota;
  const q = quota?.ok === false ? null : quota;
  const quotaLeft = q && q.limit !== null ? Math.max(0, q.limit - q.used) : null;
  const quotaFull = Boolean(q && q.limit !== null && q.used >= q.limit);
  const connected = lineStatus.data?.connected ?? lineStatus.data?.tokenSet;
  const hasGroup = lineStatus.data?.hasGroup ?? lineStatus.data?.groupConnected;
  const selectedCall = list.find((c) => c.id === selectedCallId);

  function simulateIncomingCall() {
    const now = new Date().toISOString();
    setNotice(null);
    setQuery('');
    setRange('today');
    setSimulatedCall({
      id: `simulation-${Date.now()}`,
      caller_name: 'คุณตัวอย่าง ลูกค้าทดลอง',
      caller_phone: '+66819998877',
      customer_id: null,
      customer_type: 'new',
      started_at: now,
      ended_at: new Date(Date.now() + 96000).toISOString(),
      stage: 'received',
      topic: 'สายจำลอง',
      summary: null,
      line_error: null,
      transcript: [],
    });
  }

  async function copySummary(summary) {
    try {
      await navigator.clipboard.writeText(summary);
      setNotice({ ok: true, text: 'คัดลอกสรุปแล้ว นำไปส่งใน LINE ได้เลย' });
    } catch {
      setNotice({ ok: false, text: 'คัดลอกไม่สำเร็จ กรุณาตรวจสอบสิทธิ์ Clipboard ของเบราว์เซอร์' });
    }
  }

  async function retryCall(call) {
    if (simulatedCall?.id === call.id) {
      if (quotaFull) {
        setNotice({ ok: false, text: 'โควตา LINE เต็มอยู่ ลูกค้าต้องเติมโควตาก่อนจึงจะส่งสรุปได้' });
        return;
      }
      setSimulatedCall((current) => ({ ...current, stage: 'sent', line_error: null }));
      return;
    }
    const result = await retryPush(call.id);
    if (result) setHistory((current) => ({ ...current, calls: current.calls.map((row) => row.id === call.id ? { ...row, ...result } : row) }));
  }

  return (
    <main className="main pipeline-page">
      <header className="page-header pipeline-header">
        <div className="page-title">
          <h1>สถานะงาน</h1>
          <p className="muted">ติดตามแต่ละสาย ตั้งแต่รับสายจนถึงส่งสรุปเข้า LINE</p>
        </div>
        <button type="button" className="btn btn-outline" onClick={simulateIncomingCall} disabled={Boolean(isSimulationRunning)}>
          <PhoneIcon />{isSimulationRunning ? 'กำลังจำลองสาย…' : 'จำลองสายเข้า'}
        </button>
      </header>

      {notice && <div className={'alert ' + (notice.ok ? 'alert-ok' : '')} role="status">{notice.text}</div>}

      <section className={'card quota-card' + (quotaLeft === 0 ? ' empty-quota' : '')} aria-label="โควตาข้อความ LINE">
        <span className="settings-icon line"><ChatIcon width={16} height={16} /></span>
        <div className="quota-text">
          {lineStatus.loading ? <strong>กำลังโหลดสถานะโควตา LINE…</strong> : q ? (
            <>
              <strong>โควตา LINE เดือนนี้ · ใช้ {q.used}{q.limit === null ? ' ข้อความ (ไม่จำกัด)' : ` / ${q.limit} ข้อความ`}</strong>
              {quotaLeft === 0 && <p className="text-fail">โควตาหมดแล้ว เพิ่มโควตาใน LINE Official Account เพื่อส่งต่อ</p>}
            </>
          ) : (
            <strong>ยังไม่มีข้อมูลโควตา LINE</strong>
          )}
          {lineStatus.error && <p className="text-fail">{lineStatus.error}</p>}
          {quota?.ok === false && <p className="text-fail">{quota.error || 'ดึงข้อมูลโควตาจาก LINE ไม่สำเร็จ'}</p>}
          {(q || (!isDemoMode && lineStatus.data)) && (
            <details className="quota-details">
              <summary>รายละเอียดโควตาและการเชื่อมต่อ</summary>
              {q && (
                <p>
                  {q.groupMembers ? `ส่งเข้ากลุ่ม 1 ครั้งใช้ประมาณ ${q.groupMembers} ข้อความ` : 'LINE ยังไม่แจ้งจำนวนสมาชิกในกลุ่ม'}
                  {quotaLeft > 0 && q.groupMembers ? ` · ส่งได้อีกประมาณ ${Math.floor(quotaLeft / q.groupMembers)} สรุป` : ''}
                </p>
              )}
              {!isDemoMode && lineStatus.data && (
                <p>
                  LINE {connected === undefined ? 'ไม่ทราบสถานะ' : connected ? 'เชื่อมต่อแล้ว' : 'ยังไม่เชื่อมต่อ'}
                  {' · '}
                  กลุ่ม {hasGroup === undefined ? 'ไม่ทราบสถานะ' : hasGroup ? 'เชื่อมต่อแล้ว' : 'ยังไม่เชื่อมต่อ'}
                </p>
              )}
            </details>
          )}
        </div>
        <span className="hint quota-actions">
          {simulateQuotaFull ? 'โหมดจำลอง' : isDemoMode ? 'ตัวเลขตัวอย่าง' : lineStatus.data ? 'ข้อมูลจาก LINE' : ''}
          {!isDemoMode && <button type="button" className="link-btn" onClick={() => setRefreshStatus((v) => v + 1)}>รีเฟรช</button>}
        </span>
        {isDemoMode && (
          <div className="switch-row">
            <span>{simulateQuotaFull ? 'สาธิต: โควตาเต็ม (300/300)' : 'สาธิต: โควตาปกติ (120/300)'}</span>
            <label className="switch">
              <input type="checkbox" checked={simulateQuotaFull} onChange={(e) => setSimulateQuotaFull(e.target.checked)} aria-label="สลับการสาธิตระหว่างโควตาปกติกับโควตาเต็ม" />
              <span />
            </label>
          </div>
        )}
      </section>

      <section className="pipeline-filters" aria-label="ตัวกรองรายการสาย">
        <label className="search">
          <SearchIcon width={16} height={16} aria-hidden="true" />
          <input type="search" aria-label="ค้นหาชื่อลูกค้า" placeholder="ค้นหาชื่อลูกค้า" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <div className="pills" role="group" aria-label="ช่วงเวลา">
          <button type="button" className={'pill' + (range === 'today' ? ' active' : '')} aria-pressed={range === 'today'} onClick={() => setRange('today')}>วันนี้</button>
          <button type="button" className={'pill' + (range === 'week' ? ' active' : '')} aria-pressed={range === 'week'} onClick={() => setRange('week')}>สัปดาห์นี้</button>
          <button type="button" className={'pill' + (range === 'month' ? ' active' : '')} aria-pressed={range === 'month'} onClick={() => setRange('month')}>เดือนนี้</button>
          <button type="button" className={'pill' + (range === 'custom' ? ' active' : '')} aria-pressed={range === 'custom'} onClick={() => setRange('custom')}>เลือกช่วงวันที่</button>
        </div>
        {range === 'custom' && (
          <div className="pipeline-dates">
            <label className="input-group">
              ตั้งแต่วันที่
              <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
            </label>
            <label className="input-group">
              ถึงวันที่
              <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} aria-invalid={Boolean(invalidRange)} aria-describedby={invalidRange ? 'pipeline-date-error' : undefined} />
            </label>
          </div>
        )}
      </section>
      {invalidRange ? (
        <p id="pipeline-date-error" className="form-error" role="alert">วันที่สิ้นสุดต้องตรงกับหรืออยู่หลังวันที่เริ่มต้น</p>
      ) : needsDate ? (
        <p className="muted small" role="status">เลือกวันเริ่มต้นหรือวันสิ้นสุดเพื่อดูสายย้อนหลัง</p>
      ) : historyKey && history.key !== historyKey ? (
        <p className="muted small" role="status">กำลังโหลดประวัติสาย…</p>
      ) : historyKey && history.error ? (
        <p className="form-error" role="alert">{history.error}</p>
      ) : list.length === 0 && (
        <p className="muted small" role="status">ไม่พบสายตามตัวกรองที่เลือก</p>
      )}

      <div className="kanban" role="list">
        {COLUMNS.map((col) => {
          const items = list.filter((c) => c.stage === col.key);
          return (
            <section key={col.key} className={'kanban-col ' + col.tone} role="listitem" aria-label={col.title}>
              <header className="kanban-head">
                <div>
                  <h2>{col.title}</h2>
                  <span>{col.sub}</span>
                </div>
                <span className="kanban-count">{items.length}</span>
              </header>
              <div className="kanban-body">
                {items.length === 0 && <p className="kanban-empty">ไม่มีงาน</p>}
                {items.map((c) => {
                  const cust = customerById.get(c.customer_id);
                  const name = callerName(c, cust);
                  return (
                    <article
                      key={c.id}
                      className="kanban-card"
                      role="button"
                      tabIndex={0}
                      aria-label={`ดูรายละเอียดสายของ ${name}`}
                      onClick={() => setSelectedCallId(c.id)}
                      onKeyDown={(e) => {
                        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          setSelectedCallId(c.id);
                        }
                      }}
                    >
                      <div className="kanban-card-head">
                        <span className={'avatar avatar-sm ' + (c.customer_type === 'new' ? 'avatar-new' : 'avatar-old')} aria-hidden="true">{initialOf(name)}</span>
                        <div className="kanban-card-title">
                          <strong>{name}</strong>
                          <span>{bangkokDay(Date.parse(c.started_at)) === today ? '' : formatDate(c.started_at, BANGKOK_TIME_ZONE) + ' · '}{formatTime(c.started_at, BANGKOK_TIME_ZONE)} น.</span>
                        </div>
                      </div>
                      <div className="kanban-tags">
                        <CustomerTag type={c.customer_type} />
                        {c.topic && <span className="chip">{c.topic}</span>}
                      </div>
                      {c.summary && <p className="kanban-summary">{c.summary}</p>}
                      {c.stage === 'failed' && c.summary && (
                        <button type="button" className="btn btn-outline btn-sm" onClick={(e) => { e.stopPropagation(); copySummary(c.summary); }}>
                          <CopyIcon width={16} height={16} />คัดลอกสรุปส่ง LINE เอง
                        </button>
                      )}
                      <StageTracker stage={c.stage} />
                      {c.stage === 'failed' && (
                        <div className="kanban-fail">
                          <p><AlertIcon width={14} height={14} /> {c.line_error}</p>
                          <p className="muted small">รับสาย ถอดความ และสรุปเสร็จแล้ว ปัญหาอยู่ที่บัญชี LINE ของลูกค้า</p>
                          <button type="button" className="btn btn-outline btn-sm" onClick={(e) => { e.stopPropagation(); retryCall(c); }}><RefreshIcon width={16} height={16} />ส่งใหม่</button>
                        </div>
                      )}
                      <button type="button" className="link-btn" onClick={() => setSelectedCallId(c.id)}>ดูสรุปและบทสนทนา</button>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {selectedCall && (
        <CallModal
          call={selectedCall}
          customer={customerById.get(selectedCall.customer_id)}
          onClose={() => setSelectedCallId(null)}
          onCopy={() => copySummary(selectedCall.summary)}
        />
      )}
    </main>
  );
}

function CallModal({ call, customer, onClose, onCopy }) {
  const name = callerName(call, customer);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section className="modal card" style={{ maxWidth: 720, maxHeight: '90vh', overflowY: 'auto' }} role="dialog" aria-modal="true" aria-labelledby="call-modal-title" onClick={(e) => e.stopPropagation()}>
        <header className="drawer-head">
          <div>
            <span className="eyebrow">รายละเอียดสาย · {formatTime(call.started_at, BANGKOK_TIME_ZONE)} น.</span>
            <h2 id="call-modal-title">{name}</h2>
          </div>
          <button type="button" className="icon-btn" aria-label="ปิดรายละเอียดสาย" onClick={onClose}>×</button>
        </header>
        <div className="drawer-body">
          <div className="kanban-tags"><CustomerTag type={call.customer_type} /><span className="chip">{call.topic || 'ไม่ระบุหัวข้อ'}</span></div>
          {call.summary ? (
            <>
              <div className="block">
                <span className="section-label">สรุปภาษาไทย</span>
                <p className="summary">{call.summary}</p>
              </div>
              {call.summary_en && (
                <div className="block">
                  <span className="section-label">Summary in English</span>
                  <p className="summary">{call.summary_en}</p>
                </div>
              )}
            </>
          ) : <p className="summary pending">กำลังสรุปบทสนทนา…</p>}
          <div className="block">
            <span className="section-label">บทสนทนาถอดเสียง</span>
            {call.transcript?.length ? (
              <div className="transcript">
                {call.transcript.map((line, index) => (
                  <p key={`${call.id}-${index}`}><strong>{line.role === 'bot' ? 'น้องหินอ่อน' : 'ลูกค้า'}:</strong> {line.text}</p>
                ))}
              </div>
            ) : <p className="muted small">ยังไม่มีบทสนทนาถอดเสียง</p>}
          </div>
          {call.stage === 'failed' && call.summary && (
            <button type="button" className="btn btn-outline" onClick={onCopy}><CopyIcon />คัดลอกสรุปส่ง LINE เอง</button>
          )}
        </div>
      </section>
    </div>
  );
}
