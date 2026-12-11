import { createHash } from 'node:crypto';
import { autoSummarizeAndPush, cleanEnquiry, httpError, recordCall } from './pipeline.js';

const TURN = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\s+(?:\[turn=[^\]]+\]\s+)?(Bot|User):\s*/;

function analysisValues(analysis) {
  const values = new Map();
  if (analysis?.status !== 'succeeded' || !Array.isArray(analysis.fields)) return values;
  for (const field of analysis.fields) {
    if (field?.status === 'extracted' && typeof field.value === 'string' && field.value.trim()) {
      values.set(field.name, field.value.trim());
    }
  }
  return values;
}

// สรุปที่ Botnoi เขียนให้ (ช่อง Analysis: call_summary_th, call_summary_en) ไม่เกิน 3,000 ตัวอักษรต่อภาษา
function parseSummary(analysis) {
  const values = analysisValues(analysis);
  const pick = (name) => values.get(name)?.slice(0, 3000);
  return { summary: pick('call_summary_th'), summary_en: pick('call_summary_en') };
}

function parseAnalysis(analysis) {
  const values = analysisValues(analysis);

  const enquiry = {};
  for (const [source, target] of [
    ['customer_name', 'name'],
    ['customer_company', 'company'],
    ['stone_type', 'stone_type'],
    ['delivery_location', 'delivery_location'],
  ]) {
    if (values.has(source)) enquiry[target] = values.get(source);
  }
  for (const part of (values.get('size_and_quantity') || '').split(/[|\r\n]+/)) {
    const match = /^\s*(ขนาด|จำนวน)\s*[:：]\s*(.+?)\s*$/.exec(part);
    if (match?.[2]?.trim()) enquiry[match[1] === 'ขนาด' ? 'size' : 'quantity'] = match[2].trim();
  }
  return enquiry;
}

function parseConversationLog(log) {
  const transcript = [];
  let current;
  for (const line of log.split(/\r?\n/)) {
    const prefix = TURN.exec(line);
    if (prefix) {
      current = { role: prefix[1] === 'Bot' ? 'bot' : 'customer', text: line.slice(prefix[0].length) };
      transcript.push(current);
    } else if (current && line.trim()) {
      current.text += '\n' + line;
    }
  }
  const turns = transcript.filter(({ text }) => text.trim() && text.trim() !== '[ผู้ใช้พูดแทรกก่อนพูดจบ]');
  const merged = [];
  for (const turn of turns) {
    const last = merged.at(-1);
    if (last?.role === 'customer' && turn.role === 'customer' && turn.text.startsWith(last.text)) {
      merged[merged.length - 1] = turn;
    } else {
      merged.push(turn);
    }
  }
  return merged;
}

async function rememberNewCustomer(repo, call, enquiry) {
  if (!call || call.customer_type !== 'new' || call.customer_id || !enquiry.name) return;
  const customer = await repo.ensureCustomer({
    phone: call.caller_phone,
    name: enquiry.name,
    company: enquiry.company || null,
  });
  await repo.updateCall(call.id, { customer_id: customer.id });
}

export async function ingestBotnoiCall(repo, line, config, body = {}) {
  if (typeof body.conversation_id !== 'string' || !body.conversation_id.trim()
    || typeof body.agent_id !== 'string' || !body.agent_id.trim()) {
    throw httpError(400, 'ต้องระบุ conversation_id และ agent_id');
  }

  const enquiry = cleanEnquiry(parseAnalysis(body.analysis));
  if (typeof body.callerNumber !== 'string' || !body.callerNumber.trim()) {
    const fields = Object.keys(enquiry);
    return {
      status: 200,
      body: { ignored: 'missing_caller_number', ...(fields.length ? { enquiry_fields: fields } : {}) },
    };
  }
  const transcript = typeof body.conversation_log === 'string' ? parseConversationLog(body.conversation_log) : [];
  if (!transcript.some(({ role }) => role === 'customer')) {
    return { status: 200, body: { ignored: 'empty_customer_transcript' } };
  }
  const start = Date.parse(body.start_time);
  const end = Date.parse(body.end_time);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    throw httpError(400, 'start_time หรือ end_time ไม่ถูกต้อง');
  }

  // Use the existing calls primary key to claim an event across server instances.
  const hash = createHash('sha256').update(JSON.stringify(['botnoi', body.agent_id, body.conversation_id])).digest('hex');
  const id = [hash.slice(0, 8), hash.slice(8, 12), hash.slice(12, 16), hash.slice(16, 20), hash.slice(20, 32)].join('-');
  try {
    await recordCall(repo, {
      caller_phone: body.callerNumber,
      started_at: new Date(start).toISOString(),
      ended_at: new Date(end).toISOString(),
    }, { id, transcript });
  } catch (error) {
    if (error.code !== '23505') throw error;
    if (enquiry.name) await rememberNewCustomer(repo, await repo.getCall(id), enquiry);
    return { status: 200, body: { id, duplicate: true } };
  }

  const call = await autoSummarizeAndPush(repo, line, config, id, { enquiry, summary: parseSummary(body.analysis) });
  await rememberNewCustomer(repo, call, enquiry);
  return { status: 201, body: { id, stage: call.stage } };
}
