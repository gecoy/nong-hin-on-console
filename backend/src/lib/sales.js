import { randomUUID } from 'node:crypto';
import { httpError } from './pipeline.js';

const PRODUCT_PREFIX = 'sales-product:';
const FOLLOW_UP_PREFIX = 'sales-follow-up:';
const AGENT_PROFILE_KEY = 'sales-agent-profile';
const WORKSPACE_KEY = 'workspace_prefs';
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// เวลาทำการรายสัปดาห์ + จำนวนนาทีที่ให้เตือน (ค่าเริ่ม จ.–ศ. 09:00–17:00, เตือนเมื่อเหลือ 100 นาที)
export const DEFAULT_WORKSPACE = {
  schedule: Object.fromEntries(DAYS.map((day, i) => [day, { on: i >= 1 && i <= 5, open: '09:00', close: '17:00' }])),
  lowMinutes: 100,
};
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function text(value, max, label, required = false) {
  const result = typeof value === 'string' ? value.trim() : '';
  if ((required && !result) || result.length > max) {
    throw httpError(400, `กรุณาตรวจสอบ${label} (สูงสุด ${max} ตัวอักษร)`);
  }
  return result;
}

function validId(id) {
  if (!UUID.test(id)) throw httpError(400, 'รหัสรายการไม่ถูกต้อง');
  return id;
}

export async function listProducts(repo) {
  return (await repo.listSettings(PRODUCT_PREFIX)).map(({ value }) => value)
    .sort((a, b) => a.name.localeCompare(b.name, 'th'));
}

export async function saveProduct(repo, id, input) {
  if (id && !(await repo.getSetting(PRODUCT_PREFIX + validId(id)))) throw httpError(404, 'ไม่พบสินค้า');
  if (typeof input?.enabled !== 'boolean') throw httpError(400, 'กรุณาระบุสถานะสินค้า');
  const product = {
    id: id || randomUUID(),
    name: text(input.name, 120, 'ชื่อสินค้า', true),
    category: text(input.category, 80, 'หมวดหมู่', true),
    description: text(input.description, 2000, 'รายละเอียด'),
    enabled: input.enabled,
  };
  await repo.setSetting(PRODUCT_PREFIX + product.id, product);
  return product;
}

export async function searchProducts(repo, input) {
  const query = text(input, 180, 'คำค้นสินค้า', true).normalize('NFC').toLocaleLowerCase('th');
  const terms = query.split(/\s+/);
  const products = await listProducts(repo);
  return products.filter(({ enabled, name, category, description }) => {
    if (!enabled) return false;
    const searchable = `${name} ${category} ${description}`.normalize('NFC').toLocaleLowerCase('th');
    return terms.every((term) => searchable.includes(term));
  }).slice(0, 8).map(({ id, name, category, description }) => ({ id, name, category, description }));
}

export async function getAgentProfile(repo) {
  return (await repo.getSetting(AGENT_PROFILE_KEY)) ?? { greeting: '', persona: '', instructions: '' };
}

export async function saveAgentProfile(repo, input) {
  const profile = {
    greeting: text(input?.greeting, 300, 'คำทักทาย'),
    persona: text(input?.persona, 1200, 'บุคลิก'),
    instructions: text(input?.instructions, 8000, 'คำสั่ง'),
  };
  await repo.setSetting(AGENT_PROFILE_KEY, profile);
  return profile;
}

export async function listFollowUps(repo) {
  const entries = await repo.listSettings(FOLLOW_UP_PREFIX);
  return Object.fromEntries(entries.map(({ key, value }) => [key.slice(FOLLOW_UP_PREFIX.length), value]));
}

export async function saveFollowUp(repo, id, status) {
  validId(id);
  if (!['untracked', 'received', 'pending', 'quoted'].includes(status)) throw httpError(400, 'สถานะติดตามลูกค้าไม่ถูกต้อง');
  if (!(await repo.getCustomer(id))) throw httpError(404, 'ไม่พบลูกค้า');
  await repo.setSetting(FOLLOW_UP_PREFIX + id, status);
  return { status };
}

export async function getWorkspacePrefs(repo) {
  const saved = await repo.getSetting(WORKSPACE_KEY);
  return saved ? { ...DEFAULT_WORKSPACE, ...saved, schedule: { ...DEFAULT_WORKSPACE.schedule, ...saved.schedule } } : DEFAULT_WORKSPACE;
}

export async function saveWorkspacePrefs(repo, input) {
  const schedule = {};
  for (const day of DAYS) {
    const value = input?.schedule?.[day];
    if (!value || typeof value.on !== 'boolean' || !TIME.test(value.open) || !TIME.test(value.close)
      || (value.on && value.open >= value.close)) {
      throw httpError(400, 'เวลาทำการไม่ถูกต้อง (เวลาปิดต้องหลังเวลาเปิด)');
    }
    schedule[day] = { on: value.on, open: value.open, close: value.close };
  }
  const lowMinutes = input?.lowMinutes;
  if (!Number.isInteger(lowMinutes) || lowMinutes < 0 || lowMinutes > 100000) {
    throw httpError(400, 'จำนวนนาทีที่ให้เตือนไม่ถูกต้อง');
  }
  const prefs = { schedule, lowMinutes };
  await repo.setSetting(WORKSPACE_KEY, prefs);
  return prefs;
}
