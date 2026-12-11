'use client';

import { useEffect, useState } from 'react';
import { SearchIcon, XIcon } from '@/components/Icons.jsx';
import { isDemoMode } from '@/lib/supabase.js';
import { readDemoValue, staffRequest } from '@/lib/staff.js';
import { mockProducts } from '@/lib/mock.js';
import { useData } from '@/lib/store.jsx';
import { bangkokDay } from '@/lib/format.js';

const PRODUCTS_KEY = 'nong-hinon-demo-products';
const CATEGORIES_KEY = 'nong-hinon-demo-product-categories';
const DEFAULT_PRODUCT = { name: '', category: '', description: '', questionText: '' };
const STATUS_FILTERS = [['', 'ทั้งหมด'], ['enabled', 'เปิดขาย'], ['disabled', 'งดขาย']];
const normalize = (value) => value.trim().normalize('NFC').toLocaleLowerCase('th');
const sortThai = (a, b) => a.localeCompare(b, 'th');
const OVERVIEW = '__overview__';
// ชนิดหินที่ลูกค้าพูด ("แกรนิตดำ ขัดเงา") เทียบกับชื่อสินค้า ("แกรนิตดำ Absolute Black") ด้วยคำแรกของชื่อ
const firstWord = (value) => normalize(value || '').split(/\s+/)[0].replace(/^หิน(?=.)/, '');
function mentions(stoneType, productName) {
  const said = normalize(stoneType || '').replace(/^หิน(?=.)/, '');
  const name = normalize(productName || '');
  if (!said || !name) return false;
  return said.includes(name) || name.includes(said) || said.includes(firstWord(name)) || firstWord(said) === firstWord(name);
}

