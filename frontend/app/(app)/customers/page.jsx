'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useData } from '@/lib/store.jsx';
import { parseCustomersCsv } from '@/lib/csv.js';
import { formatPhone, normalizePhone } from '@/lib/phone.js';
import { formatDate, formatTime, durationSec, formatDuration } from '@/lib/format.js';
import { CopyIcon, DownloadIcon, EditIcon, PhoneIcon, SearchIcon, TrashIcon, UploadIcon, UserPlusIcon, XIcon } from '@/components/Icons.jsx';
import { StageBadge } from '@/components/ui.jsx';
import { isDemoMode } from '@/lib/supabase.js';
import { readDemoValue, staffRequest } from '@/lib/staff.js';
import { readCallHistory } from '@/lib/call-history.js';

const FOLLOW_UP_STORAGE = 'nong-hinon-demo-follow-ups';
const FOLLOW_UP_LABELS = { untracked: 'ยังไม่กำหนด', received: 'รับเรื่องแล้ว', pending: 'รอติดต่อกลับ', quoted: 'ส่งใบเสนอราคาแล้ว' };

// ไฟล์ตัวอย่างสำหรับกรอกรายชื่อลูกค้า (มี BOM ให้ Excel อ่านภาษาไทยถูก)
function downloadTemplate() {
  const csv = '\uFEFF' + [
    'ชื่อ,บริษัท,เบอร์โทร,หมายเหตุ',
    'คุณสมชาย ใจดี,บจก. ตัวอย่าง,081-234-5678,ลูกค้าประจำ',
    'คุณสมหญิง รักงาน,ร้านตัวอย่าง,+66 89 876 5432,',
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'template-customers.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function downloadCustomersCsv(list) {
  const escape = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const csv = '\uFEFF' + [
    ['ชื่อ', 'บริษัท', 'เบอร์โทร', 'หมายเหตุ'].map(escape).join(','),
    ...list.map((c) => [c.name, c.company, formatPhone(c.phone), c.note].map(escape).join(',')),
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'customers.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function Customers() {
  const { customers, calls, upsertCustomers, deleteCustomer, loading } = useData();
  const [query, setQuery] = useState('');
  const [onlyCalled, setOnlyCalled] = useState(false);
  const [editing, setEditing] = useState(null); // null | {} (ใหม่) | customer
  const [message, setMessage] = useState(null);
  const [importing, setImporting] = useState(false);
  const [viewingId, setViewingId] = useState(null);
  const [view, setView] = useState('phonebook');
  const [followUps, setFollowUps] = useState(null);
  const [followUpFilter, setFollowUpFilter] = useState('');
  const [callerPhone, setCallerPhone] = useState('');
  const fileRef = useRef(null);

  useEffect(() => {
    if (isDemoMode) {
      setFollowUps(readDemoValue(FOLLOW_UP_STORAGE, {}));
      return;
    }
    const controller = new AbortController();
    staffRequest('/api/customer-follow-ups', { signal: controller.signal })
      .then(setFollowUps)
      .catch((err) => { if (!controller.signal.aborted) setMessage({ ok: false, text: `โหลดสถานะฝ่ายขายไม่สำเร็จ · ${err.message}` }); });
    return () => controller.abort();
  }, []);

  const callStats = useMemo(() => {
    const m = new Map();
    for (const c of calls) {
      if (!c.customer_id) continue;
      const s = m.get(c.customer_id) || { count: 0, last: null };
      s.count++;
      if (!s.last || c.started_at > s.last) s.last = c.started_at;
      m.set(c.customer_id, s);
    }
    return m;
  }, [calls]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    return customers.filter((c) => {
      if (onlyCalled && !callStats.has(c.id)) return false;
      if (followUpFilter && (followUps?.[c.id] ?? 'untracked') !== followUpFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.company || '').toLowerCase().includes(q) ||
        (qDigits && formatPhone(c.phone).replace(/\D/g, '').includes(qDigits))
      );
    });
  }, [customers, query, onlyCalled, callStats, followUpFilter, followUps]);

  const normalizedCallerPhone = normalizePhone(callerPhone);
  const callerPhoneDigits = normalizedCallerPhone.replace(/\D/g, '').length;
  const callerPhoneComplete = callerPhoneDigits === 10 || callerPhoneDigits === 11;
  const matchedCaller = callerPhoneComplete
    ? customers.find((c) => normalizePhone(c.phone) === normalizedCallerPhone)
    : null;
  const viewingCustomer = view === 'phonebook'
    ? rows.find((customer) => customer.id === viewingId) ?? rows[0]
    : customers.find((customer) => customer.id === viewingId);

  async function saveStatus(id, status) {
    if (isDemoMode) {
      const next = { ...followUps, [id]: status };
      localStorage.setItem(FOLLOW_UP_STORAGE, JSON.stringify(next));
      setFollowUps(next);
      return;
    }
    const result = await staffRequest(`/api/customer-follow-ups/${id}`, { method: 'PUT', body: { status } });
    setFollowUps((current) => ({ ...current, [id]: result.status }));
  }

  const detail = viewingCustomer && (
    <CustomerDetail key={viewingCustomer.id}
      customer={viewingCustomer}
      calls={calls.filter((call) => call.customer_id === viewingCustomer.id)}
      followUp={followUps ? followUps[viewingCustomer.id] ?? 'untracked' : null}
      saveStatus={(status) => saveStatus(viewingCustomer.id, status)}
      onClose={view === 'phonebook' ? null : () => setViewingId(null)}
      onEdit={setEditing}
      onDelete={handleDelete}
    />
  );

  async function handleFile(file) {
    if (!file || importing) return;
    setImporting(true);
    try {
      const text = await file.text();
      const { customers: list, skipped } = parseCustomersCsv(text);
      if (list.length === 0) throw new Error('ไม่พบรายชื่อที่ใช้ได้ในไฟล์');
      await upsertCustomers(list);
      setMessage({ ok: true, text: `นำเข้า ${list.length} ราย` + (skipped ? ` · ข้าม ${skipped} แถวที่ไม่มีชื่อหรือเบอร์` : '') });
    } catch (e) {
      setMessage({ ok: false, text: e.message });
    } finally {
      setImporting(false);
    }
  }

  async function handleDelete(c) {
    if (!window.confirm(`ลบ ${c.name} ออกจากรายชื่อลูกค้า? บอทจะไม่จำเบอร์นี้อีก`)) return;
    try {
      await deleteCustomer(c.id);
    } catch (e) {
      setMessage({ ok: false, text: e.message });
    }
  }

  return (
    <main className="main">
      <header className="page-header">
        <div className="page-title">
          <span className="eyebrow">บอทใช้รายชื่อนี้จำลูกค้าเก่าจากเบอร์ที่โทรเข้า</span>
          <h1>รายชื่อลูกค้า</h1>
        </div>
        <div className="actions">
          <button type="button" className="btn btn-outline" onClick={downloadTemplate}><DownloadIcon />ดาวน์โหลด Template</button>
          <button type="button" className="btn btn-outline" onClick={() => fileRef.current?.click()} disabled={importing}>
            <UploadIcon />{importing ? 'กำลังนำเข้า…' : 'นำเข้า CSV'}
          </button>
          <button type="button" className="btn btn-outline" onClick={() => downloadCustomersCsv(rows)} disabled={rows.length === 0}>
            <DownloadIcon />ส่งออก CSV ({rows.length})
          </button>
          <button type="button" className="btn btn-dark" onClick={() => setEditing({})}><UserPlusIcon />เพิ่มลูกค้า</button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => {
            handleFile(e.target.files[0]);
            e.target.value = '';
          }} />
        </div>
      </header>

      <div className="customers-overview">
        <div className="customers-counts">
          <span>ลูกค้าในระบบ <strong>{customers.length}</strong> ราย</span>
          <span>โทรเข้าเดือนนี้ <strong>{callStats.size}</strong> ราย</span>
        </div>
        <details className="customer-lookup">
          <summary>จำลองการจำเบอร์ลูกค้า</summary>
          <div className="customer-lookup-body">
            <label className="input-group">
              เบอร์โทรเข้า
              <input
                type="tel"
                inputMode="tel"
                value={callerPhone}
                onChange={(e) => setCallerPhone(e.target.value)}
                placeholder="กรอกเบอร์โทร หรือเลือกตัวอย่าง"
              />
            </label>
            <label className="input-group">
              เลือกเบอร์ตัวอย่างจากรายชื่อลูกค้า
              <select value="" onChange={(e) => e.target.value && setCallerPhone(e.target.value)}>
                <option value="">เลือกเบอร์ตัวอย่าง</option>
                {customers.map((c) => <option key={c.id} value={formatPhone(c.phone)}>{c.name} · {formatPhone(c.phone)}</option>)}
              </select>
            </label>
            <div className="quota-box" aria-live="polite">
              {!callerPhone.trim() ? (
                <span className="muted">กรอกหรือเลือกเบอร์เพื่อเริ่มทดสอบ</span>
              ) : !callerPhoneComplete ? (
                <span className="muted">กรุณากรอกเบอร์โทรให้ครบก่อนตรวจสอบ</span>
              ) : matchedCaller ? (
                <>
                  <strong>พบลูกค้าเก่า: {matchedCaller.name}{matchedCaller.company ? ` · ${matchedCaller.company}` : ''}</strong>
                  <p>ตัวอย่างคำทักทาย: “สวัสดีค่ะ {matchedCaller.name.startsWith('คุณ') ? matchedCaller.name : `คุณ${matchedCaller.name}`} Heritage Overseas ยินดีให้บริการค่ะ”</p>
                </>
              ) : (
                <>
                  <strong>ไม่พบเบอร์นี้ในรายชื่อลูกค้า · ลูกค้าใหม่</strong>
                  <p>ตัวอย่างคำทักทาย: “สวัสดีค่ะ Heritage Overseas ยินดีให้บริการค่ะ ขอทราบชื่อและเบอร์ติดต่อกลับได้ไหมคะ”</p>
                </>
              )}
            </div>
          </div>
        </details>
      </div>

      {message && (
        <div className={'alert ' + (message.ok ? 'alert-ok' : '')} role="status">
          {message.text}
          <button type="button" className="alert-close" aria-label="ปิดข้อความ" onClick={() => setMessage(null)}>×</button>
        </div>
      )}

      <section className="card" aria-label="รายชื่อลูกค้า">
        <div className="toolbar">
          <label className="search">
            <SearchIcon />
            <span className="sr-only">ค้นหาลูกค้า</span>
            <input type="search" placeholder="ค้นหาชื่อ บริษัท หรือเบอร์โทร" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <div className="pills" role="group" aria-label="ตัวกรอง">
            <button type="button" className={'pill' + (!onlyCalled ? ' active' : '')} aria-pressed={!onlyCalled} onClick={() => setOnlyCalled(false)}>ทั้งหมด</button>
            <button type="button" className={'pill' + (onlyCalled ? ' active' : '')} aria-pressed={onlyCalled} onClick={() => setOnlyCalled(true)}>โทรเข้าเดือนนี้</button>
          </div>
          <label className="input-group">
            <span className="sr-only">สถานะฝ่ายขาย</span>
            <select disabled={!followUps} value={followUpFilter} onChange={(e) => setFollowUpFilter(e.target.value)}>
              <option value="">ทุกสถานะฝ่ายขาย</option>
              {Object.entries(FOLLOW_UP_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <div className="pills" role="group" aria-label="มุมมองลูกค้า">
            <button type="button" className={'pill' + (view === 'phonebook' ? ' active' : '')} aria-pressed={view === 'phonebook'} onClick={() => setView('phonebook')}>สมุดรายชื่อ</button>
            <button type="button" className={'pill' + (view === 'table' ? ' active' : '')} aria-pressed={view === 'table'} onClick={() => { setViewingId(null); setView('table'); }}>ตาราง</button>
            <button type="button" disabled={!followUps} className={'pill' + (view === 'sales' ? ' active' : '')} aria-pressed={view === 'sales'} onClick={() => { setViewingId(null); setView('sales'); }}>บอร์ดฝ่ายขาย</button>
          </div>
        </div>
        {view === 'phonebook' ? (
          <div className="phonebook">
            <div className="phonebook-list">
              {!rows.length && <p className="empty">{loading ? 'กำลังโหลด…' : 'ไม่พบลูกค้า'}</p>}
              {rows.map((customer) => (
                <button key={customer.id} type="button" className="phonebook-entry" aria-pressed={customer.id === viewingCustomer?.id} onClick={() => setViewingId(customer.id)}>
                  <span><strong>{customer.name}</strong><span className="muted small">{customer.company || formatPhone(customer.phone)}</span></span>
                  {followUps?.[customer.id] && followUps[customer.id] !== 'untracked' && <span className="chip">{FOLLOW_UP_LABELS[followUps[customer.id]]}</span>}
                </button>
              ))}
            </div>
            <div className="phonebook-detail">{detail}</div>
          </div>
        ) : view === 'sales' ? (
          <div className="kanban customer-sales-board">
            {Object.entries(FOLLOW_UP_LABELS)
              .filter(([key]) => !followUpFilter || followUpFilter === key)
              .map(([key, label]) => {
                const items = rows.filter(({ id }) => (followUps[id] ?? 'untracked') === key);
                return (
                  <section className="kanban-col" key={key} aria-label={label}>
                    <header className="kanban-head"><h2>{label}</h2><span className="kanban-count">{items.length}</span></header>
                    <div className="kanban-body">
                      {!items.length && <p className="kanban-empty">ไม่มีลูกค้า</p>}
                      {items.map((customer) => (
                        <button className="kanban-card sales-customer" type="button" key={customer.id} onClick={() => setViewingId(customer.id)}>
                          <strong>{customer.name}</strong>
                          <span className="muted small">{customer.company || formatPhone(customer.phone)}</span>
                        </button>
                      ))}
                    </div>
                  </section>
                );
              })}
          </div>
        ) : (
        <div className="scroll-x">
          <table className="table">
            <thead>
              <tr><th>ชื่อ</th><th>บริษัท</th><th>เบอร์โทร</th><th>โทรล่าสุด</th><th>สายเดือนนี้</th><th><span className="sr-only">จัดการ</span></th></tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={6} className="empty">กำลังโหลด…</td></tr>}
              {!loading && rows.length === 0 && <tr><td colSpan={6} className="empty">ไม่พบลูกค้า</td></tr>}
              {rows.map((c) => {
                const s = callStats.get(c.id);
                return (
                  <tr key={c.id} className="clickable-row" onClick={() => setViewingId(c.id)}>
                    <td>
                      <span className="name-cell">
                        <span className="avatar avatar-old" aria-hidden="true">{c.name.replace(/^คุณ/, '').trim().charAt(0)}</span>
                        <button type="button" className="name-btn" onClick={(e) => { e.stopPropagation(); setViewingId(c.id); }}>{c.name}</button>
                      </span>
                    </td>
                    <td>{c.company || '—'}</td>
                    <td className="muted num">{formatPhone(c.phone)}</td>
                    <td className="muted">{s ? formatDate(s.last) : '—'}</td>
                    <td>
                      <div className="customer-history-cell">
                        <span className="strong">{s?.count ?? 0}</span>
                        <button type="button" className="link-btn" aria-label={`ดูประวัติการโทรของ ${c.name}`} onClick={(e) => {
                          e.stopPropagation();
                          setViewingId(c.id);
                        }}>
                          ดูประวัติ
                        </button>
                      </div>
                    </td>
                    <td>
                      <span className="row-actions" onClick={(e) => e.stopPropagation()}>
                        <button type="button" className="icon-btn" aria-label={`แก้ไข ${c.name}`} onClick={() => setEditing(c)}><EditIcon /></button>
                        <button type="button" className="icon-btn" aria-label={`ลบ ${c.name}`} onClick={() => handleDelete(c)}><TrashIcon /></button>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        )}
      </section>

      {view !== 'phonebook' && !editing && detail}

      {editing && (
        <CustomerForm
          initial={editing}
          onCancel={() => setEditing(null)}
          onSave={async (data) => {
            await upsertCustomers([data]);
            setEditing(null);
            setMessage({ ok: true, text: `บันทึก ${data.name} แล้ว` });
          }}
        />
      )}

      <section className="card settings-card" aria-labelledby="outbound-title">
        <div className="settings-head">
          <span className="settings-icon"><PhoneIcon width={22} height={22} /></span>
          <div>
            <span className="eyebrow">Phase 2 · เฉพาะรายชื่อลูกค้าเก่าในตารางนี้เท่านั้น</span>
            <h2 id="outbound-title">ระบบโทรออกแจ้งเตือนลูกค้าเก่า (Outbound Reminder)</h2>
            <p>ต่อยอดฐานข้อมูลลูกค้าเก่าเพื่อแจ้งคิวส่งหินหรือเตือนรอบสั่งซื้อในอนาคต</p>
          </div>
        </div>
        <div className="quota-box">
          <strong>ตัวอย่างการแจ้งเตือน</strong>
          <p>“สวัสดีค่ะคุณลูกค้า ขอแจ้งเตือนคิวจัดส่งหินของท่าน และยืนยันกำหนดการกับฝ่ายขายค่ะ”</p>
          <span className="hint">พรีวิว Phase 2 เท่านั้น · ยังไม่มีการโทรออกจริง</span>
        </div>
      </section>
    </main>
  );
}

function CustomerForm({ initial, onCancel, onSave }) {
  const [form, setForm] = useState({
    name: initial.name || '',
    company: initial.company || '',
    phone: initial.phone ? formatPhone(initial.phone) : '',
    note: initial.note || '',
  });
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    const phone = normalizePhone(form.phone);
    if (!form.name.trim()) return setErr('กรุณาใส่ชื่อ');
    if (phone.length < 11) return setErr('เบอร์โทรไม่ถูกต้อง');
    setSaving(true);
    try {
      await onSave({ ...(initial.id ? { id: initial.id } : {}), name: form.name.trim(), company: form.company.trim(), phone, note: form.note.trim() });
    } catch (e2) {
      setErr(e2.message);
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <form className="modal card" onSubmit={submit} onClick={(e) => e.stopPropagation()} aria-labelledby="form-title">
        <h2 id="form-title">{initial.id ? 'แก้ไขลูกค้า' : 'เพิ่มลูกค้า'}</h2>
        <label className="input-group">ชื่อ<input value={form.name} onChange={set('name')} autoFocus /></label>
        <label className="input-group">บริษัท<input value={form.company} onChange={set('company')} /></label>
        <label className="input-group">เบอร์โทร<input value={form.phone} onChange={set('phone')} inputMode="tel" placeholder="08x-xxx-xxxx" /></label>
        <label className="input-group">หมายเหตุ<textarea rows={2} value={form.note} onChange={set('note')} /></label>
        {err && <p className="form-error">{err}</p>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onCancel}>ยกเลิก</button>
          <button type="submit" className="btn btn-dark" disabled={saving}>{saving ? 'กำลังบันทึก…' : 'บันทึก'}</button>
        </div>
      </form>
    </div>
  );
}

function CustomerDetail({ customer, calls, followUp, saveStatus, onClose, onEdit, onDelete }) {
  const [remoteCalls, setRemoteCalls] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const [statusSaving, setStatusSaving] = useState(false);
  const [statusError, setStatusError] = useState('');

  useEffect(() => {
    if (isDemoMode) return;
    const controller = new AbortController();
    async function loadHistory() {
      setHistoryLoading(true);
      try {
        const data = await readCallHistory({ customerId: customer.id, signal: controller.signal });
        if (!controller.signal.aborted) setRemoteCalls(data);
      } catch (error) {
        if (!controller.signal.aborted) setHistoryError(error.message || 'โหลดประวัติการโทรไม่สำเร็จ');
      } finally {
        if (!controller.signal.aborted) setHistoryLoading(false);
      }
    }
    loadHistory();
    return () => controller.abort();
  }, [customer.id]);

  const allCalls = useMemo(() => {
    const byId = new Map([...remoteCalls, ...calls].map((call) => [call.id, call]));
    return [...byId.values()].sort((a, b) => b.started_at.localeCompare(a.started_at));
  }, [calls, remoteCalls]);
  const totalSec = allCalls.reduce((s, c) => s + durationSec(c), 0);

  async function copyPhone() {
    try {
      await navigator.clipboard.writeText(formatPhone(customer.phone));
      setCopyStatus('คัดลอกเบอร์โทรแล้ว');
    } catch {
      setCopyStatus('คัดลอกไม่สำเร็จ กรุณาตรวจสอบสิทธิ์ Clipboard ของเบราว์เซอร์');
    }
  }

  async function updateStatus(status) {
    setStatusError('');
    setStatusSaving(true);
    try {
      await saveStatus(status);
    } catch (err) {
      setStatusError(err.message);
    } finally {
      setStatusSaving(false);
    }
  }

  const panel = (
      <aside className="drawer" role={onClose ? 'dialog' : undefined} aria-modal={onClose ? true : undefined} aria-labelledby="drawer-title" onClick={(e) => { if (onClose) e.stopPropagation(); }} onKeyDown={(e) => {
        if (e.key === 'Escape') onClose?.();
      }}>
        <header className="drawer-head">
          <div className="name-cell">
            <span className="avatar avatar-old avatar-lg" aria-hidden="true">{customer.name.replace(/^คุณ/, '').trim().charAt(0)}</span>
            <div>
              <h2 id="drawer-title">{customer.name}</h2>
              <span className="muted">{customer.company || 'ไม่ระบุบริษัท'}</span>
            </div>
          </div>
          {onClose && <button type="button" className="icon-btn" aria-label="ปิด" onClick={onClose} autoFocus><XIcon /></button>}
        </header>

        <div className="drawer-body">
          <div className="drawer-facts">
            <div>
              <span>เบอร์โทร</span>
              <strong className="num">{formatPhone(customer.phone)}</strong>
              <button type="button" className="link-btn" onClick={copyPhone}><CopyIcon width={16} height={16} />คัดลอกเบอร์โทร</button>
            </div>
            <div><span>สายทั้งหมด</span><strong>{allCalls.length} สาย</strong></div>
            <div><span>เวลาคุยรวม</span><strong>{formatDuration(totalSec)}</strong></div>
            <div><span>เพิ่มเข้าระบบ</span><strong>{formatDate(customer.created_at)}</strong></div>
          </div>
          {copyStatus && <p className="muted small" role="status">{copyStatus}</p>}
          {customer.note && <p className="summary">{customer.note}</p>}
          {followUp && (
            <label className="input-group">
              สถานะฝ่ายขาย
              <select value={followUp} disabled={statusSaving} onChange={(e) => updateStatus(e.target.value)}>
                {Object.entries(FOLLOW_UP_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
          )}
          {statusError && <p className="form-error" role="alert">{statusError}</p>}

          <span className="section-label">ประวัติการโทร</span>
          {historyError && <p className="form-error" role="alert">{historyError}</p>}
          {historyLoading && <p className="empty">กำลังโหลดประวัติการโทรทั้งหมด…</p>}
          {!historyLoading && !historyError && allCalls.length === 0 && <p className="empty">ยังไม่เคยโทรเข้ามา</p>}
          {allCalls.length > 0 && (
            <ol className="history">
              {allCalls.map((c) => (
                <li key={c.id} className="history-item">
                  <div className="history-head">
                    <strong>{formatDate(c.started_at)} · {formatTime(c.started_at)} น.</strong>
                    <span className="muted small">{formatDuration(durationSec(c))}</span>
                  </div>
                  <div className="kanban-tags">
                    {c.topic && <span className="chip">{c.topic}</span>}
                    <StageBadge stage={c.stage} />
                  </div>
                  <p>{c.summary || 'กำลังสรุปบทสนทนา…'}</p>
                  {c.summary_en && <p lang="en"><strong>สรุปภาษาอังกฤษ:</strong> {c.summary_en}</p>}
                </li>
              ))}
            </ol>
          )}
        </div>

        <footer className="drawer-foot">
          <button type="button" className="btn btn-outline" onClick={() => onEdit(customer)}><EditIcon />แก้ไขข้อมูล</button>
          {!onClose && <button type="button" className="icon-btn" aria-label={`ลบ ${customer.name}`} onClick={() => onDelete(customer)}><TrashIcon /></button>}
          <a className="btn btn-dark" href={`tel:${customer.phone}`}><PhoneIcon />โทรหาลูกค้า</a>
        </footer>
      </aside>
  );
  return onClose ? <div className="drawer-backdrop" onClick={onClose}>{panel}</div> : panel;
}
