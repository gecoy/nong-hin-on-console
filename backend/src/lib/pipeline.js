import { randomUUID } from 'node:crypto';
import { normalizePhone } from './phone.js';
import { buildSummaryText } from './message.js';
import { summarizeTranscript } from './summarizer.js';

const ENQUIRY_FIELDS = ['name', 'company', 'stone_type', 'size', 'quantity', 'delivery_location'];
const COMPANY_PLACEHOLDER = /^(?:ใน)?(?:นาม)?\s*(?:บริษัท|บจก\.?|company|นิติบุคคล)$/i;

export function cleanEnquiry(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const enquiry = {};
  for (const field of ENQUIRY_FIELDS) {
    const value = input[field];
    if (typeof value === 'string' && value.trim()) enquiry[field] = value.trim();
  }
  // ลูกค้าตอบแค่ "ในนามบริษัท" แต่ไม่บอกชื่อบริษัท ไม่นับเป็นชื่อบริษัท
  if (enquiry.company && COMPANY_PLACEHOLDER.test(enquiry.company)) delete enquiry.company;
  return enquiry;
}

// ขั้นตอนของแต่ละสาย: received → transcribed → summarized → sent | failed
// ทุกฟังก์ชันรับ repo และ line client เข้ามา เพื่อทดสอบได้โดยไม่ต้องต่อของจริง

export async function lookupCaller(repo, rawPhone) {
  const phone = normalizePhone(rawPhone);
  if (!phone) return { phone: '', customer: null };
  return { phone, customer: await repo.findCustomerByPhone(phone) };
}

// 1) วางสาย: บันทึกสายใหม่
export async function recordCall(repo, { caller_phone, started_at, ended_at }, { id, transcript } = {}) {
  const { phone, customer } = await lookupCaller(repo, caller_phone);
  if (!/^\+66[1-9]\d{7,8}$/.test(phone)) throw httpError(400, 'caller_phone ต้องเป็นเบอร์ผู้โทรจริง');
  return repo.createCall({
    ...(id ? { id } : {}),
    caller_phone: phone,
    ...(customer?.name ? { caller_name: customer.name } : {}),
    ...(customer?.company ? { caller_company: customer.company } : {}),
    customer_id: customer?.id ?? null,
    customer_type: customer ? 'existing' : 'new',
    started_at: started_at || new Date().toISOString(),
    ended_at: ended_at || null,
    ...(transcript ? { transcript, stage: 'transcribed' } : { stage: 'received' }),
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
  const call = await mustExist(repo, id);
  const patch = { stage: 'summarized', line_error: null };
  for (const k of ['summary', 'summary_en', 'topic', 'caller_name', 'caller_company']) {
    if (typeof body[k] === 'string') patch[k] = body[k].trim();
  }
  const captured = cleanEnquiry(body.enquiry);
  if (Object.keys(captured).length) {
    const enquiry = { ...call.enquiry, ...captured };
    patch.enquiry = enquiry;
    if (enquiry.name) patch.caller_name = enquiry.name;
    if (enquiry.company) patch.caller_company = enquiry.company;
  }
  await repo.updateCall(id, patch);
  return pushToLine(repo, line, id);
}

// 3.5) สรุปจาก transcript อัตโนมัติ แล้วส่งเข้า LINE ทันที
// ถ้า Botnoi ส่งสรุปมา (summary.summary / summary.summary_en) ใช้ของ Botnoi และไม่เรียก AI ของเราซ้ำ
export async function autoSummarizeAndPush(repo, line, config, id, { fetchImpl, enquiry, summary } = {}) {
  const call = await mustExist(repo, id);
  if (!Array.isArray(call.transcript) || call.transcript.length === 0) {
    throw httpError(400, 'สายนี้ยังไม่มีบทสนทนา');
  }
  const customer = call.caller_phone ? await repo.findCustomerByPhone(call.caller_phone) : null;
  const captured = { ...cleanEnquiry(call.enquiry), ...cleanEnquiry(enquiry) };
  const fromBotnoi = Boolean(summary?.summary || summary?.summary_en);
  const result = await summarizeTranscript(call.transcript, {
    customer, enquiry: captured, config: fromBotnoi ? {} : config, fetchImpl,
  });
  if (fromBotnoi) {
    result.summary = summary.summary || result.summary;
    result.summary_en = summary.summary_en || result.summary_en;
  }
  return saveSummaryAndPush(repo, line, id, { ...result, enquiry: captured });
}

export async function submitCallRecord(repo, line, config, body, { fetchImpl } = {}) {
  const hasSummary = [body.summary, body.summary_en].some((value) => typeof value === 'string' && value.trim());
  const hasTranscript = Array.isArray(body.transcript) && body.transcript.some((item) =>
    typeof item?.text === 'string' && item.text.trim());
  if (!hasSummary && !hasTranscript) {
    throw httpError(400, 'ต้องระบุ summary, summary_en หรือ transcript ที่มีข้อความอย่างน้อย 1 อย่าง');
  }

  const call = await recordCall(repo, { ...body, ended_at: body.ended_at || new Date().toISOString() });
  if (hasTranscript) await saveTranscript(repo, call.id, body.transcript);
  if (hasSummary) return saveSummaryAndPush(repo, line, call.id, body);
  return autoSummarizeAndPush(repo, line, config, call.id, { enquiry: body.enquiry, fetchImpl });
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

  const text = buildSummaryText(call, {
    lang: prefs.lang || 'both', includePhone: prefs.includePhone !== false, includeDetails: prefs.includeDetails !== false,
  });
  const result = await line.pushText(groupId, text);
  if (result.ok) await rememberPushedMessage(repo, groupId, text);
  return repo.updateCall(id, result.ok
    ? { stage: 'sent', line_error: null }
    : { stage: 'failed', line_error: result.error });
}

// เก็บข้อความที่ระบบส่งเข้ากลุ่ม ให้แชทกลุ่ม LINE ในหน้าตั้งค่าเห็นด้วย (ถ้าเป็นกลุ่มเดียวกัน)
export async function rememberPushedMessage(repo, groupId, text) {
  try {
    if (!repo.rememberLineMessage || (await repo.getSetting('line_chat_group_id')) !== groupId) return;
    await repo.rememberLineMessage({
      id: `out:push:${randomUUID()}`, group_id: groupId, direction: 'outgoing',
      body: text, occurred_at: new Date().toISOString(), delivered: true,
    });
  } catch (error) {
    console.error('บันทึกข้อความ LINE ลงแชทกลุ่มไม่สำเร็จ', error);
  }
}

async function mustExist(repo, id) {
  const call = await repo.getCall(id);
  if (!call) throw httpError(404, 'ไม่พบสายนี้');
  return call;
}

export function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}
