import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { normalizePhone } from '../src/lib/phone.js';
import { verifySignature, explainLineError, createLineClient } from '../src/lib/line.js';
import { buildSummaryText, truncate, LINE_TEXT_LIMIT } from '../src/lib/message.js';
import { createMemoryRepo } from '../src/lib/repo.js';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/lib/config.js';

const SECRET = 'test-secret';

function fakeLine({ ok = true, error = '' } = {}) {
  const sent = [];
  return {
    sent,
    configured: true,
    async pushText(to, text) { sent.push({ to, text }); return ok ? { ok: true } : { ok: false, error }; },
    async getQuota() { return { ok: true, limit: 300, used: 12, groupMembers: 6 }; },
  };
}

async function startApp({ line = fakeLine(), settings = { line_group_id: 'Cgroup' } } = {}) {
  const repo = createMemoryRepo({
    customers: [{ id: 'c1', phone: '+66891111187', name: 'คุณธนพล', company: 'หจก. ธนพลก่อสร้าง' }],
    settings,
  });
  const config = { ...loadConfig({}), lineChannelSecret: SECRET, voicebotApiKey: 'vb-key' };
  const app = createApp({ config, repo, line });
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const req = (method, path, body, headers = {}) => fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', 'x-api-key': 'vb-key', ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  return { server, req, repo, line };
}

test('normalizePhone รองรับทุกรูปแบบเบอร์ไทย', () => {
  for (const p of ['089-111-1187', '0891111187', '+66 89 111 1187', '66891111187']) {
    assert.equal(normalizePhone(p), '+66891111187');
  }
  assert.equal(normalizePhone(''), '');
});

test('verifySignature ตรวจลายเซ็น LINE ถูกต้อง และปฏิเสธลายเซ็นผิด', () => {
  const body = Buffer.from('{"events":[]}');
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64');
  assert.equal(verifySignature(body, sig, SECRET), true);
  assert.equal(verifySignature(body, sig, 'wrong'), false);
  assert.equal(verifySignature(body, 'bad', SECRET), false);
});

test('explainLineError แปลโควตาหมดเป็นภาษาไทย', () => {
  assert.match(explainLineError(429, { message: 'You have reached your monthly limit.' }), /โควตา/);
  assert.match(explainLineError(401, {}), /token/);
});

test('buildSummaryText เลือกภาษาได้ และไม่เกิน 5,000 ตัวอักษร', () => {
  const call = { started_at: '2026-12-08T07:32:00Z', customer_type: 'new', caller_phone: '+66811114521', summary: 'สนใจแกรนิตดำ', summary_en: 'Interested in black granite' };
  const both = buildSummaryText(call, { lang: 'both' });
  assert.match(both, /สายเข้า 14:32 · ลูกค้าใหม่ · 081-111-4521/);
  assert.match(both, /Call 14:32 · New customer/);
  assert.doesNotMatch(buildSummaryText(call, { lang: 'th' }), /Interested/);
  assert.doesNotMatch(buildSummaryText(call, { lang: 'en', includePhone: false }), /081/);
  const long = buildSummaryText({ ...call, summary: 'ก'.repeat(9000) }, { lang: 'th' });
  assert.equal(long.length, LINE_TEXT_LIMIT);
  assert.equal(truncate('😀'.repeat(3000)).length <= LINE_TEXT_LIMIT, true);
});

test('pushText ของ LINE client ส่งข้อความและแปล error', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ message: 'You have reached your monthly limit.' }), { status: 429 });
  };
  const client = createLineClient({ accessToken: 't', fetchImpl });
  const r = await client.pushText('Cgroup', 'hello');
  assert.equal(calls[0].url, 'https://api.line.me/v2/bot/message/push');
  assert.deepEqual(calls[0].body, { to: 'Cgroup', messages: [{ type: 'text', text: 'hello' }] });
  assert.equal(r.ok, false);
  assert.match(r.error, /โควตา/);
});

