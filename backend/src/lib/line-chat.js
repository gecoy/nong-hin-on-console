import { LINE_TEXT_LIMIT } from './message.js';
import { httpError } from './pipeline.js';

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const CHAT_GROUP_KEY = 'line_chat_group_id';

export function isLineChatAdmin(user) {
  return user?.app_metadata?.line_chat_admin === true;
}

export async function getLineChatGroup(repo, line) {
  const id = await repo.getSetting(CHAT_GROUP_KEY);
  if (!id || !line.configured) return null;
  const name = await line.getGroupName(id).catch(() => null);
  return name ? { id, name } : null;
}

export async function listLineChat(repo, groupId) {
  if (!groupId || groupId !== await repo.getSetting(CHAT_GROUP_KEY)) {
    throw httpError(409, 'กลุ่ม LINE เปลี่ยนแล้ว กรุณาโหลดหน้าตั้งค่าใหม่');
  }
  return (await repo.listLineMessages(groupId)).reverse();
}

export async function sendLineChat(repo, line, input) {
  const text = typeof input?.text === 'string' ? input.text.trim() : '';
  if (!text || text.length > LINE_TEXT_LIMIT || !UUID.test(input?.requestId || '')) {
    throw httpError(400, `กรุณาพิมพ์ข้อความ 1–${LINE_TEXT_LIMIT.toLocaleString('en-US')} ตัวอักษร`);
  }
  const groupId = await repo.getSetting(CHAT_GROUP_KEY);
  if (!line.configured || !groupId || input.groupId !== groupId) {
    throw httpError(409, 'ยังส่งไปยังกลุ่มนี้ไม่ได้ กรุณาโหลดหน้าตั้งค่าใหม่');
  }

  const id = `out:${input.requestId.toLowerCase()}`;
  const row = await repo.rememberLineMessage({
    id, group_id: groupId, direction: 'outgoing', body: text,
    occurred_at: new Date().toISOString(), delivered: false,
  });
  if (row.group_id !== groupId || row.body !== text) {
    throw httpError(409, 'ข้อความถูกเปลี่ยน กรุณาลองส่งข้อความนี้อีกครั้ง');
  }
  if (row.delivered) return;
  // LINE remembers accepted retry keys for 24 hours.
  if (Date.now() - Date.parse(row.occurred_at) >= 24 * 60 * 60 * 1000) {
    throw httpError(409, 'คำขอส่งหมดเวลา กรุณาเช็กข้อความในกลุ่ม LINE ก่อนส่งใหม่');
  }
  const result = await line.pushText(groupId, text, input.requestId);
  if (!result.ok) throw httpError(502, result.error || 'ส่งข้อความไม่สำเร็จ');
  await repo.markLineMessageDelivered(id);
}

export async function receiveLineChat(repo, events) {
  const textEvents = events.filter((event) => event?.source?.type === 'group' && (
    (event.type === 'message' && event.message?.type === 'text') || event.type === 'unsend'
  ));
  if (!textEvents.length) return;
  const groupId = await repo.getSetting(CHAT_GROUP_KEY);
  if (!groupId) return;

  for (const event of textEvents) {
    if (event.source.groupId !== groupId || !Number.isFinite(event.timestamp)) continue;
    const messageId = event.type === 'unsend' ? event.unsend?.messageId : event.message.id;
    const body = event.type === 'unsend' ? null : event.message.text;
    if (typeof messageId !== 'string' || (body !== null && typeof body !== 'string')) continue;
    const row = {
      id: `in:${groupId}:${messageId}`,
      direction: 'incoming',
      group_id: groupId,
      body,
      occurred_at: new Date(event.timestamp).toISOString(),
    };
    if (body === null) await repo.unsendLineMessage(row);
    else await repo.rememberLineMessage(row);
  }
}
