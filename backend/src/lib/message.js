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

// สร้างข้อความสรุปที่จะส่งเข้า LINE ตามภาษาที่ตั้งไว้: 'th' | 'en' | 'both'
// สรุปเป็นข้อความอิสระ ไม่ใช้ template ช่องตายตัว
export function buildSummaryText(call, { lang = 'both', includePhone = true } = {}) {
  const th = call.summary ? `${header(call, 'th', includePhone)}\n${call.summary}` : '';
  const en = call.summary_en ? `${header(call, 'en', includePhone)}\n${call.summary_en}` : '';
  let text;
  if (lang === 'th') text = th || en;
  else if (lang === 'en') text = en || th;
  else text = [th, en].filter(Boolean).join('\n\n');
  return truncate(text);
}
