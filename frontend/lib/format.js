export function durationSec(call) {
  if (!call.ended_at) return 0;
  return Math.max(0, Math.round((new Date(call.ended_at) - new Date(call.started_at)) / 1000));
}

export function formatDuration(sec) {
  const m = Math.floor(sec / 60);
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s} นาที`;
}

export function formatTime(iso, timeZone) {
  return new Date(iso).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone });
}

export function formatDate(iso, timeZone) {
  return new Date(iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone });
}

export function formatLongToday() {
  return new Date().toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

export function isToday(iso) {
  return new Date(iso).toDateString() === new Date().toDateString();
}

export const BANGKOK_TIME_ZONE = 'Asia/Bangkok';
const bangkokDate = new Intl.DateTimeFormat('sv-SE', { timeZone: BANGKOK_TIME_ZONE });

export function bangkokDay(timestamp = Date.now()) {
  return bangkokDate.format(timestamp);
}

export function bangkokStart(day) {
  return new Date(`${day}T00:00:00+07:00`).toISOString();
}

// ชื่อที่ใช้แสดง: จากรายชื่อลูกค้า ถ้าไม่มีใช้จากข้อมูลที่บอทเก็บได้
export function callerName(call, customer) {
  return customer?.name || call.caller_name || 'ไม่ทราบชื่อ';
}

export function callerCompany(call, customer) {
  return customer?.company || call.caller_company || (call.caller_name ? '' : 'ลูกค้าใหม่ ยังไม่ทราบชื่อ');
}

export const ENQUIRY_FIELDS = [
  ['name', 'ชื่อ'],
  ['company', 'บริษัท'],
  ['stone_type', 'ชนิดหิน'],
  ['size', 'ขนาด'],
  ['quantity', 'จำนวน'],
  ['delivery_location', 'สถานที่ส่ง'],
];

export function enquiryComplete(call) {
  return ENQUIRY_FIELDS.every(([k]) => call.enquiry?.[k]);
}

export function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'สวัสดีตอนเช้า';
  if (h < 17) return 'สวัสดีตอนบ่าย';
  return 'สวัสดีตอนเย็น';
}

// สายที่ส่งเข้า LINE ไม่สำเร็จ
export function needsFollowUp(call) {
  return call.stage === 'failed';
}

// ขั้นตอนของแต่ละสาย: รับสาย → ถอดความ → สรุป → ส่ง LINE
export const STAGES = [
  ['received', 'รับสาย'],
  ['transcribed', 'ถอดความ'],
  ['summarized', 'สรุป'],
  ['sent', 'ส่ง LINE'],
];

export function stageIndex(stage) {
  if (stage === 'failed') return 3;
  return Math.max(0, STAGES.findIndex(([k]) => k === stage));
}

export const LINE_TEXT_LIMIT = 5000;

export function initialOf(name) {
  return (name || '?').replace(/^คุณ/, '').trim().charAt(0) || '?';
}

// แพ็กเกจนาทีของลูกค้า (Growth 4,000 บาท / 1,000 นาที ตามหน้าแพ็กเกจในเว็บ)
export const MONTHLY_MINUTES = 1000;

// นาทีที่ใช้ในเดือนนี้ (เวลาไทย) นับเฉพาะสายที่วางแล้ว
export function monthMinutesUsed(calls, now = Date.now()) {
  const month = bangkokDay(now).slice(0, 7);
  const seconds = calls
    .filter((call) => call.started_at && bangkokDay(Date.parse(call.started_at)).startsWith(month))
    .reduce((total, call) => total + durationSec(call), 0);
  return Math.ceil(seconds / 60);
}

// ---------- ค่าที่ตั้งในหน้าตั้งค่า (เก็บในเบราว์เซอร์) ----------
export const SETTINGS_STORAGE_KEY = 'nong-hinon-settings';
export const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const DAY_LABELS = { mon: 'จันทร์', tue: 'อังคาร', wed: 'พุธ', thu: 'พฤหัสบดี', fri: 'ศุกร์', sat: 'เสาร์', sun: 'อาทิตย์' };
export const DEFAULT_SCHEDULE = Object.fromEntries(DAY_KEYS.map((d, i) => [d, { on: i >= 1 && i <= 5, open: '09:00', close: '17:00' }]));
export const DEFAULT_LOW_MINUTES = 100;

function readSettings() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

export function loadSchedule() {
  const saved = readSettings().schedule;
  return saved ? { ...DEFAULT_SCHEDULE, ...saved } : DEFAULT_SCHEDULE;
}

export function loadLowMinutes() {
  const value = Number(readSettings().lowMinutes);
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_LOW_MINUTES;
}

export function saveLocalSettings(patch) {
  localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ ...readSettings(), ...patch }));
  window.dispatchEvent(new Event('nong-hinon-settings'));
}

// โควตาข้อความ LINE ของลูกค้า (ตัวอย่างสำหรับเดโม ของจริงดึงจาก LINE API: GET /v2/bot/message/quota และ /quota/consumption)
export const DEMO_LINE_QUOTA = { plan: 'แพ็กเกจฟรี', limit: 300, used: 300, groupMembers: 6 };
