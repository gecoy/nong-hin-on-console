import { normalizePhone } from './phone.js';

// อ่าน CSV แบบง่าย รองรับเครื่องหมายคำพูดและจุลภาคในช่อง
function parseRows(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const HEADERS = {
  name: ['ชื่อ', 'name'],
  company: ['บริษัท', 'company'],
  phone: ['เบอร์โทร', 'เบอร์', 'phone', 'tel'],
  note: ['หมายเหตุ', 'note'],
};

// คืนค่า { customers: [...], skipped: number }
export function parseCustomersCsv(text) {
  const rows = parseRows(text.replace(/^﻿/, ''));
  if (rows.length < 2) return { customers: [], skipped: 0 };
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = {};
  for (const [key, names] of Object.entries(HEADERS)) {
    col[key] = head.findIndex((h) => names.includes(h));
  }
  if (col.name < 0 || col.phone < 0) {
    throw new Error('ไม่พบคอลัมน์ "ชื่อ" หรือ "เบอร์โทร" ในแถวแรกของไฟล์');
  }
  const byPhone = new Map();
  let skipped = 0;
  for (const r of rows.slice(1)) {
    const phone = normalizePhone(r[col.phone]);
    const name = (r[col.name] || '').trim();
    if (!phone || !name) { skipped++; continue; }
    byPhone.set(phone, {
      phone,
      name,
      company: col.company >= 0 ? (r[col.company] || '').trim() : '',
      note: col.note >= 0 ? (r[col.note] || '').trim() : '',
    });
  }
  return { customers: [...byPhone.values()], skipped };
}
