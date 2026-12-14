import { createHash, randomUUID } from 'node:crypto';
import { httpError } from './pipeline.js';

const PRODUCT_PREFIX = 'sales-product:';
const CATEGORY_PREFIX = 'sales-category:';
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

function categoryKey(name) {
  return name.trim().normalize('NFC').toLocaleLowerCase('th');
}

export async function listCategories(repo) {
  const [stored, products] = await Promise.all([repo.listSettings(CATEGORY_PREFIX), listProducts(repo)]);
  const categories = new Map();
  for (const { value } of stored) categories.set(categoryKey(value), value);
  for (const { category } of products) {
    const key = categoryKey(category);
    if (!categories.has(key)) categories.set(key, category);
  }
  return [...categories.values()].sort((a, b) => a.localeCompare(b, 'th'));
}

export async function createCategory(repo, input) {
  const name = text(input?.name, 80, 'หมวดหมู่', true);
  const canonical = categoryKey(name);
  if ((await listCategories(repo)).some((category) => categoryKey(category) === canonical)) {
    throw httpError(409, 'มีหมวดหมู่นี้แล้ว');
  }
  const key = CATEGORY_PREFIX + createHash('sha256').update(canonical).digest('hex');
  if (!(await repo.createSetting(key, name))) throw httpError(409, 'มีหมวดหมู่นี้แล้ว');
  return { name };
}

const categorySettingKey = (name) => CATEGORY_PREFIX + createHash('sha256').update(categoryKey(name)).digest('hex');

async function findCategory(repo, name) {
  const wanted = categoryKey(text(name, 80, 'หมวดหมู่', true));
  const found = (await listCategories(repo)).find((category) => categoryKey(category) === wanted);
  if (!found) throw httpError(404, 'ไม่พบหมวดหมู่');
  return found;
}

// เปลี่ยนชื่อหมวดหมู่ สินค้าทุกชิ้นในหมวดนี้ย้ายตามชื่อใหม่
export async function renameCategory(repo, input) {
  const from = await findCategory(repo, input?.from);
  const to = text(input?.to, 80, 'ชื่อหมวดหมู่ใหม่', true);
  if (categoryKey(to) !== categoryKey(from)
    && (await listCategories(repo)).some((category) => categoryKey(category) === categoryKey(to))) {
    throw httpError(409, 'มีหมวดหมู่นี้แล้ว');
  }
  for (const product of await listProducts(repo)) {
    if (categoryKey(product.category) === categoryKey(from)) await changeProduct(repo, product.id, { category: to });
  }
  await repo.deleteSetting(categorySettingKey(from));
  await repo.setSetting(categorySettingKey(to), to);
  return { name: to };
}

// ลบได้เฉพาะหมวดที่ไม่มีสินค้า กันสินค้าหลุดหมวด
export async function deleteCategory(repo, name) {
  const found = await findCategory(repo, name);
  const used = (await listProducts(repo)).filter((product) => categoryKey(product.category) === categoryKey(found)).length;
  if (used) throw httpError(409, `ยังมีสินค้า ${used} ชิ้นในหมวดนี้ ย้ายสินค้าไปหมวดอื่นก่อน`);
  await repo.deleteSetting(categorySettingKey(found));
  return { name: found };
}

function productQuestions(input) {
  if (!Array.isArray(input) || input.length > 8 || input.some((item) => typeof item !== 'string')) {
    throw httpError(400, 'ระบุคำถามได้สูงสุด 8 ข้อ');
  }
  return input.map((item) => text(item, 200, 'คำถามแต่ละข้อ')).filter(Boolean);
}

async function changeProduct(repo, id, changes) {
  const key = PRODUCT_PREFIX + validId(id);
  for (let attempt = 0; attempt < 3; attempt++) {
    const previous = await repo.getSetting(key);
    if (!previous) throw httpError(404, 'ไม่พบสินค้า');
    const next = { ...previous, ...changes };
    const result = await repo.replaceSetting(key, previous, next);
    if (result) return result.value;
  }
  throw httpError(409, 'สินค้าถูกแก้พร้อมกัน กรุณาลองอีกครั้ง');
}

export async function saveProduct(repo, id, input) {
  if ((!id || input?.enabled !== undefined) && typeof input?.enabled !== 'boolean') {
    throw httpError(400, 'กรุณาระบุสถานะสินค้า');
  }
  const changes = {
    name: text(input?.name, 120, 'ชื่อสินค้า', true),
    category: text(input?.category, 80, 'หมวดหมู่', true),
    description: text(input?.description, 2000, 'รายละเอียด'),
    ...(input?.enabled !== undefined && { enabled: input.enabled }),
    ...(input?.questions !== undefined && { questions: productQuestions(input.questions) }),
  };
  if (id) return changeProduct(repo, id, changes);
  const product = { id: randomUUID(), questions: [], ...changes };
  await repo.setSetting(PRODUCT_PREFIX + product.id, product);
  return product;
}

