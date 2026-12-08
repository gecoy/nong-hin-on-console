// แปลงเบอร์ไทยทุกรูปแบบให้เป็น +66xxxxxxxxx (ต้องตรงกับ frontend/lib/phone.js)
// 099-117-3238, 0991173238, +66 99 117 3238, 66991173238 -> +66991173238
export function normalizePhone(raw) {
  if (!raw) return '';
  let digits = String(raw).replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('66')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = digits.slice(1);
  return digits ? `+66${digits}` : '';
}

// +66991173238 -> 099-117-3238
export function formatPhone(e164) {
  if (!e164) return '';
  const local = '0' + String(e164).replace(/^\+66/, '');
  if (local.length === 10) return `${local.slice(0, 3)}-${local.slice(3, 6)}-${local.slice(6)}`;
  if (local.length === 9) return `${local.slice(0, 2)}-${local.slice(2, 5)}-${local.slice(5)}`;
  return local;
}