test('ขั้นตอนเต็ม: วางสาย → ถอดความ → สรุป → ส่ง LINE สำเร็จ', async () => {
  const { server, req, line } = await startApp();
  try {
    const lookup = await (await req('GET', '/api/customers/lookup?phone=089-111-1187')).json();
    assert.equal(lookup.known, true);
    assert.equal(lookup.customer.name, 'คุณธนพล');

    const created = await req('POST', '/api/calls', { caller_phone: '089-111-1187', started_at: '2026-12-08T06:05:00Z' });
    assert.equal(created.status, 201);
    const call = await created.json();
    assert.equal(call.stage, 'received');
    assert.equal(call.customer_type, 'existing');

    const t = await (await req('PATCH', `/api/calls/${call.id}/transcript`, { transcript: [{ role: 'bot', text: 'สวัสดีค่ะ' }, { role: 'customer', text: 'สั่งเพิ่มครับ' }] })).json();
    assert.equal(t.stage, 'transcribed');

    const s = await (await req('PATCH', `/api/calls/${call.id}/summary`, { summary: 'สั่งคาราร่าเพิ่ม 45 ตร.ม.', summary_en: 'Ordered 45 sq.m. more Carrara', topic: 'สั่งซื้อเพิ่ม' })).json();
    assert.equal(s.stage, 'sent');
    assert.equal(line.sent.length, 1);
    assert.equal(line.sent[0].to, 'Cgroup');
    assert.match(line.sent[0].text, /สั่งคาราร่าเพิ่ม/);
  } finally { server.close(); }
});

test('ส่ง LINE ไม่สำเร็จ → stage failed พร้อมสาเหตุ แล้วกดส่งใหม่ได้', async () => {
  const line = fakeLine({ ok: false, error: 'โควตาข้อความ LINE ของเดือนนี้หมดแล้ว' });
  const { server, req } = await startApp({ line });
  try {
    const call = await (await req('POST', '/api/calls', { caller_phone: '0861117730' })).json();
    assert.equal(call.customer_type, 'new');
    const s = await (await req('PATCH', `/api/calls/${call.id}/summary`, { summary: 'สอบถามการขนส่ง' })).json();
    assert.equal(s.stage, 'failed');
    assert.match(s.line_error, /โควตา/);

    line.pushText = async () => ({ ok: true }); // ลูกค้าเติมโควตาแล้ว
    const retry = await (await req('POST', `/api/calls/${call.id}/push`, undefined)).json();
    assert.equal(retry.stage, 'sent');
    assert.equal(retry.line_error, null);
  } finally { server.close(); }
});

test('ยังไม่มี Group ID → failed พร้อมบอกให้เชิญบอทเข้ากลุ่ม', async () => {
  const { server, req } = await startApp({ settings: {} });
  try {
    const call = await (await req('POST', '/api/calls', { caller_phone: '0861117730' })).json();
    const s = await (await req('PATCH', `/api/calls/${call.id}/summary`, { summary: 'ทดสอบ' })).json();
    assert.equal(s.stage, 'failed');
    assert.match(s.line_error, /Group ID/);
  } finally { server.close(); }
});

test('webhook: ลายเซ็นผิดถูกปฏิเสธ, บอทเข้ากลุ่มแล้วจำ Group ID', async () => {
  const { server, req, repo } = await startApp({ settings: {} });
  try {
    const body = JSON.stringify({ events: [{ type: 'join', source: { type: 'group', groupId: 'Cnewgroup' } }] });
    const bad = await req('POST', '/api/line/webhook', body, { 'x-line-signature': 'nope' });
    assert.equal(bad.status, 401);
    const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64');
    const ok = await req('POST', '/api/line/webhook', body, { 'x-line-signature': sig });
    assert.equal(ok.status, 200);
    assert.equal(await repo.getSetting('line_group_id'), 'Cnewgroup');
  } finally { server.close(); }
});

test('API ของ voicebot ต้องมี x-api-key ที่ถูกต้อง', async () => {
  const { server, req } = await startApp();
  try {
    const r = await req('POST', '/api/calls', { caller_phone: '0811111111' }, { 'x-api-key': 'wrong' });
    assert.equal(r.status, 401);
    const missing = await req('PATCH', '/api/calls/nope/transcript', { transcript: [] });
    assert.equal(missing.status, 404);
  } finally { server.close(); }
});
