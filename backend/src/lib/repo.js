import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

// ที่เก็บข้อมูล 2 แบบ ใช้หน้าตาเดียวกัน:
//  - Supabase (ใช้จริง) ด้วย service_role key
//  - หน่วยความจำ (ทดสอบบนเครื่อง / unit test)

export function createSupabaseRepo(url, serviceKey) {
  const db = createClient(url, serviceKey, { auth: { persistSession: false } });
  const one = async (q) => {
    const { data, error } = await q;
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
    return data;
  };
  return {
    kind: 'supabase',
    db,
    findCustomerByPhone: (phone) => one(db.from('customers').select('*').eq('phone', phone).maybeSingle()),
    getCustomer: (id) => one(db.from('customers').select('id').eq('id', id).maybeSingle()),
    async ensureCustomer(row) {
      const inserted = await one(db.from('customers')
        .upsert(row, { onConflict: 'phone', ignoreDuplicates: true })
        .select()
        .maybeSingle());
      return inserted ?? one(db.from('customers').select('*').eq('phone', row.phone).single());
    },
    createCall: (row) => one(db.from('calls').insert(row).select().single()),
    getCall: (id) => one(db.from('calls').select('*').eq('id', id).maybeSingle()),
    updateCall: (id, patch) => one(db.from('calls').update(patch).eq('id', id).select().single()),
    listCallsByPhone: async (phone, limit = 5) => (await one(
      db.from('calls').select('*').eq('caller_phone', phone).order('started_at', { ascending: false }).limit(limit)
    )) || [],
    getSetting: async (key) => (await one(db.from('settings').select('value').eq('key', key).maybeSingle()))?.value ?? null,
    setSetting: (key, value) => one(db.from('settings').upsert({ key, value, updated_at: new Date().toISOString() })),
    deleteSetting: (key) => one(db.from('settings').delete().eq('key', key)),
    createSetting: (key, value) => one(db.from('settings')
      .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key', ignoreDuplicates: true })
      .select('key').maybeSingle()),
    replaceSetting: (key, previous, value) => one(db.from('settings')
      .update({ value, updated_at: new Date().toISOString() })
      .eq('key', key).eq('value', JSON.stringify(previous)).select('value').maybeSingle()),
    async listSettings(prefix) {
      const rows = [];
      const pageSize = 500;
      for (let from = 0; ; from += pageSize) {
        const page = await one(db.from('settings').select('key,value')
          .like('key', `${prefix}%`).order('key').range(from, from + pageSize - 1));
        rows.push(...page);
        if (page.length < pageSize) return rows;
      }
    },
    async rememberLineMessage(row) {
      const created = await one(db.from('line_chat_messages')
        .upsert(row, { onConflict: 'id', ignoreDuplicates: true }).select().maybeSingle());
      return created ?? one(db.from('line_chat_messages').select('*').eq('id', row.id).single());
    },
    unsendLineMessage: (row) => one(db.from('line_chat_messages').upsert(row, { onConflict: 'id' })),
    markLineMessageDelivered: (id) => one(db.from('line_chat_messages').update({ delivered: true }).eq('id', id)),
    listLineMessages: (groupId) => one(db.from('line_chat_messages')
      .select('id,direction,body,occurred_at').eq('group_id', groupId).eq('delivered', true)
      .not('body', 'is', null).order('occurred_at', { ascending: false })
      .order('id', { ascending: false }).limit(50)),
    // ตรวจ token ของพนักงานที่ล็อกอินจากหน้าเว็บ
    getUserFromToken: async (token) => (await db.auth.getUser(token)).data?.user ?? null,
  };
}

export function createMemoryRepo(seed = {}) {
  const customers = [...(seed.customers || [])];
  const calls = new Map();
  const settings = new Map(Object.entries(seed.settings || {}));
  const lineMessages = new Map();
  return {
    kind: 'memory',
    async findCustomerByPhone(phone) { return customers.find((c) => c.phone === phone) || null; },
    async getCustomer(id) { return customers.find((c) => c.id === id) || null; },
    async ensureCustomer(row) {
      const existing = customers.find((c) => c.phone === row.phone);
      if (existing) return { ...existing };
      const customer = { ...row, id: crypto.randomUUID() };
      customers.push(customer);
      return { ...customer };
    },
    async createCall(row) {
      const call = { id: crypto.randomUUID(), stage: 'received', transcript: [], ...row };
      if (calls.has(call.id)) throw Object.assign(new Error('สายนี้มีอยู่แล้ว'), { code: '23505' });
      calls.set(call.id, call);
      return { ...call };
    },
    async getCall(id) { return calls.has(id) ? { ...calls.get(id) } : null; },
    async updateCall(id, patch) {
      if (!calls.has(id)) throw new Error('ไม่พบสายนี้');
      const next = { ...calls.get(id), ...patch };
      calls.set(id, next);
      return { ...next };
    },
    async listCallsByPhone(phone, limit = 5) {
      return Array.from(calls.values())
        .filter((c) => c.caller_phone === phone)
        .sort((a, b) => String(b.started_at || '').localeCompare(String(a.started_at || '')))
        .slice(0, limit)
        .map((c) => ({ ...c }));
    },
    async getSetting(key) { return settings.has(key) ? settings.get(key) : null; },
    async setSetting(key, value) { settings.set(key, value); },
    async deleteSetting(key) { settings.delete(key); },
    async createSetting(key, value) {
      if (settings.has(key)) return null;
      settings.set(key, value);
      return { key };
    },
    async replaceSetting(key, previous, value) {
      if (settings.get(key) !== previous) return null;
      settings.set(key, value);
      return { value };
    },
    async listSettings(prefix) {
      return [...settings].filter(([key]) => key.startsWith(prefix)).map(([key, value]) => ({ key, value }));
    },
    async rememberLineMessage(row) {
      if (!lineMessages.has(row.id)) lineMessages.set(row.id, { delivered: true, ...row });
      return { ...lineMessages.get(row.id) };
    },
    async unsendLineMessage(row) { lineMessages.set(row.id, { delivered: true, ...row }); },
    async markLineMessageDelivered(id) { lineMessages.get(id).delivered = true; },
    async listLineMessages(groupId) {
      return Array.from(lineMessages.values())
        .filter(({ group_id, delivered, body }) => group_id === groupId && delivered && body !== null)
        .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at) || b.id.localeCompare(a.id))
        .slice(0, 50)
        .map(({ id, direction, body, occurred_at }) => ({ id, direction, body, occurred_at }));
    },
    // โหมดหน่วยความจำไม่มีระบบล็อกอิน ถือว่าเป็นพนักงานเดโม
    async getUserFromToken() { return { id: 'demo', email: 'demo@local' }; },
  };
}
