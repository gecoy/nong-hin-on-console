'use client';

import { useEffect, useMemo, useState } from 'react';
import { SearchIcon, XIcon } from '@/components/Icons.jsx';
import { bangkokDay } from '@/lib/format.js';
import { useData } from '@/lib/store.jsx';
import { isDemoMode } from '@/lib/supabase.js';
import { readDemoValue, staffRequest } from '@/lib/staff.js';
import { mockProducts } from '@/lib/mock.js';

const DEMO_KEY = 'nong-hinon-demo-products';
const DEFAULT_PRODUCT = { name: '', category: '', description: '', enabled: true };
const normalize = (value) => value?.trim().normalize('NFC').toLocaleLowerCase('th') ?? '';
// ชนิดหินที่ลูกค้าพูด ("แกรนิตดำ ขัดเงา") จับคู่กับชื่อสินค้า ("แกรนิตดำ Absolute Black") ด้วยคำแรกของชื่อ
const firstWord = (value) => normalize(value).split(/\s+/)[0];
function mentions(stoneType, productName) {
  const said = normalize(stoneType);
  const name = normalize(productName);
  if (!said || !name) return false;
  return said.includes(name) || name.includes(said) || said.includes(firstWord(name)) || firstWord(said) === firstWord(name);
}

export default function ProductsPage() {
  const { calls } = useData();
  const [products, setProducts] = useState(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (isDemoMode) {
      setProducts(readDemoValue(DEMO_KEY, mockProducts));
      return;
    }
    const controller = new AbortController();
    staffRequest('/api/products', { signal: controller.signal })
      .then(setProducts)
      .catch((err) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, []);

  const monthStones = useMemo(() => {
    const month = bangkokDay().slice(0, 7);
    return calls
      .filter((call) => call.enquiry?.stone_type && bangkokDay(Date.parse(call.started_at)).startsWith(month))
      .map((call) => call.enquiry.stone_type);
  }, [calls]);
  const enquiryCount = (name) => monthStones.filter((stone) => mentions(stone, name)).length;
  const categories = [...new Set((products ?? []).map((item) => item.category))].sort((a, b) => a.localeCompare(b, 'th'));
  const visible = (products ?? []).filter((item) => (!category || item.category === category) && normalize(item.name).includes(normalize(query)));

  // ปิด popup แบบมีแอนิเมชันสั้น ๆ (ข้ามถ้าผู้ใช้ตั้งลดการเคลื่อนไหว)
  function close() {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const finish = () => { setDraft(null); setClosing(false); setError(''); };
    if (reduce) return finish();
    setClosing(true);
    setTimeout(finish, 160);
  }

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const body = { ...draft, name: draft.name.trim(), category: draft.category.trim(), description: draft.description.trim() };
      if (!body.name || !body.category) throw new Error('กรุณากรอกชื่อสินค้าและหมวดหมู่');
      const selected = isDemoMode ? { ...body, id: body.id || crypto.randomUUID() } : await staffRequest(
        body.id ? `/api/products/${body.id}` : '/api/products',
        { method: body.id ? 'PUT' : 'POST', body },
      );
      const next = [...products.filter((item) => item.id !== selected.id), selected].sort((a, b) => a.name.localeCompare(b.name, 'th'));
      if (isDemoMode) localStorage.setItem(DEMO_KEY, JSON.stringify(next));
      setProducts(next);
      setCategory('');
      setQuery('');
      close();
      setSaved(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="main">
      <header className="page-header">
        <div className="page-title"><h1>สินค้า</h1><p className="muted">จัดการข้อมูลสินค้าที่เปิดให้บอทค้นหา</p></div>
        <button className="btn btn-dark" type="button" disabled={!products} onClick={() => { setSaved(false); setError(''); setDraft({ ...DEFAULT_PRODUCT }); }}>เพิ่มสินค้า</button>
      </header>
      {error && !draft && <p className="form-error" role="alert">{error}</p>}
      {saved && <p className="alert alert-ok" role="status">บันทึกสินค้าแล้ว</p>}
      {products ? (
        <section className="card">
          <div className="card-head">
            <label className="search"><SearchIcon /><input type="search" aria-label="ค้นหาชื่อสินค้า" placeholder="ค้นหาชื่อสินค้า" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
            <label className="input-group">หมวดหมู่<select value={category} onChange={(e) => setCategory(e.target.value)}><option value="">ทั้งหมด</option>{categories.map((name) => <option key={name}>{name}</option>)}</select></label>
          </div>
          {visible.length ? (
            <div className="scroll-x">
              <table className="table">
                <thead><tr><th>สินค้า</th><th>หมวดหมู่</th><th>บอทค้นหา</th><th>สายที่สอบถามเดือนนี้</th><th><span className="muted">จัดการ</span></th></tr></thead>
                <tbody>{visible.map((item) => (
                  <tr key={item.id}>
                    <td><strong>{item.name}</strong>{item.description && <p className="muted small product-description">{item.description}</p>}</td>
                    <td>{item.category}</td>
                    <td><span className={'chip product-state' + (item.enabled ? ' on' : '')}>{item.enabled ? 'ค้นเจอ' : 'ซ่อนอยู่'}</span></td>
                    <td>{enquiryCount(item.name)}</td>
                    <td><button type="button" className="link-btn" aria-label={`แก้ไข ${item.name}`} onClick={() => { setSaved(false); setError(''); setDraft(item); }}>แก้ไข</button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="empty">{products.length ? 'ไม่พบสินค้าตามตัวกรอง' : 'ยังไม่มีสินค้า'}</p>}
          {visible.length > 0 && <p className="catalog-note muted small">นับจากชนิดหินที่ลูกค้าแจ้งในสาย เทียบกับชื่อสินค้า</p>}
        </section>
      ) : !error && <p className="muted" role="status">กำลังโหลดสินค้า…</p>}
      {draft && (
        <div className={'modal-backdrop' + (closing ? ' closing' : '')} onClick={() => !busy && !closing && close()}>
          <form className="modal card product-modal" role="dialog" aria-modal="true" aria-labelledby="product-form-title"
            onSubmit={save} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Escape' && !busy) close(); }}>
            <div className="product-modal-head">
              <h2 id="product-form-title">{draft.id ? 'แก้ไขสินค้า' : 'เพิ่มสินค้า'}</h2>
              <button type="button" className="icon-btn" aria-label="ปิด" disabled={busy} onClick={close}><XIcon /></button>
            </div>
            <label className="input-group">ชื่อสินค้า<input required autoFocus maxLength={120} value={draft.name} placeholder="เช่น แกรนิตดำ Absolute Black" onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
            <label className="input-group">หมวดหมู่<input required list="product-categories" maxLength={80} value={draft.category} placeholder="เช่น หินแกรนิต" onChange={(e) => setDraft({ ...draft, category: e.target.value })} /></label>
            <datalist id="product-categories">{categories.map((name) => <option key={name} value={name} />)}</datalist>
            <label className="input-group">รายละเอียดที่บอทใช้ตอบลูกค้า<textarea rows={4} maxLength={2000} value={draft.description} placeholder="สี ผิว ขนาดแผ่น งานที่เหมาะ (ไม่ต้องใส่ราคา บอทจะไม่บอกราคา)" onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></label>
            <label className="switch-row">
              <span>ให้น้องหินอ่อนค้นเจอสินค้านี้<small className="muted product-switch-note">{draft.enabled ? 'ลูกค้าถามแล้วบอทแนะนำได้' : 'ซ่อนจากบอท เช่น ของหมดชั่วคราว'}</small></span>
              <span className="switch"><input type="checkbox" checked={draft.enabled} onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })} /><span /></span>
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="modal-actions">
              <button type="button" className="btn btn-outline" disabled={busy} onClick={close}>ยกเลิก</button>
              <button className="btn btn-dark" disabled={busy} type="submit">{busy ? 'กำลังบันทึก…' : 'บันทึกสินค้า'}</button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
