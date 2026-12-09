import { normalizePhone } from './phone.js';
import { buildSummaryText } from './message.js';
import { summarizeTranscript } from './summarizer.js';

// ขั้นตอนของแต่ละสาย: received → transcribed → summarized → sent | failed
// ทุกฟังก์ชันรับ repo และ line client เข้ามา เพื่อทดสอบได้โดยไม่ต้องต่อของจริง

export async function lookupCaller(repo, rawPhone) {
  const phone = normalizePhone(rawPhone);
  if (!phone) return { phone: '', customer: null };
  return { phone, customer: await repo.findCustomerByPhone(phone) };
}

// 1) วางสาย: บันทึกสายใหม่
export async function recordCall(repo, { caller_phone, started_at, ended_at }) {
  const { phone, customer } = await lookupCaller(repo, caller_phone);
  if (!phone) throw httpError(400, 'caller_phone ไม่ถูกต้อง');
  return repo.createCall({
    caller_phone: phone,
    customer_id: customer?.id ?? null,
    customer_type: customer ? 'existing' : 'new',
    started_at: started_at || new Date().toISOString(),
    ended_at: ended_at || null,
    stage: 'received',
  });
}

// 2) ถอดความเสร็จ
export async function saveTranscript(repo, id, transcript) {
  if (!Array.isArray(transcript)) throw httpError(400, 'transcript ต้องเป็น array ของ { role, text }');
  const clean = transcript
    .filter((t) => t && typeof t.text === 'string')
    .map((t) => ({ role: t.role === 'bot' ? 'bot' : 'customer', text: t.text }));
  await mustExist(repo, id);
  return repo.updateCall(id, { transcript: clean, stage: 'transcribed' });
}

// 3) สรุปเสร็จ แล้วส่งเข้า LINE ต่อทันที
export async function saveSummaryAndPush(repo, line, id, body) {
  if (!body?.summary && !body?.summary_en) throw httpError(400, 'ต้องมี summary หรือ summary_en อย่างน้อย 1 ช่อง');
  await mustExist(repo, id);
  const patch = { stage: 'summarized', line_error: null };
  for (const k of ['summary', 'summary_en', 'topic', 'caller_name', 'caller_company']) {
    if (typeof body[k] === 'string') patch[k] = body[k].trim();
  }
  await repo.updateCall(id, patch);
  return pushToLine(repo, line, id);
}

// 3.5) สรุปจาก transcript อัตโนมัติ แล้วส่งเข้า LINE ทันที
export async function autoSummarizeAndPush(repo, line, config, id, { fetchImpl } = {}) {
  const call = await mustExist(repo, id);
  if (!Array.isArray(call.transcript) || call.transcript.length === 0) {
    throw httpError(400, 'สายนี้ยังไม่มีบทสนทนา');
  }
  const customer = call.caller_phone ? await repo.findCustomerByPhone(call.caller_phone) : null;
  const result = await summarizeTranscript(call.transcript, { customer, config, fetchImpl });
  return saveSummaryAndPush(repo, line, id, result);
}

// 4) ส่งเข้า LINE (ใช้ทั้งตอนสรุปเสร็จ และปุ่ม "ส่งใหม่" ในหน้าสถานะงาน)
export async function pushToLine(repo, line, id) {
  const call = await mustExist(repo, id);
  if (!call.summary && !call.summary_en) throw httpError(409, 'สายนี้ยังไม่มีสรุป');

  const groupId = await repo.getSetting('line_group_id');
  const prefs = (await repo.getSetting('summary_prefs')) || {};
  if (!line.configured || !groupId) {
    return repo.updateCall(id, {
      stage: 'failed',
      line_error: !line.configured ? 'ยังไม่ได้ใส่ Channel access token ของ LINE' : 'ยังไม่ได้เชิญบอทเข้ากลุ่ม LINE (ยังไม่มี Group ID)',
    });
  }

  const text = buildSummaryText(call, { lang: prefs.lang || 'both', includePhone: prefs.includePhone !== false });
  const result = await line.pushText(groupId, text);
  return repo.updateCall(id, result.ok
    ? { stage: 'sent', line_error: null }
    : { stage: 'failed', line_error: result.error });
}

async function mustExist(repo, id) {
  const call = await repo.getCall(id);
  if (!call) throw httpError(404, 'ไม่พบสายนี้');
  return call;
}

export function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}