export function toggleProduct(repo, id, enabled) {
  if (typeof enabled !== 'boolean') throw httpError(400, 'กรุณาระบุสถานะสินค้า');
  return changeProduct(repo, id, { enabled });
}

const clean = (value) => String(value || '').normalize('NFC').toLocaleLowerCase('th');
const stripStone = (word) => word.replace(/^หิน(?=.)/, '');

function bigrams(value) {
  const chars = [...value.replace(/\s+/g, '')];
  return new Set(chars.slice(1).map((char, i) => chars[i] + char));
}

// ความคล้ายของคำ (0–1) ใช้เมื่อเสียงถอดผิด เช่น "แกนิคดำ" กับ "แกรนิตดำ"
function similarity(a, b) {
  const x = bigrams(a);
  const y = bigrams(b);
  if (!x.size || !y.size) return 0;
  let same = 0;
  for (const pair of x) if (y.has(pair)) same += 1;
  return (2 * same) / (x.size + y.size);
}

// ค้นสินค้าให้บอท: ภาษาไทยไม่มีเว้นวรรคและเสียงถอดผิดบ่อย จึงค้น 3 ขั้น
// exact = ทุกคำค้นอยู่ในข้อมูลสินค้า · related = ชื่อสินค้าอยู่ในคำค้น · closest = ไม่เจอ ส่งรายการที่ใกล้เคียงที่สุดไปให้
export async function searchProducts(repo, input) {
  const query = clean(text(input, 180, 'คำค้นสินค้า', true));
  const terms = query.split(/\s+/).map(stripStone).filter(Boolean);
  const products = (await listProducts(repo)).filter(({ enabled }) => enabled);
  const searchable = (item) => clean(`${item.name} ${item.category} ${item.description}`);
  const firstWord = (item) => stripStone(clean(item.name).split(/\s+/)[0]);
  const joined = terms.join('');

  let match = 'exact';
  let found = products.filter((item) => terms.every((term) => searchable(item).includes(term)));
  if (!found.length) {
    match = 'related';
    found = products.filter((item) => firstWord(item) && joined.includes(firstWord(item)));
  }
  if (!found.length) {
    match = 'closest';
    found = products
      .map((item) => ({ item, score: Math.max(similarity(joined, firstWord(item)), similarity(joined, clean(item.name))) }))
      .sort((a, b) => b.score - a.score)
      .map(({ item }) => item);
  }
  return {
    match,
    note: match === 'closest' ? 'ไม่พบสินค้าตรงคำค้น นี่คือรายการที่ใกล้เคียงที่สุด ให้ถามลูกค้ายืนยันก่อนใช้' : undefined,
    question_guidance: 'ใช้ questions หลังระบุสินค้าที่ลูกค้าสนใจได้แล้ว ถามทีละข้อและข้ามข้อที่ลูกค้าตอบไปแล้ว เมื่อสินค้าไม่ชัดให้ถามยืนยันชื่อสินค้าก่อน',
    products: found.slice(0, 8).map(({ id, name, category, description, questions }) => ({
      id, name, category, description, questions: questions ?? [],
    })),
  };
}

export async function getAgentProfile(repo) {
  const saved = await repo.getSetting(AGENT_PROFILE_KEY);
  return { greeting: '', persona: '', instructions: '', tones: [], ...saved };
}

// น้ำเสียงที่พนักงานสร้างเอง เก็บไว้เลือกใช้ซ้ำ (สูงสุด 12 แบบ)
function agentTones(input) {
  if (input === undefined) return [];
  if (!Array.isArray(input) || input.length > 12) throw httpError(400, 'บันทึกน้ำเสียงได้สูงสุด 12 แบบ');
  return input.map((tone) => ({
    id: text(tone?.id, 60, 'รหัสน้ำเสียง', true),
    name: text(tone?.name, 40, 'ชื่อน้ำเสียง', true),
    text: text(tone?.text, 1200, 'รายละเอียดน้ำเสียง', true),
  }));
}

export async function saveAgentProfile(repo, input) {
  const profile = {
    greeting: text(input?.greeting, 300, 'คำทักทาย'),
    persona: text(input?.persona, 1200, 'บุคลิก'),
    instructions: text(input?.instructions, 8000, 'คำสั่ง'),
    tones: agentTones(input?.tones),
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
