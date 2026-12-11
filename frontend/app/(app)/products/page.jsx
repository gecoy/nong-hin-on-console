'use client';

import { useEffect, useState } from 'react';
import { SearchIcon, XIcon } from '@/components/Icons.jsx';
import { isDemoMode } from '@/lib/supabase.js';
import { readDemoValue, staffRequest } from '@/lib/staff.js';
import { mockProducts } from '@/lib/mock.js';

const PRODUCTS_KEY = 'nong-hinon-demo-products';
const CATEGORIES_KEY = 'nong-hinon-demo-product-categories';
const DEFAULT_PRODUCT = { name: '', category: '', description: '', questionText: '' };
const normalize = (value) => value.trim().normalize('NFC').toLocaleLowerCase('th');
const sortThai = (a, b) => a.localeCompare(b, 'th');

export default function ProductsPage() {
  const [products, setProducts] = useState(null);
  const [savedCategories, setSavedCategories] = useState([]);
  const [tab, setTab] = useState('products');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [draft, setDraft] = useState(null);
  const [pending, setPending] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [closing, setClosing] = useState(false);
  const inCategories = tab === 'categories';

  useEffect(() => {
    if (isDemoMode) {
      setProducts(readDemoValue(PRODUCTS_KEY, mockProducts));
      setSavedCategories(readDemoValue(CATEGORIES_KEY, []));
      return;
    }
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([staffRequest('/api/products', options), staffRequest('/api/product-categories', options)])
      .then(([items, categories]) => { setProducts(items); setSavedCategories(categories); })
      .catch((err) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, []);

  const categoryNames = new Map(savedCategories.map((name) => [normalize(name), name]));
  for (const item of products ?? []) {
    const key = normalize(item.category);
    if (!categoryNames.has(key)) categoryNames.set(key, item.category);
  }
  const categories = [...categoryNames.values()].sort(sortThai);
  const visible = (products ?? []).filter((item) =>
    (!category || normalize(item.category) === normalize(category))
    && (!status || item.enabled === (status === 'enabled'))
    && normalize(item.name).includes(normalize(query)),
  );

  function open(item = null) {
    setNotice('');
    setError('');
    setDraft(inCategories
      ? { name: '' }
      : item
        ? { ...item, category: categoryNames.get(normalize(item.category)), questionText: (item.questions ?? []).join('\n') }
        : { ...DEFAULT_PRODUCT });
  }

  function close() {
    if (closing) return;
    const finish = () => { setDraft(null); setClosing(false); setError(''); };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return finish();
    setClosing(true);
    setTimeout(finish, 160);
  }

  function replaceProduct(item) {
    const list = [...products.filter((current) => current.id !== item.id), item].sort((a, b) => sortThai(a.name, b.name));
    if (isDemoMode) localStorage.setItem(PRODUCTS_KEY, JSON.stringify(list));
    setProducts(list);
  }

  async function toggle(item, enabled) {
    if (pending) return;
    setPending(item.id);
    setError('');
    setNotice('');
    try {
      const next = isDemoMode ? { ...item, enabled } : await staffRequest(`/api/products/${item.id}`, { method: 'PATCH', body: { enabled } });
      replaceProduct(next);
      setNotice(`${enabled ? 'เปิด' : 'ปิด'} ${item.name} แล้ว`);
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(null);
    }
  }

  async function save(event) {
    event.preventDefault();
    if (pending || closing) return;
    setPending('form');
    setError('');
    try {
      const name = draft.name.trim();
      if (!name) throw new Error(inCategories ? 'กรุณากรอกชื่อหมวดหมู่' : 'กรุณากรอกชื่อสินค้า');
      if (inCategories) {
        if (categoryNames.has(normalize(name))) throw new Error('มีหมวดหมู่นี้แล้ว');
        const created = isDemoMode ? { name } : await staffRequest('/api/product-categories', { method: 'POST', body: { name } });
        const next = [...savedCategories, created.name];
        if (isDemoMode) localStorage.setItem(CATEGORIES_KEY, JSON.stringify(next));
        setSavedCategories(next);
        setNotice('เพิ่มหมวดหมู่แล้ว');
      } else {
        if (!draft.category) throw new Error('กรุณาเลือกหมวดหมู่');
        const questions = draft.questionText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
        if (questions.length > 8 || questions.some((line) => line.length > 200)) {
          throw new Error('ระบุคำถามได้สูงสุด 8 ข้อ ข้อละไม่เกิน 200 ตัวอักษร');
        }
        const body = { name, category: draft.category, description: draft.description.trim(), questions };
        if (!draft.id) body.enabled = true;
        const item = isDemoMode
          ? { id: draft.id || crypto.randomUUID(), enabled: draft.enabled ?? true, ...body }
          : await staffRequest(draft.id ? `/api/products/${draft.id}` : '/api/products', {
              method: draft.id ? 'PUT' : 'POST', body,
            });
        replaceProduct(item);
        setNotice('บันทึกสินค้าแล้ว');
      }
      close();
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(null);
    }
  }

  const modalTitle = inCategories ? 'เพิ่มหมวดหมู่' : draft?.id ? 'แก้ไขสินค้า' : 'เพิ่มสินค้า';

  return (
    <main className="main">
      <header className="page-header">
        <div className="page-title"><h1>สินค้า</h1><p className="muted">จัดการข้อมูลสินค้าและคำถามที่บอทใช้คุยกับลูกค้า</p></div>
        <button className="btn btn-dark" type="button" disabled={!products || Boolean(pending)} onClick={() => open()}>
          {inCategories ? 'เพิ่มหมวดหมู่' : 'เพิ่มสินค้า'}
        </button>
      </header>
      <div className="pills" role="group" aria-label="จัดการแค็ตตาล็อก">
        <button type="button" className={`pill${inCategories ? '' : ' active'}`} aria-pressed={!inCategories}
          onClick={() => { setTab('products'); setNotice(''); }}>สินค้า</button>
        <button type="button" className={`pill${inCategories ? ' active' : ''}`} aria-pressed={inCategories}
          onClick={() => { setTab('categories'); setNotice(''); }}>หมวดหมู่</button>
      </div>
      {error && !draft && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="alert alert-ok" role="status">{notice}</p>}
      {products && inCategories && (
        <section className="card" aria-label="หมวดหมู่สินค้า">
          {categories.length ? (
            <div className="scroll-x">
              <table className="table catalog-categories">
                <thead><tr><th scope="col">หมวดหมู่</th><th scope="col">จำนวนสินค้า</th></tr></thead>
                <tbody>{categories.map((name) => (
                  <tr key={name}><th scope="row">{name}</th><td>{products.filter((item) => normalize(item.category) === normalize(name)).length}</td></tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="empty">ยังไม่มีหมวดหมู่สินค้า</p>}
        </section>
      )}
      {products && !inCategories && (
        <section className="card" aria-label="รายการสินค้า">
          <div className="card-head">
            <label className="search"><SearchIcon /><input type="search" aria-label="ค้นหาชื่อสินค้า" placeholder="ค้นหาชื่อสินค้า" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
            <label className="input-group">หมวดหมู่<select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">ทั้งหมด</option>{categories.map((name) => <option key={name}>{name}</option>)}
            </select></label>
            <label className="input-group">สถานะ<select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">ทั้งหมด</option><option value="enabled">เปิด</option><option value="disabled">ปิด</option>
            </select></label>
          </div>
          {visible.length ? (
            <div className="scroll-x">
              <table className="table">
                <thead><tr><th>สินค้า</th><th>หมวดหมู่</th><th>บอทค้นหา</th><th>จัดการ</th></tr></thead>
                <tbody>{visible.map((item) => (
                  <tr key={item.id}>
                    <td><strong>{item.name}</strong>{item.description && <p className="muted small product-description">{item.description}</p>}</td>
                    <td>{item.category}</td>
                    <td>
                      <div className="product-row-status">
                        <label className="switch">
                          <input type="checkbox" role="switch" checked={item.enabled} disabled={Boolean(pending)}
                            aria-label={`เปิดให้บอทค้นหา ${item.name}`} onChange={(e) => toggle(item, e.target.checked)} />
                          <span aria-hidden="true" />
                        </label>
                        <span className="muted small">{pending === item.id ? 'กำลังบันทึก…' : item.enabled ? 'เปิด' : 'ปิด'}</span>
                      </div>
                    </td>
                    <td><button type="button" className="link-btn" disabled={Boolean(pending)} aria-label={`แก้ไข ${item.name}`} onClick={() => open(item)}>แก้ไข</button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="empty">{products.length ? 'ไม่พบสินค้าตามตัวกรอง' : 'ยังไม่มีสินค้า'}</p>}
        </section>
      )}
      {!products && !error && <p className="muted" role="status">กำลังโหลดแค็ตตาล็อก…</p>}
      {draft && (
        <div className={`modal-backdrop${closing ? ' closing' : ''}`} onClick={() => !pending && close()}>
          <form className="modal card product-modal" role="dialog" aria-modal="true" aria-labelledby="product-form-title"
            onSubmit={save} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Escape' && !pending) close(); }}>
            <div className="product-modal-head">
              <h2 id="product-form-title">{modalTitle}</h2>
              <button type="button" className="icon-btn" aria-label="ปิด" disabled={Boolean(pending)} onClick={close}><XIcon /></button>
            </div>
            <label className="input-group">{inCategories ? 'ชื่อหมวดหมู่' : 'ชื่อสินค้า'}<input required autoFocus maxLength={inCategories ? 80 : 120} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
            {!inCategories && (
              <>
                <label className="input-group">หมวดหมู่<select required value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
                  <option value="">เลือกหมวดหมู่</option>{categories.map((name) => <option key={name}>{name}</option>)}
                </select></label>
                {!categories.length && <p className="hint">เพิ่มหมวดหมู่จากแท็บหมวดหมู่ก่อนบันทึกสินค้า</p>}
                <label className="input-group">รายละเอียดที่บอทใช้ตอบลูกค้า<textarea rows={3} maxLength={2000} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></label>
                <label className="input-group">
                  คำถามที่บอทควรถามเกี่ยวกับสินค้านี้
                  <textarea rows={4} maxLength={1607} value={draft.questionText} aria-describedby="product-questions-hint"
                    placeholder={'หน้างานเตรียมพื้นที่ไว้แล้วหรือยังคะ?\nต้องการรับสินค้าภายในวันไหนคะ?'} onChange={(e) => setDraft({ ...draft, questionText: e.target.value })} />
                  <span id="product-questions-hint" className="hint">หนึ่งข้อต่อบรรทัด สูงสุด 8 ข้อ บอทจะข้ามคำถามที่ลูกค้าตอบแล้ว</span>
                </label>
              </>
            )}
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="modal-actions">
              <button type="button" className="btn btn-outline" disabled={Boolean(pending)} onClick={close}>ยกเลิก</button>
              <button className="btn btn-dark" disabled={Boolean(pending) || closing} type="submit">{pending ? 'กำลังบันทึก…' : 'บันทึก'}</button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
