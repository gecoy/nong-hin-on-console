import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

// ที่เก็บข้อมูล 2 แบบ ใช้หน้าตาเดียวกัน:
//  - Supabase (ใช้จริง) ด้วย service_role key
//  - หน่วยความจำ (ทดสอบบนเครื่อง / unit test)

function normalizeIso(ts) {
  return new Date(ts).toISOString();
}

function compareIsoDesc(a, b) {
  if (a === b) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return Date.parse(b) - Date.parse(a);
}

function compareConversationDesc(a, b) {
  return compareIsoDesc(a.last_message_at, b.last_message_at) || String(b.id).localeCompare(String(a.id));
}

function compareMessageAsc(a, b) {
  return (Date.parse(a.occurred_at) - Date.parse(b.occurred_at)) || String(a.id).localeCompare(String(b.id));
}

function compareMessageDesc(a, b) {
  return -compareMessageAsc(a, b);
}

function buildMessagePreview(messageType, textContent, preview) {
  if (typeof preview === 'string' && preview.length > 0) return preview;
  if (messageType === 'text' && typeof textContent === 'string') return textContent.slice(0, 200);
  return `[${messageType}]`;
}

function normalizeProjectIds(projectIds) {
  const list = Array.isArray(projectIds) ? projectIds : (projectIds ? [projectIds] : []);
  return [...new Set(list.filter((id) => typeof id === 'string' && id.trim()))];
}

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

    // ---------- LINE Native Customer Chat (1:1) — Multi-Tenant ----------
    async listUserProjectIds(userId) {
      if (!userId) return [];
      const rows = (await one(db.from('project_members').select('project_id').eq('user_id', userId))) || [];
      return normalizeProjectIds(rows.map((r) => r.project_id)).sort();
    },
    async ensureLineChannel(row) {
      const insertRow = {
        ...(row.id ? { id: row.id } : {}),
        project_id: row.project_id,
        channel_key: row.channel_key,
        channel_id: row.channel_id ?? null,
        destination_user_id: row.destination_user_id ?? null,
        display_name: row.display_name,
        basic_id: row.basic_id ?? null,
        status: row.status || 'active',
      };
      const created = await one(db.from('line_channels')
        .upsert(insertRow, { onConflict: 'project_id,channel_key', ignoreDuplicates: true })
        .select()
        .maybeSingle());
      return created ?? one(db.from('line_channels')
        .select('*')
        .eq('project_id', row.project_id)
        .eq('channel_key', row.channel_key)
        .single());
    },
    async listLineChannels(projectIds, { status } = {}) {
      const ids = normalizeProjectIds(projectIds);
      if (!ids.length) return [];
      let q = db.from('line_channels').select('*').in('project_id', ids);
      if (status) q = q.eq('status', status);
      return (await one(q.order('created_at', { ascending: true }).order('id', { ascending: true }))) || [];
    },
    getLineChannel: (projectId, channelId) => one(db.from('line_channels')
      .select('*')
      .eq('project_id', projectId)
      .eq('id', channelId)
      .maybeSingle()),
    findLineChannelByDestination: (destinationUserId) => {
      if (!destinationUserId) return Promise.resolve(null);
      return one(db.from('line_channels')
        .select('*')
        .eq('destination_user_id', destinationUserId)
        .maybeSingle());
    },
    async ensureLineCustomerIdentity(row) {
      const insertRow = {
        ...(row.id ? { id: row.id } : {}),
        project_id: row.project_id,
        channel_id: row.channel_id,
        line_user_id: row.line_user_id,
        display_name: row.display_name ?? null,
        picture_url: row.picture_url ?? null,
        status_message: row.status_message ?? null,
        language: row.language ?? null,
        profile_synced_at: row.profile_synced_at ? normalizeIso(row.profile_synced_at) : null,
        linked_customer_id: row.linked_customer_id ?? null,
      };
      const created = await one(db.from('line_customer_identities')
        .upsert(insertRow, { onConflict: 'project_id,channel_id,line_user_id', ignoreDuplicates: true })
        .select()
        .maybeSingle());
      if (created) return created;

      const existing = await one(db.from('line_customer_identities')
        .select('*')
        .eq('project_id', row.project_id)
        .eq('channel_id', row.channel_id)
        .eq('line_user_id', row.line_user_id)
        .single());

      const patch = {};
      for (const field of ['display_name', 'picture_url', 'status_message', 'language', 'linked_customer_id']) {
        if (row[field] !== undefined && row[field] !== null) patch[field] = row[field];
      }
      if (row.profile_synced_at !== undefined && row.profile_synced_at !== null) {
        patch.profile_synced_at = normalizeIso(row.profile_synced_at);
      }
      if (!Object.keys(patch).length) return existing;
      patch.updated_at = new Date().toISOString();
      return one(db.from('line_customer_identities')
        .update(patch)
        .eq('project_id', row.project_id)
        .eq('id', existing.id)
        .select()
        .single());
    },
    getLineCustomerIdentity: (projectId, identityId) => one(db.from('line_customer_identities')
      .select('*')
      .eq('project_id', projectId)
      .eq('id', identityId)
      .maybeSingle()),
    async ensureLineConversation(row) {
      const insertRow = {
        ...(row.id ? { id: row.id } : {}),
        project_id: row.project_id,
        channel_id: row.channel_id,
        customer_identity_id: row.customer_identity_id,
        line_user_id: row.line_user_id,
        conversation_type: 'customer_1to1',
        status: row.status || 'open',
      };
      const created = await one(db.from('line_conversations')
        .upsert(insertRow, { onConflict: 'project_id,channel_id,line_user_id', ignoreDuplicates: true })
        .select()
        .maybeSingle());
      return created ?? one(db.from('line_conversations')
        .select('*')
        .eq('project_id', row.project_id)
        .eq('channel_id', row.channel_id)
        .eq('line_user_id', row.line_user_id)
        .single());
    },
    async listLineConversations({ projectIds, channelId, status, limit = 20, cursor = null } = {}) {
      const ids = normalizeProjectIds(projectIds);
      if (!ids.length) return { items: [], hasMore: false };
      let q = db.from('line_conversations')
        .select('*, customer:line_customer_identities!line_conversations_customer_fk(*), channel:line_channels!line_conversations_channel_fk(*)')
        .in('project_id', ids);
      if (channelId) q = q.eq('channel_id', channelId);
      if (status) q = q.eq('status', status);
      if (cursor) {
        if (cursor.lastMessageAt !== null) {
          q = q.or(`last_message_at.lt.${cursor.lastMessageAt},and(last_message_at.eq.${cursor.lastMessageAt},id.lt.${cursor.id}),last_message_at.is.null`);
        } else {
          q = q.is('last_message_at', null).lt('id', cursor.id);
        }
      }
      const rows = (await one(q
        .order('last_message_at', { ascending: false, nullsFirst: false })
        .order('id', { ascending: false })
        .limit(limit + 1))) || [];
      const hasMore = rows.length > limit;
      return { items: rows.slice(0, limit), hasMore };
    },
    async getLineConversation(projectIds, conversationId) {
      const ids = normalizeProjectIds(projectIds);
      if (!ids.length || !conversationId) return null;
      return one(db.from('line_conversations')
        .select('*, customer:line_customer_identities!line_conversations_customer_fk(*), channel:line_channels!line_conversations_channel_fk(*)')
        .in('project_id', ids)
        .eq('id', conversationId)
        .maybeSingle());
    },
    async findLineCustomerMessageByKey({ projectId, channelId, lineMessageId, lineWebhookEventId, clientRequestId } = {}) {
      const pgQuote = (v) => `"${String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
      const clauses = [];
      if (lineMessageId) clauses.push(`line_message_id.eq.${pgQuote(lineMessageId)}`);
      if (lineWebhookEventId) clauses.push(`line_webhook_event_id.eq.${pgQuote(lineWebhookEventId)}`);
      if (clientRequestId) clauses.push(`client_request_id.eq.${pgQuote(clientRequestId)}`);
      if (!clauses.length) return null;
      return one(db.from('line_customer_messages')
        .select('*')
        .eq('project_id', projectId)
        .eq('channel_id', channelId)
        .or(clauses.join(','))
        .limit(1)
        .maybeSingle());
    },
    async recordLineCustomerMessage(input) {
      const direction = input.direction;
      const deliveryStatus = input.delivery_status || (direction === 'outbound' ? 'pending' : 'received');
      return one(db.rpc('record_line_customer_message', {
        p_project_id: input.project_id,
        p_channel_id: input.channel_id,
        p_conversation_id: input.conversation_id,
        p_direction: direction,
        p_message_type: input.message_type,
        p_text_content: input.text_content ?? null,
        p_payload: input.payload ?? {},
        p_line_message_id: input.line_message_id ?? null,
        p_line_webhook_event_id: input.line_webhook_event_id ?? null,
        p_client_request_id: input.client_request_id ?? null,
        p_delivery_status: deliveryStatus,
        p_delivery_error: input.delivery_error ?? null,
        p_sender_user_id: input.sender_user_id ?? null,
        p_occurred_at: normalizeIso(input.occurred_at || new Date().toISOString()),
        p_sent_at: input.sent_at ? normalizeIso(input.sent_at) : null,
        p_preview: input.preview ?? null,
        p_id: input.id ?? null,
      }));
    },
    async updateLineCustomerMessageDelivery({
      projectId, messageId, deliveryStatus, lineMessageId, deliveryError, sentAt, textContent,
    }) {
      const patch = { delivery_status: deliveryStatus, updated_at: new Date().toISOString() };
      if (lineMessageId !== undefined) patch.line_message_id = lineMessageId;
      if (deliveryError !== undefined) patch.delivery_error = deliveryError;
      if (sentAt !== undefined) patch.sent_at = sentAt ? normalizeIso(sentAt) : null;
      if (textContent !== undefined) patch.text_content = textContent;
      return one(db.from('line_customer_messages')
        .update(patch)
        .eq('project_id', projectId)
        .eq('id', messageId)
        .select()
        .maybeSingle());
    },
    async listLineCustomerMessages({ projectId, conversationId, limit = 50, before = null, after = null } = {}) {
      let q = db.from('line_customer_messages')
        .select('*')
        .eq('project_id', projectId)
        .eq('conversation_id', conversationId);
      if (after) {
        q = q
          .or(`occurred_at.gt.${after.occurredAt},and(occurred_at.eq.${after.occurredAt},id.gt.${after.id})`)
          .order('occurred_at', { ascending: true })
          .order('id', { ascending: true })
          .limit(limit + 1);
        const rows = (await one(q)) || [];
        return { items: rows.slice(0, limit), hasOlder: true, hasNewer: rows.length > limit };
      }
      if (before) {
        q = q.or(`occurred_at.lt.${before.occurredAt},and(occurred_at.eq.${before.occurredAt},id.lt.${before.id})`);
      }
      const rows = (await one(q
        .order('occurred_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(limit + 1))) || [];
      return {
        items: rows.slice(0, limit).reverse(),
        hasOlder: rows.length > limit,
        hasNewer: Boolean(before),
      };
    },
  };
}

export function createMemoryRepo(seed = {}) {
  const customers = [...(seed.customers || [])];
  const calls = new Map();
  const settings = new Map(Object.entries(seed.settings || {}));
  const lineMessages = new Map();
  const projects = new Map([
    ['default', { id: 'default', name: 'Default Project', created_at: new Date().toISOString(), updated_at: new Date().toISOString() }],
    ...(seed.projects || []).map((p) => [p.id, { created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...p }]),
  ]);
  const projectMembers = [...(seed.projectMembers || [])];
  const lineChannels = new Map((seed.lineChannels || []).map((c) => [c.id, { ...c }]));
  const lineCustomerIdentities = new Map((seed.lineCustomerIdentities || []).map((c) => [c.id, { ...c }]));
  const lineConversations = new Map((seed.lineConversations || []).map((c) => [c.id, { ...c }]));
  const lineCustomerMessages = new Map((seed.lineCustomerMessages || []).map((m) => [m.id, { ...m }]));

  const hydrateConversation = (conv) => {
    if (!conv) return null;
    const customer = lineCustomerIdentities.get(conv.customer_identity_id) || null;
    const channel = lineChannels.get(conv.channel_id) || null;
    return {
      ...conv,
      customer: customer ? { ...customer } : null,
      channel: channel ? { ...channel } : null,
    };
  };

  const findDuplicateCustomerMessage = ({ project_id, channel_id, line_message_id, line_webhook_event_id, client_request_id }) => {
    for (const msg of lineCustomerMessages.values()) {
      if (msg.project_id !== project_id || msg.channel_id !== channel_id) continue;
      if (line_message_id && msg.line_message_id === line_message_id) return msg;
      if (line_webhook_event_id && msg.line_webhook_event_id === line_webhook_event_id) return msg;
      if (client_request_id && msg.client_request_id === client_request_id) return msg;
    }
    return null;
  };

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

    // ---------- LINE Native Customer Chat (1:1) — Multi-Tenant ----------
    async listUserProjectIds(userId) {
      if (!userId) return [];
      return normalizeProjectIds(
        projectMembers.filter((m) => m.user_id === userId).map((m) => m.project_id),
      ).sort();
    },
    async ensureLineChannel(row) {
      const existing = [...lineChannels.values()]
        .find((c) => c.project_id === row.project_id && c.channel_key === row.channel_key);
      if (existing) return { ...existing };
      if (row.destination_user_id) {
        const conflict = [...lineChannels.values()]
          .find((c) => c.destination_user_id === row.destination_user_id);
        if (conflict) throw Object.assign(new Error('destination_user_id ซ้ำ'), { code: '23505' });
      }
      if (!projects.has(row.project_id)) {
        projects.set(row.project_id, {
          id: row.project_id,
          name: row.project_id,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      }
      const now = new Date().toISOString();
      const channel = {
        id: row.id || crypto.randomUUID(),
        project_id: row.project_id,
        channel_key: row.channel_key,
        channel_id: row.channel_id ?? null,
        destination_user_id: row.destination_user_id ?? null,
        display_name: row.display_name,
        basic_id: row.basic_id ?? null,
        status: row.status || 'active',
        created_at: now,
        updated_at: now,
      };
      lineChannels.set(channel.id, channel);
      return { ...channel };
    },
    async listLineChannels(projectIds, { status } = {}) {
      const ids = normalizeProjectIds(projectIds);
      if (!ids.length) return [];
      return [...lineChannels.values()]
        .filter((c) => ids.includes(c.project_id) && (!status || c.status === status))
        .sort((a, b) => (Date.parse(a.created_at) - Date.parse(b.created_at)) || String(a.id).localeCompare(String(b.id)))
        .map((c) => ({ ...c }));
    },
    async getLineChannel(projectId, channelId) {
      const channel = lineChannels.get(channelId);
      return channel && channel.project_id === projectId ? { ...channel } : null;
    },
    async findLineChannelByDestination(destinationUserId) {
      if (!destinationUserId) return null;
      const found = [...lineChannels.values()].find((c) => c.destination_user_id === destinationUserId);
      return found ? { ...found } : null;
    },
    async ensureLineCustomerIdentity(row) {
      const channel = lineChannels.get(row.channel_id);
      if (!channel || channel.project_id !== row.project_id) {
        throw Object.assign(new Error('ไม่พบ LINE Channel ใน Project นี้'), { code: '23503' });
      }
      const existing = [...lineCustomerIdentities.values()].find(
        (c) => c.project_id === row.project_id && c.channel_id === row.channel_id && c.line_user_id === row.line_user_id,
      );
      if (existing) {
        let changed = false;
        const next = { ...existing };
        for (const field of ['display_name', 'picture_url', 'status_message', 'language', 'linked_customer_id']) {
          if (row[field] !== undefined && row[field] !== null) {
            next[field] = row[field];
            changed = true;
          }
        }
        if (row.profile_synced_at !== undefined && row.profile_synced_at !== null) {
          next.profile_synced_at = normalizeIso(row.profile_synced_at);
          changed = true;
        }
        if (changed) {
          next.updated_at = new Date().toISOString();
          lineCustomerIdentities.set(next.id, next);
        }
        return { ...next };
      }
      const now = new Date().toISOString();
      const identity = {
        id: row.id || crypto.randomUUID(),
        project_id: row.project_id,
        channel_id: row.channel_id,
        line_user_id: row.line_user_id,
        display_name: row.display_name ?? null,
        picture_url: row.picture_url ?? null,
        status_message: row.status_message ?? null,
        language: row.language ?? null,
        profile_synced_at: row.profile_synced_at ? normalizeIso(row.profile_synced_at) : null,
        linked_customer_id: row.linked_customer_id ?? null,
        created_at: now,
        updated_at: now,
      };
      lineCustomerIdentities.set(identity.id, identity);
      return { ...identity };
    },
    async getLineCustomerIdentity(projectId, identityId) {
      const identity = lineCustomerIdentities.get(identityId);
      return identity && identity.project_id === projectId ? { ...identity } : null;
    },
    async ensureLineConversation(row) {
      const channel = lineChannels.get(row.channel_id);
      if (!channel || channel.project_id !== row.project_id) {
        throw Object.assign(new Error('ไม่พบ LINE Channel ใน Project นี้'), { code: '23503' });
      }
      const identity = lineCustomerIdentities.get(row.customer_identity_id);
      if (!identity || identity.project_id !== row.project_id || identity.channel_id !== row.channel_id) {
        throw Object.assign(new Error('ไม่พบข้อมูลลูกค้า LINE ใน Channel นี้'), { code: '23503' });
      }
      const existing = [...lineConversations.values()].find(
        (c) => c.project_id === row.project_id && c.channel_id === row.channel_id && c.line_user_id === row.line_user_id,
      );
      if (existing) return { ...existing };
      const now = new Date().toISOString();
      const conv = {
        id: row.id || crypto.randomUUID(),
        project_id: row.project_id,
        channel_id: row.channel_id,
        customer_identity_id: row.customer_identity_id,
        line_user_id: row.line_user_id,
        conversation_type: 'customer_1to1',
        status: row.status || 'open',
        last_message_id: null,
        last_message_at: null,
        last_message_preview: null,
        last_message_direction: null,
        last_message_type: null,
        last_inbound_at: null,
        unread_count: 0,
        created_at: now,
        updated_at: now,
      };
      lineConversations.set(conv.id, conv);
      return { ...conv };
    },
    async listLineConversations({ projectIds, channelId, status, limit = 20, cursor = null } = {}) {
      const ids = normalizeProjectIds(projectIds);
      if (!ids.length) return { items: [], hasMore: false };
      let rows = [...lineConversations.values()]
        .filter((c) => ids.includes(c.project_id)
          && (!channelId || c.channel_id === channelId)
          && (!status || c.status === status))
        .sort(compareConversationDesc);
      if (cursor) {
        const anchor = { last_message_at: cursor.lastMessageAt, id: cursor.id };
        rows = rows.filter((c) => compareConversationDesc(c, anchor) > 0);
      }
      const hasMore = rows.length > limit;
      return { items: rows.slice(0, limit).map(hydrateConversation), hasMore };
    },
    async getLineConversation(projectIds, conversationId) {
      const ids = normalizeProjectIds(projectIds);
      if (!ids.length || !conversationId) return null;
      const conv = lineConversations.get(conversationId);
      if (!conv || !ids.includes(conv.project_id)) return null;
      return hydrateConversation(conv);
    },
    async findLineCustomerMessageByKey({ projectId, channelId, lineMessageId, lineWebhookEventId, clientRequestId } = {}) {
      if (!lineMessageId && !lineWebhookEventId && !clientRequestId) return null;
      const found = findDuplicateCustomerMessage({
        project_id: projectId,
        channel_id: channelId,
        line_message_id: lineMessageId,
        line_webhook_event_id: lineWebhookEventId,
        client_request_id: clientRequestId,
      });
      return found ? { ...found } : null;
    },
    async recordLineCustomerMessage(input) {
      const conv = lineConversations.get(input.conversation_id);
      if (!conv || conv.project_id !== input.project_id || conv.channel_id !== input.channel_id) {
        throw Object.assign(new Error('Conversation not found for project/channel'), { code: 'P0002' });
      }
      const existing = findDuplicateCustomerMessage(input);
      if (existing) {
        return { duplicate: true, message: { ...existing }, conversation: { ...conv } };
      }
      const now = new Date().toISOString();
      const direction = input.direction;
      const message = {
        id: input.id || crypto.randomUUID(),
        project_id: input.project_id,
        channel_id: input.channel_id,
        conversation_id: input.conversation_id,
        direction,
        message_type: input.message_type,
        text_content: input.text_content ?? null,
        payload: input.payload ?? {},
        line_message_id: input.line_message_id ?? null,
        line_webhook_event_id: input.line_webhook_event_id ?? null,
        client_request_id: input.client_request_id ?? null,
        delivery_status: input.delivery_status || (direction === 'outbound' ? 'pending' : 'received'),
        delivery_error: input.delivery_error ?? null,
        sender_user_id: input.sender_user_id ?? null,
        occurred_at: normalizeIso(input.occurred_at || now),
        sent_at: input.sent_at ? normalizeIso(input.sent_at) : null,
        created_at: now,
        updated_at: now,
      };
      lineCustomerMessages.set(message.id, message);

      const preview = buildMessagePreview(message.message_type, message.text_content, input.preview);
      const msgTs = Date.parse(message.occurred_at);
      const convTs = conv.last_message_at ? Date.parse(conv.last_message_at) : null;
      const isNewer = convTs === null
        || msgTs > convTs
        || (msgTs === convTs && (conv.last_message_id === null || message.id > conv.last_message_id));

      const nextConv = {
        ...conv,
        ...(isNewer ? {
          last_message_id: message.id,
          last_message_at: message.occurred_at,
          last_message_preview: preview,
          last_message_direction: message.direction,
          last_message_type: message.message_type,
        } : {}),
        ...(direction === 'inbound' ? {
          last_inbound_at: conv.last_inbound_at && Date.parse(conv.last_inbound_at) > msgTs
            ? conv.last_inbound_at
            : message.occurred_at,
          unread_count: conv.unread_count + 1,
        } : {}),
        updated_at: now,
      };
      lineConversations.set(nextConv.id, nextConv);
      return { duplicate: false, message: { ...message }, conversation: { ...nextConv } };
    },
    async updateLineCustomerMessageDelivery({
      projectId, messageId, deliveryStatus, lineMessageId, deliveryError, sentAt, textContent,
    }) {
      const existing = lineCustomerMessages.get(messageId);
      if (!existing || existing.project_id !== projectId) return null;
      if (lineMessageId) {
        const conflict = [...lineCustomerMessages.values()].find(
          (m) => m.id !== messageId
            && m.project_id === existing.project_id
            && m.channel_id === existing.channel_id
            && m.line_message_id === lineMessageId,
        );
        if (conflict) throw Object.assign(new Error('line_message_id ซ้ำ'), { code: '23505' });
      }
      const next = {
        ...existing,
        delivery_status: deliveryStatus,
        ...(lineMessageId !== undefined ? { line_message_id: lineMessageId } : {}),
        ...(deliveryError !== undefined ? { delivery_error: deliveryError } : {}),
        ...(sentAt !== undefined ? { sent_at: sentAt ? normalizeIso(sentAt) : null } : {}),
        ...(textContent !== undefined ? { text_content: textContent } : {}),
        updated_at: new Date().toISOString(),
      };
      lineCustomerMessages.set(next.id, next);
      return { ...next };
    },
    async listLineCustomerMessages({ projectId, conversationId, limit = 50, before = null, after = null } = {}) {
      let rows = [...lineCustomerMessages.values()]
        .filter((m) => m.project_id === projectId && m.conversation_id === conversationId);
      if (after) {
        const anchor = { occurred_at: after.occurredAt, id: after.id };
        rows = rows.filter((m) => compareMessageAsc(m, anchor) > 0).sort(compareMessageAsc);
        return { items: rows.slice(0, limit).map((m) => ({ ...m })), hasOlder: true, hasNewer: rows.length > limit };
      }
      if (before) {
        const anchor = { occurred_at: before.occurredAt, id: before.id };
        rows = rows.filter((m) => compareMessageAsc(m, anchor) < 0);
      }
      rows.sort(compareMessageDesc);
      return {
        items: rows.slice(0, limit).reverse().map((m) => ({ ...m })),
        hasOlder: rows.length > limit,
        hasNewer: Boolean(before),
      };
    },
  };
}
