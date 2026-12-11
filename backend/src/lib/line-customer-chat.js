import { httpError } from './pipeline.js';

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const PROJECT_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const CHANNEL_STATUSES = new Set(['active', 'inactive']);
const CONVERSATION_STATUSES = new Set(['open', 'pending', 'resolved', 'archived']);

function validUuid(value, label) {
  if (typeof value !== 'string' || !UUID.test(value)) {
    throw httpError(400, `${label} ไม่ถูกต้อง`);
  }
  return value.toLowerCase();
}

function validProjectId(value) {
  if (typeof value !== 'string' || !PROJECT_ID.test(value)) {
    throw httpError(400, 'projectId ไม่ถูกต้อง');
  }
  return value;
}

function parseLimit(raw, defaultLimit, maxLimit = 100) {
  if (raw === undefined || raw === null || raw === '') return defaultLimit;
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 1 || num > maxLimit) {
    throw httpError(400, `limit ต้องเป็นจำนวนเต็มระหว่าง 1 ถึง ${maxLimit}`);
  }
  return num;
}

function parseIsoTimestamp(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

export function encodeConversationCursor({ lastMessageAt, id }) {
  const payload = { t: lastMessageAt ? parseIsoTimestamp(lastMessageAt) : null, id };
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function decodeConversationCursor(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string') throw httpError(400, 'cursor ไม่ถูกต้อง');
  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
  } catch {
    throw httpError(400, 'cursor ไม่ถูกต้อง');
  }
  if (!parsed || typeof parsed !== 'object' || typeof parsed.id !== 'string' || !UUID.test(parsed.id)) {
    throw httpError(400, 'cursor ไม่ถูกต้อง');
  }
  let lastMessageAt = null;
  if (parsed.t !== null && parsed.t !== undefined) {
    lastMessageAt = parseIsoTimestamp(parsed.t);
    if (!lastMessageAt) throw httpError(400, 'cursor ไม่ถูกต้อง');
  }
  return { lastMessageAt, id: parsed.id.toLowerCase() };
}

export function encodeMessageCursor({ occurredAt, id }) {
  const payload = { t: parseIsoTimestamp(occurredAt), id };
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function decodeMessageCursor(raw, label = 'cursor') {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string') throw httpError(400, `${label} ไม่ถูกต้อง`);
  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
  } catch {
    throw httpError(400, `${label} ไม่ถูกต้อง`);
  }
  if (!parsed || typeof parsed !== 'object' || typeof parsed.id !== 'string' || !UUID.test(parsed.id)) {
    throw httpError(400, `${label} ไม่ถูกต้อง`);
  }
  const occurredAt = parseIsoTimestamp(parsed.t);
  if (!occurredAt) throw httpError(400, `${label} ไม่ถูกต้อง`);
  return { occurredAt, id: parsed.id.toLowerCase() };
}

// ตรวจสิทธิ์ Project/Tenant แบบ Fail-Closed จาก project_members และ app_metadata เท่านั้น (ห้ามอ่าน user_metadata)
export async function resolveAllowedProjectIds(repo, user, config = {}) {
  if (!user?.id) throw httpError(401, 'กรุณาล็อกอิน');

  const allowed = new Set();
  const dbProjectIds = typeof repo.listUserProjectIds === 'function'
    ? await repo.listUserProjectIds(user.id)
    : [];
  for (const id of dbProjectIds) {
    if (typeof id === 'string' && PROJECT_ID.test(id)) allowed.add(id);
  }

  const appMeta = user.app_metadata;
  if (appMeta && typeof appMeta === 'object') {
    if (typeof appMeta.project_id === 'string' && PROJECT_ID.test(appMeta.project_id)) {
      allowed.add(appMeta.project_id);
    }
    if (Array.isArray(appMeta.project_ids)) {
      for (const id of appMeta.project_ids) {
        if (typeof id === 'string' && PROJECT_ID.test(id)) allowed.add(id);
      }
    }
  }

  // เฉพาะโหมด memory (เดโม/ทดสอบบนเครื่อง) ที่ไม่ได้กำหนด membership หรือ app_metadata
  if (!allowed.size && repo.kind === 'memory' && user.id === 'demo' && !appMeta) {
    const fallback = config.lineDefaultProjectId || 'default';
    if (PROJECT_ID.test(fallback)) allowed.add(fallback);
  }

  if (!allowed.size) {
    throw httpError(403, 'บัญชีนี้ไม่มีสิทธิ์เข้าถึงโปรเจกต์ของแชทลูกค้า LINE');
  }
  return [...allowed].sort();
}

export async function resolveScopedProjectIds(repo, user, config, requestedProjectId) {
  const allowed = await resolveAllowedProjectIds(repo, user, config);
  if (requestedProjectId !== undefined && requestedProjectId !== null && requestedProjectId !== '') {
    const projectId = validProjectId(requestedProjectId);
    if (!allowed.includes(projectId)) {
      throw httpError(403, 'บัญชีนี้ไม่มีสิทธิ์เข้าถึงโปรเจกต์ที่ระบุ');
    }
    return [projectId];
  }
  return allowed;
}

export function toChannelDto(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    channelKey: row.channel_key,
    channelId: row.channel_id ?? null,
    displayName: row.display_name,
    basicId: row.basic_id ?? null,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toCustomerIdentityDto(row) {
  return {
    id: row.id,
    lineUserId: row.line_user_id,
    displayName: row.display_name ?? null,
    pictureUrl: row.picture_url ?? null,
    statusMessage: row.status_message ?? null,
    language: row.language ?? null,
    profileSyncedAt: row.profile_synced_at ?? null,
    linkedCustomerId: row.linked_customer_id ?? null,
  };
}

export function toConversationDto(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    channelId: row.channel_id,
    channel: row.channel ? toChannelDto(row.channel) : null,
    conversationType: row.conversation_type,
    status: row.status,
    customer: row.customer
      ? toCustomerIdentityDto(row.customer)
      : {
        id: row.customer_identity_id,
        lineUserId: row.line_user_id,
        displayName: null,
        pictureUrl: null,
        statusMessage: null,
        language: null,
        profileSyncedAt: null,
        linkedCustomerId: null,
      },
    lastMessage: row.last_message_id ? {
      id: row.last_message_id,
      direction: row.last_message_direction ?? null,
      messageType: row.last_message_type ?? null,
      preview: row.last_message_preview ?? null,
      occurredAt: row.last_message_at ?? null,
    } : null,
    lastMessageAt: row.last_message_at ?? null,
    lastInboundAt: row.last_inbound_at ?? null,
    unreadCount: row.unread_count ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toMessageDto(row) {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    projectId: row.project_id,
    channelId: row.channel_id,
    direction: row.direction,
    messageType: row.message_type,
    text: row.text_content ?? null,
    payload: row.payload ?? {},
    lineMessageId: row.line_message_id ?? null,
    clientRequestId: row.client_request_id ?? null,
    deliveryStatus: row.delivery_status,
    deliveryError: row.delivery_error ?? null,
    senderUserId: row.sender_user_id ?? null,
    occurredAt: row.occurred_at,
    sentAt: row.sent_at ?? null,
    createdAt: row.created_at,
  };
}

export async function listCustomerChatChannels(repo, user, config, query = {}) {
  const projectIds = await resolveScopedProjectIds(repo, user, config, query.projectId);
  let status;
  if (query.status !== undefined && query.status !== '') {
    if (!CHANNEL_STATUSES.has(query.status)) {
      throw httpError(400, 'status ของ channel ไม่ถูกต้อง');
    }
    status = query.status;
  }
  const channels = await repo.listLineChannels(projectIds, { status });
  return {
    projectIds,
    items: channels.map(toChannelDto),
  };
}

export async function listCustomerChatConversations(repo, user, config, query = {}) {
  const projectIds = await resolveScopedProjectIds(repo, user, config, query.projectId);
  let channelId;
  if (query.channelId !== undefined && query.channelId !== '') {
    channelId = validUuid(query.channelId, 'channelId');
    const accessibleChannels = await repo.listLineChannels(projectIds);
    if (!accessibleChannels.some((c) => c.id === channelId)) {
      throw httpError(403, 'ไม่มีสิทธิ์เข้าถึง LINE Channel ที่ระบุ');
    }
  }
  let status;
  if (query.status !== undefined && query.status !== '') {
    if (!CONVERSATION_STATUSES.has(query.status)) {
      throw httpError(400, 'status ของบทสนทนาไม่ถูกต้อง');
    }
    status = query.status;
  }
  const limit = parseLimit(query.limit, 20, 100);
  const cursor = decodeConversationCursor(query.cursor);

  const { items, hasMore } = await repo.listLineConversations({
    projectIds,
    channelId,
    status,
    limit,
    cursor,
  });
  const last = items.at(-1);
  return {
    items: items.map(toConversationDto),
    pageInfo: {
      limit,
      hasMore,
      nextCursor: hasMore && last
        ? encodeConversationCursor({ lastMessageAt: last.last_message_at, id: last.id })
        : null,
    },
  };
}

export async function getCustomerChatConversation(repo, user, config, conversationId, query = {}) {
  const id = validUuid(conversationId, 'conversationId');
  const projectIds = await resolveScopedProjectIds(repo, user, config, query.projectId);
  const conversation = await repo.getLineConversation(projectIds, id);
  if (!conversation) {
    throw httpError(404, 'ไม่พบบทสนทนาลูกค้า LINE');
  }
  return { conversation: toConversationDto(conversation) };
}

export async function listCustomerChatMessages(repo, user, config, conversationId, query = {}) {
  const id = validUuid(conversationId, 'conversationId');
  const projectIds = await resolveScopedProjectIds(repo, user, config, query.projectId);
  const limit = parseLimit(query.limit, 50, 100);
  const hasBefore = query.before !== undefined && query.before !== '';
  const hasAfter = query.after !== undefined && query.after !== '';
  if (hasBefore && hasAfter) {
    throw httpError(400, 'ไม่สามารถระบุ before และ after พร้อมกันได้');
  }
  const before = hasBefore ? decodeMessageCursor(query.before, 'before') : null;
  const after = hasAfter ? decodeMessageCursor(query.after, 'after') : null;

  const conversation = await repo.getLineConversation(projectIds, id);
  if (!conversation) {
    throw httpError(404, 'ไม่พบบทสนทนาลูกค้า LINE');
  }

  const { items, hasOlder, hasNewer } = await repo.listLineCustomerMessages({
    projectId: conversation.project_id,
    conversationId: conversation.id,
    limit,
    before,
    after,
  });
  const first = items[0];
  const last = items.at(-1);
  return {
    conversationId: conversation.id,
    projectId: conversation.project_id,
    channelId: conversation.channel_id,
    items: items.map(toMessageDto),
    pageInfo: {
      limit,
      hasOlder,
      olderCursor: hasOlder && first
        ? encodeMessageCursor({ occurredAt: first.occurred_at, id: first.id })
        : null,
      hasNewer,
      newerCursor: last
        ? encodeMessageCursor({ occurredAt: last.occurred_at, id: last.id })
        : null,
    },
  };
}