export default function ProductsPage() {
  const [products, setProducts] = useState(null);
  const [savedCategories, setSavedCategories] = useState([]);
  const [tab, setTab] = useState(OVERVIEW);
  const { calls } = useData();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [draft, setDraft] = useState(null);
  const [pending, setPending] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [closing, setClosing] = useState(false);
  const inOverview = tab === OVERVIEW;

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
  const inCategory = (name) => (products ?? []).filter((item) => normalize(item.category) === normalize(name));
  const activeCategory = inOverview ? '' : (categoryNames.get(normalize(tab)) || '');
  const scope = activeCategory ? inCategory(activeCategory) : (products ?? []);
  const statusCount = (key) => scope.filter((item) => !key || item.enabled === (key === 'enabled')).length;
  const visible = scope.filter((item) =>
    (!status || item.enabled === (status === 'enabled'))
    && normalize(`${item.name} ${item.description}`).includes(normalize(query)),
  );
  // สายเดือนนี้ที่ลูกค้าถามถึงสินค้าแต่ละชิ้น
  const month = bangkokDay().slice(0, 7);
  const monthStones = calls
    .filter((call) => call.enquiry?.stone_type && call.started_at && bangkokDay(Date.parse(call.started_at)).startsWith(month))
    .map((call) => call.enquiry.stone_type);
  const askedFor = (item) => monthStones.filter((stone) => mentions(stone, item.name)).length;
  const askedInCategory = (name) => monthStones.filter((stone) => inCategory(name).some((item) => mentions(stone, item.name))).length;
  const askedTotal = monthStones.filter((stone) => (products ?? []).some((item) => mentions(stone, item.name))).length;
  const onSale = (products ?? []).filter((item) => item.enabled).length;

  function switchTab(next) {
    setTab(next);
    setStatus('');
    setQuery('');
    setNotice('');
    setError('');
  }

  function openCategory(name = null) {
    setNotice('');
    setError('');
    setDraft(name ? { kind: 'category', from: name, name, back: true } : { kind: 'category', name: '', back: draft?.kind === 'manage' });
  }

  function open(item = null) {
    setNotice('');
    setError('');
    setDraft(item
      ? { kind: 'product', ...item, category: categoryNames.get(normalize(item.category)), questionText: (item.questions ?? []).join('\n') }
      : { kind: 'product', ...DEFAULT_PRODUCT, category: activeCategory || '' });
  }

  function close() {
    if (closing) return;
    const finish = () => { setDraft(null); setClosing(false); setError(''); };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return finish();
    setClosing(true);
    setTimeout(finish, 160);
  }

  function storeProducts(list) {
    const sorted = [...list].sort((a, b) => sortThai(a.name, b.name));
    if (isDemoMode) localStorage.setItem(PRODUCTS_KEY, JSON.stringify(sorted));
    setProducts(sorted);
  }

  function storeCategories(list) {
    if (isDemoMode) localStorage.setItem(CATEGORIES_KEY, JSON.stringify(list));
    setSavedCategories(list);
  }

  const replaceProduct = (item) => storeProducts([...products.filter((current) => current.id !== item.id), item]);

  async function toggle(item, enabled) {
    if (pending) return;
    setPending(item.id);
    setError('');
    setNotice('');
    try {
      const next = isDemoMode ? { ...item, enabled } : await staffRequest(`/api/products/${item.id}`, { method: 'PATCH', body: { enabled } });
      replaceProduct(next);
      setNotice(enabled ? `เปิดขาย ${item.name} แล้ว บอทแนะนำได้` : `งดขาย ${item.name} แล้ว บอทจะไม่แนะนำ`);
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(null);
    }
  }

  async function removeCategory(name) {
    if (pending) return;
    if (!window.confirm(`ลบหมวดหมู่ "${name}" ใช่ไหม`)) return;
    setPending(`category:${name}`);
    setError('');
    setNotice('');
    try {
      if (!isDemoMode) await staffRequest(`/api/product-categories?name=${encodeURIComponent(name)}`, { method: 'DELETE' });
      storeCategories(savedCategories.filter((item) => normalize(item) !== normalize(name)));
      if (normalize(tab) === normalize(name)) setTab(OVERVIEW);
      setNotice(`ลบหมวดหมู่ ${name} แล้ว`);
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(null);
    }
  }

  async function saveCategory(name) {
    if (draft.from) {
      if (normalize(name) !== normalize(draft.from) && categoryNames.has(normalize(name))) throw new Error('มีหมวดหมู่นี้แล้ว');
      if (!isDemoMode) await staffRequest('/api/product-categories', { method: 'PUT', body: { from: draft.from, to: name } });
      storeProducts(products.map((item) => (normalize(item.category) === normalize(draft.from) ? { ...item, category: name } : item)));
      storeCategories([...savedCategories.filter((item) => normalize(item) !== normalize(draft.from)), name]);
      if (normalize(tab) === normalize(draft.from)) setTab(name);
      setNotice(`เปลี่ยนชื่อหมวดหมู่เป็น ${name} แล้ว`);
      return;
    }
    if (categoryNames.has(normalize(name))) throw new Error('มีหมวดหมู่นี้แล้ว');
    const created = isDemoMode ? { name } : await staffRequest('/api/product-categories', { method: 'POST', body: { name } });
    storeCategories([...savedCategories, created.name]);
    setNotice(`เพิ่มหมวดหมู่ ${created.name} แล้ว`);
  }

  async function saveProduct(name) {
    if (!draft.category) throw new Error('กรุณาเลือกหมวดหมู่');
    const questions = draft.questionText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (questions.length > 8 || questions.some((line) => line.length > 200)) {
      throw new Error('ใส่คำถามได้สูงสุด 8 ข้อ ข้อละไม่เกิน 200 ตัวอักษร');
    }
    const body = { name, category: draft.category, description: draft.description.trim(), questions };
    if (!draft.id) body.enabled = true;
    const item = isDemoMode
      ? { id: draft.id || crypto.randomUUID(), enabled: draft.enabled ?? true, ...body }
      : await staffRequest(draft.id ? `/api/products/${draft.id}` : '/api/products', { method: draft.id ? 'PUT' : 'POST', body });
    replaceProduct(item);
    setNotice(`บันทึก ${item.name} แล้ว`);
  }

  async function save(event) {
    event.preventDefault();
    if (pending || closing) return;
    setPending('form');
    setError('');
    try {
      const name = (draft.name || '').trim();
      if (!name) throw new Error(draft.kind === 'category' ? 'กรุณากรอกชื่อหมวดหมู่' : 'กรุณากรอกชื่อสินค้า');
      if (draft.kind === 'category') await saveCategory(name);
      else await saveProduct(name);
      if (draft.back) setDraft({ kind: 'manage' });
      else close();
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(null);
    }
  }

  const modalTitle = draft?.kind === 'category'
    ? (draft.from ? 'เปลี่ยนชื่อหมวดหมู่' : 'เพิ่มหมวดหมู่')
    : (draft?.id ? 'แก้ไขสินค้า' : 'เพิ่มสินค้า');
  const questionCount = draft?.kind === 'product' ? draft.questionText.split(/\r?\n/).filter((line) => line.trim()).length : 0;

  return (
    <main className="main">
      <header className="page-header">
        <div className="page-title">
          <h1>สินค้า</h1>
          <p className="muted">สินค้าที่น้องหินอ่อนใช้แนะนำลูกค้า สินค้าที่งดขาย บอทจะไม่แนะนำ</p>
        </div>
        <div className="catalog-actions">
          <button className="btn btn-outline" type="button" disabled={!products || Boolean(pending)} onClick={() => { setNotice(''); setError(''); setDraft({ kind: 'manage' }); }}>จัดการหมวดหมู่</button>
          <button className="btn btn-dark" type="button" disabled={!products || Boolean(pending)} onClick={() => open()}>+ เพิ่มสินค้า</button>
        </div>
      </header>

      <nav className="catalog-tabs" role="tablist" aria-label="หมวดหมู่สินค้า">
        <button type="button" role="tab" aria-selected={inOverview} className={'catalog-tab' + (inOverview ? ' active' : '')} onClick={() => switchTab(OVERVIEW)}>ทั้งหมด<span className="catalog-tab-count">{products?.length ?? 0}</span></button>
        {categories.map((name) => {
          const active = normalize(tab) === normalize(name);
          return (
            <button key={name} type="button" role="tab" aria-selected={active} className={'catalog-tab' + (active ? ' active' : '')} onClick={() => switchTab(name)}>
              {name}<span className="catalog-tab-count">{inCategory(name).length}</span>
            </button>
          );
        })}
      </nav>

      {error && !draft && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="alert alert-ok" role="status">{notice}</p>}

      {products && (
        <>
          <div className="catalog-stats">
            <div className="card catalog-stat"><span>สินค้า</span><strong>{scope.length}</strong><small>{inOverview ? `ใน ${categories.length} หมวดหมู่` : 'ในหมวดนี้'}</small></div>
            <div className="card catalog-stat"><span>เปิดขาย</span><strong>{statusCount('enabled')}</strong><small>{scope.length ? `${Math.round((statusCount('enabled') / scope.length) * 100)}% บอทแนะนำได้` : 'ยังไม่มีสินค้า'}</small></div>
            <div className="card catalog-stat"><span>งดขาย</span><strong>{statusCount('disabled')}</strong><small>บอทจะไม่แนะนำ</small></div>
            <div className="card catalog-stat"><span>ลูกค้าถามถึง เดือนนี้</span><strong>{inOverview ? askedTotal : askedInCategory(activeCategory)}</strong><small>นับจากชนิดหินที่ลูกค้าแจ้งในสาย</small></div>
          </div>
        </>
      )}

      {products && (
        <section className="card catalog-card" aria-label="รายการสินค้า">
          <div className="catalog-toolbar">
            <label className="search catalog-search">
              <SearchIcon />
              <input type="search" aria-label="ค้นหาสินค้า" placeholder={inOverview ? 'ค้นหาสินค้าทุกหมวด' : `ค้นหาใน${activeCategory}`} value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <div className="pills" role="group" aria-label="กรองตามสถานะ">
              {STATUS_FILTERS.map(([key, label]) => (
                <button key={key || 'all'} type="button" className={'pill' + (status === key ? ' active' : '')} aria-pressed={status === key} onClick={() => setStatus(key)}>
                  {label}<span className="count">{statusCount(key)}</span>
                </button>
              ))}
            </div>
          </div>
          {visible.length ? (
            <ul className="product-list">
              {visible.map((item) => {
                const questions = item.questions?.length ?? 0;
                const asked = askedFor(item);
                return (
                  <li key={item.id} className={'product-item' + (item.enabled ? '' : ' off')}>
                    <button type="button" className="product-main" onClick={() => open(item)} disabled={Boolean(pending)} aria-label={`แก้ไข ${item.name}`}>
                      <div className="product-title">
                        <strong>{item.name}</strong>
                        {inOverview && <span className="chip">{item.category}</span>}
                        {!item.enabled && <span className="chip chip-off">งดขาย</span>}
                      </div>
                      {item.description && <p className="product-description">{item.description}</p>}
                      <span className="product-meta">
                        <span className={questions ? 'has' : ''}>{questions ? `บอทถามต่อ ${questions} ข้อ` : 'ยังไม่มีคำถามต่อ'}</span>
                        <span>ลูกค้าถามถึง {asked} สายเดือนนี้</span>
                      </span>
                    </button>
                    <label className="product-toggle">
                      <span className="switch">
                        <input type="checkbox" role="switch" checked={item.enabled} disabled={Boolean(pending)}
                          aria-label={`เปิดขาย ${item.name}`} onChange={(e) => toggle(item, e.target.checked)} />
                        <span aria-hidden="true" />
                      </span>
                      <span className="product-toggle-text">{pending === item.id ? 'กำลังบันทึก…' : item.enabled ? 'เปิดขาย' : 'งดขาย'}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="catalog-empty">
              <p>{scope.length ? 'ไม่พบสินค้าตามตัวกรองนี้' : 'หมวดนี้ยังไม่มีสินค้า'}</p>
              {scope.length
                ? <button type="button" className="link-btn" onClick={() => { setQuery(''); setStatus(''); }}>ล้างตัวกรอง</button>
                : <button type="button" className="btn btn-dark btn-sm" onClick={() => open()}>+ เพิ่มสินค้าในหมวดนี้</button>}
            </div>
          )}
        </section>
      )}


      {!products && !error && (
        <section className="card catalog-card" aria-busy="true">
          {[0, 1, 2, 3].map((i) => <div key={i} className="product-skeleton" />)}
          <span className="sr-only" role="status">กำลังโหลดสินค้า…</span>
        </section>
      )}

      {draft?.kind === 'manage' && (
        <div className={`modal-backdrop${closing ? ' closing' : ''}`} onClick={() => !pending && close()}>
          <section className="modal card manage-modal" role="dialog" aria-modal="true" aria-labelledby="manage-title" onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => { if (e.key === 'Escape' && !pending) close(); }}>
            <div className="product-modal-head">
              <h2 id="manage-title">จัดการหมวดหมู่</h2>
              <button type="button" className="icon-btn" aria-label="ปิด" onClick={close}><XIcon /></button>
            </div>
            {error && <p className="form-error" role="alert">{error}</p>}
          {categories.length ? (
              <div className="scroll-x">
                <table className="table category-table">
                  <thead><tr><th scope="col">หมวดหมู่</th><th scope="col">สินค้า</th><th scope="col">เปิดขาย</th><th scope="col" className="col-rate">สัดส่วนเปิดขาย</th><th scope="col">ลูกค้าถามถึง</th><th scope="col"><span className="sr-only">จัดการ</span></th></tr></thead>
                  <tbody>{categories.map((name) => {
                    const items = inCategory(name);
                    const on = items.filter((item) => item.enabled).length;
                    const rate = items.length ? Math.round((on / items.length) * 100) : 0;
                    return (
                      <tr key={name}>
                        <th scope="row"><button type="button" className="category-link" onClick={() => { switchTab(name); close(); }}>{name}</button></th>
                        <td>{items.length}</td>
                        <td>{on}</td>
                        <td className="col-rate"><span className="rate"><span className="rate-bar"><span style={{ width: `${rate}%` }} /></span>{items.length ? `${rate}%` : '–'}</span></td>
                        <td>{askedInCategory(name)} สาย</td>
                        <td className="category-actions">
                          <button type="button" className="btn btn-outline btn-sm" disabled={Boolean(pending)} onClick={() => openCategory(name)}>เปลี่ยนชื่อ</button>
                          <button type="button" className="btn btn-outline btn-sm btn-danger-soft" disabled={Boolean(pending) || items.length > 0}
                            title={items.length ? 'ย้ายสินค้าออกจากหมวดนี้ก่อน จึงจะลบได้' : undefined} onClick={() => removeCategory(name)}>ลบ</button>
                        </td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              </div>
            ) : (
              <div className="catalog-empty">
                <p>ยังไม่มีหมวดหมู่</p>
                <button type="button" className="btn btn-dark btn-sm" onClick={() => openCategory()}>+ เพิ่มหมวดหมู่แรก</button>
              </div>
            )}
            <p className="hint">ลบได้เฉพาะหมวดที่ไม่มีสินค้า · เปลี่ยนชื่อแล้วสินค้าในหมวดย้ายตามให้อัตโนมัติ</p>
            <div className="modal-actions">
              <button type="button" className="btn btn-outline" onClick={close}>ปิด</button>
              <button type="button" className="btn btn-dark" disabled={Boolean(pending)} onClick={() => openCategory()}>+ เพิ่มหมวดหมู่</button>
            </div>
          </section>
        </div>
      )}

      {draft && draft.kind !== 'manage' && (
        <div className={`modal-backdrop${closing ? ' closing' : ''}`} onClick={() => !pending && close()}>
          <form className="modal card product-modal" role="dialog" aria-modal="true" aria-labelledby="product-form-title"
            onSubmit={save} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Escape' && !pending) close(); }}>
            <div className="product-modal-head">
              <h2 id="product-form-title">{modalTitle}</h2>
              <button type="button" className="icon-btn" aria-label="ปิด" disabled={Boolean(pending)} onClick={close}><XIcon /></button>
            </div>
            <label className="input-group">{draft.kind === 'category' ? 'ชื่อหมวดหมู่' : 'ชื่อสินค้า'}
              <input required autoFocus maxLength={draft.kind === 'category' ? 80 : 120} value={draft.name}
                placeholder={draft.kind === 'category' ? 'เช่น หินแกรนิต' : 'เช่น แกรนิตดำ Absolute Black'} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </label>
            {draft.kind === 'category' && draft.from && inCategory(draft.from).length > 0 && (
              <p className="hint">สินค้า {inCategory(draft.from).length} ชิ้นในหมวดนี้จะย้ายไปชื่อใหม่ด้วย</p>
            )}
            {draft.kind === 'product' && (
              <>
                <label className="input-group">หมวดหมู่
                  <select required value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
                    <option value="">เลือกหมวดหมู่</option>{categories.map((name) => <option key={name} value={name}>{name}</option>)}
                  </select>
                </label>
                {!categories.length && <p className="hint">ยังไม่มีหมวดหมู่ เพิ่มได้ที่แท็บหมวดหมู่</p>}
                <label className="input-group">รายละเอียดที่บอทใช้ตอบลูกค้า
                  <textarea rows={3} maxLength={2000} value={draft.description} placeholder="สี ผิว ขนาดแผ่น งานที่เหมาะ (ไม่ต้องใส่ราคา บอทไม่บอกราคา)"
                    onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
                </label>
                <label className="input-group">
                  <span className="label-row">คำถามที่บอทถามต่อเมื่อลูกค้าสนใจสินค้านี้<span className="hint">{questionCount}/8 ข้อ</span></span>
                  <textarea rows={4} maxLength={1607} value={draft.questionText} aria-describedby="product-questions-hint"
                    placeholder={'หน้างานเตรียมพื้นที่ไว้แล้วหรือยังคะ\nต้องการรับสินค้าภายในวันไหนคะ'} onChange={(e) => setDraft({ ...draft, questionText: e.target.value })} />
                  <span id="product-questions-hint" className="hint">บรรทัดละ 1 ข้อ บอทถามทีละข้อ และข้ามข้อที่ลูกค้าตอบไปแล้ว</span>
                </label>
              </>
            )}
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="modal-actions">
              <button type="button" className="btn btn-outline" disabled={Boolean(pending)} onClick={() => (draft.back ? setDraft({ kind: 'manage' }) : close())}>ยกเลิก</button>
              <button className="btn btn-dark" disabled={Boolean(pending) || closing} type="submit">{pending ? 'กำลังบันทึก…' : 'บันทึก'}</button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
