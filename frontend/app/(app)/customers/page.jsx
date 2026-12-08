'use client';

import { useMemo, useRef, useState } from 'react';
import { useData } from '@/lib/store.jsx';
import { parseCustomersCsv } from '@/lib/csv.js';
import { formatPhone, normalizePhone } from '@/lib/phone.js';
import { callerName, formatDate, formatTime, durationSec, formatDuration } from '@/lib/format.js';
import { DownloadIcon, EditIcon, PhoneIcon, SearchIcon, TrashIcon, UploadIcon, UserPlusIcon, XIcon } from '@/components/Icons.jsx';
import { StageBadge } from '@/components/ui.jsx';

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

export default function Customers() {
  const { customers, calls, upsertCustomers, deleteCustomer, loading } = useData();
  const [query, setQuery] = useState('');
  const [onlyCalled, setOnlyCalled] = useState(false);
  const [editing, setEditing] = useState(null); // null | {} (ใหม่) | customer
  const [message, setMessage] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [viewingId, setViewingId] = useState(null);
  const fileRef = useRef(null);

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
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.company || '').toLowerCase().includes(q) ||
        (qDigits && formatPhone(c.phone).replace(/\D/g, '').includes(qDigits))
      );
    });
  }, [customers, query, onlyCalled, callStats]);

  async function handleFile(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const { customers: list, skipped } = parseCustomersCsv(text);
      if (list.length === 0) throw new Error('ไม่พบรายชื่อที่ใช้ได้ในไฟล์');
      await upsertCustomers(list);
      setMessage({ ok: true, text: `นำเข้า ${list.length} ราย` + (skipped ? ` · ข้าม ${skipped} แถวที่ไม่มีชื่อหรือเบอร์` : '') });
    } catch (e) {
      setMessage({ ok: false, text: e.message });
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
          <button type="button" className="btn btn-dark" onClick={() => setEditing({})}><UserPlusIcon />เพิ่มลูกค้า</button>
        </div>
      </header>

      <div className="split">
        <div
          className={'card dropzone' + (dragOver ? ' over' : '')}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); handleFile(e.dataTransfer.files[0]); }}
        >
          <div className="drop-icon"><UploadIcon width={24} height={24} /></div>
          <div className="drop-text">
            <span className="strong">ลากไฟล์ CSV มาวางที่นี่</span>
            <span className="muted small">ใช้ไฟล์ Template คอลัมน์: ชื่อ, บริษัท, เบอร์โทร, หมายเหตุ · เบอร์ 0xx และ +66 จะถูกแปลงเป็นรูปแบบเดียวกัน · เบอร์ซ้ำจะอัปเดตข้อมูลเดิม</span>
            <button type="button" className="link-btn" onClick={downloadTemplate}><DownloadIcon width={16} height={16} />ดาวน์โหลด Template (.csv)</button>
          </div>
          <button type="button" className="btn btn-outline" onClick={() => fileRef.current?.click()}>เลือกไฟล์</button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => { handleFile(e.target.files[0]); e.target.value = ''; }} />
        </div>
        <div className="card stat stat-side">
          <span className="stat-label">ลูกค้าในระบบ</span>
          <span className="stat-value">{customers.length}<span className="stat-unit"> ราย</span></span>
          <span className="stat-sub">โทรเข้าเดือนนี้ {callStats.size} ราย</span>
        </div>
      </div>

      {message && (
        <div className={'alert ' + (message.ok ? 'alert-ok' : '')} role="status">
          {message.text}
          <button type="button" className="alert-close" aria-label="ปิดข้อความ" onClick={() => setMessage(null)}>×</button>
        </div>
      )}

      <section className="card" aria-label="ตารางลูกค้า">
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
        </div>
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
                    <td className="strong">{s ? s.count : 0}</td>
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
      </section>

      {viewingId && customers.find((c) => c.id === viewingId) && (
        <CustomerDrawer
          customer={customers.find((c) => c.id === viewingId)}
          calls={calls.filter((k) => k.customer_id === viewingId)}
          onClose={() => setViewingId(null)}
          onEdit={(c) => { setViewingId(null); setEditing(c); }}
        />
      )}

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

function CustomerDrawer({ customer, calls, onClose, onEdit }) {
  const sorted = [...calls].sort((a, b) => b.started_at.localeCompare(a.started_at));
  const totalMin = Math.round(calls.reduce((s, c) => s + durationSec(c), 0) / 60);
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title" onClick={(e) => e.stopPropagation()}>
        <header className="drawer-head">
          <div className="name-cell">
            <span className="avatar avatar-old avatar-lg" aria-hidden="true">{customer.name.replace(/^คุณ/, '').trim().charAt(0)}</span>
            <div>
              <h2 id="drawer-title">{customer.name}</h2>
              <span className="muted">{customer.company || 'ไม่ระบุบริษัท'}</span>
            </div>
          </div>
          <button type="button" className="icon-btn" aria-label="ปิด" onClick={onClose} autoFocus><XIcon /></button>
        </header>

        <div className="drawer-body">
          <div className="drawer-facts">
            <div><span>เบอร์โทร</span><strong className="num">{formatPhone(customer.phone)}</strong></div>
            <div><span>สายทั้งหมด</span><strong>{calls.length} สาย</strong></div>
            <div><span>เวลาคุยรวม</span><strong>{totalMin} นาที</strong></div>
            <div><span>เพิ่มเข้าระบบ</span><strong>{formatDate(customer.created_at)}</strong></div>
          </div>
          {customer.note && <p className="summary">{customer.note}</p>}

          <span className="section-label">ประวัติการโทร</span>
          {sorted.length === 0 ? (
            <p className="empty">ยังไม่เคยโทรเข้ามา</p>
          ) : (
            <ol className="history">
              {sorted.map((c) => (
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
                </li>
              ))}
            </ol>
          )}
        </div>

        <footer className="drawer-foot">
          <button type="button" className="btn btn-outline" onClick={() => onEdit(customer)}><EditIcon />แก้ไขข้อมูล</button>
          <a className="btn btn-dark" href={`tel:${customer.phone}`}><PhoneIcon />โทรหาลูกค้า</a>
        </footer>
      </aside>
    </div>
  );
}
