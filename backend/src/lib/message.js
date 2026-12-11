import { formatPhone } from './phone.js';

// ข้อความตัวอักษรของ LINE ยาวได้ไม่เกิน 5,000 ตัวอักษร (นับแบบ UTF-16 เหมือน String.length ของ JS)
export const LINE_TEXT_LIMIT = 5000;

const TH_TIME = { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false };

function header(call, lang, includePhone) {
  const time = new Date(call.started_at).toLocaleTimeString('en-GB', TH_TIME);
  const type = lang === 'en'
    ? (call.customer_type === 'new' ? 'New customer' : 'Existing customer')
    : (call.customer_type === 'new' ? 'ลูกค้าใหม่' : 'ลูกค้าเก่า');
  const parts = [lang === 'en' ? `Call ${time}` : `สายเข้า ${time}`, type];
  if (includePhone && call.caller_phone) parts.push(formatPhone(call.caller_phone));
  if (call.caller_name) parts.push(call.caller_name);
  if (call.topic && lang !== 'en') parts.push(call.topic);
  return parts.join(' · ');
}

export function truncate(text, limit = LINE_TEXT_LIMIT) {
  if (text.length <= limit) return text;
  let cut = text.slice(0, limit - 1);
  // อย่าตัดกลาง surrogate pair (อีโมจิ)
  if (/[\uD800-\uDBFF]$/.test(cut)) cut = cut.slice(0, -1);
  return cut + '…';
}

// รายละเอียดที่ลูกค้ายืนยัน แยกเป็นบรรทัด ฝ่ายขายอ่านแล้วทำใบเสนอราคาได้ทันที
const DETAIL_FIELDS = [
  ['name', 'ชื่อ', 'Name'],
  ['company', 'บริษัท', 'Company'],
  ['stone_type', 'ชนิดหิน', 'Stone'],
  ['size', 'ขนาด', 'Size'],
  ['quantity', 'จำนวน', 'Quantity'],
  ['delivery_location', 'ส่งที่', 'Deliver to'],
];

function details(call, lang) {
  // ลูกค้าเก่าไม่ถูกถามชื่อ/บริษัทซ้ำ จึงเติมจากข้อมูลลูกค้าที่บันทึกไว้
  const enquiry = { name: call.caller_name, company: call.caller_company, ...(call.enquiry || {}) };
  return DETAIL_FIELDS
    .filter(([key]) => typeof enquiry[key] === 'string' && enquiry[key].trim())
    .map(([key, th, en]) => `${lang === 'th' ? th : lang === 'en' ? en : `${th} (${en})`}: ${enquiry[key].trim()}`)
    .join('\n');
}

// สร้างข้อความสรุปที่จะส่งเข้า LINE ตามภาษาที่ตั้งไว้: 'th' | 'en' | 'both'
// includeDetails: ใส่รายละเอียดเป็นข้อ ๆ (ชื่อ ชนิดหิน ขนาด จำนวน ที่ส่ง) ไว้ใต้หัวข้อความ
export function buildSummaryText(call, { lang = 'both', includePhone = true, includeDetails = true } = {}) {
  const block = (blockLang, summary, detailLang) => {
    if (!summary) return '';
    const list = includeDetails && detailLang ? details(call, detailLang) : '';
    return [header(call, blockLang, includePhone), list, summary].filter(Boolean).join('\n');
  };
  let text;
  if (lang === 'th') text = block('th', call.summary, 'th') || block('en', call.summary_en, 'en');
  else if (lang === 'en') text = block('en', call.summary_en, 'en') || block('th', call.summary, 'th');
  else {
    // 2 ภาษา: รายละเอียดใส่ครั้งเดียวใต้หัวภาษาไทย ป้ายมีภาษาอังกฤษกำกับ
    const th = block('th', call.summary, 'both');
    text = [th, block('en', call.summary_en, th ? null : 'en')].filter(Boolean).join('\n\n');
  }
  return truncate(text);
}
