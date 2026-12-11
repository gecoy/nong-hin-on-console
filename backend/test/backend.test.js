import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { normalizePhone } from '../src/lib/phone.js';
import { verifySignature, explainLineError, createLineClient } from '../src/lib/line.js';
import { buildSummaryText, truncate, LINE_TEXT_LIMIT } from '../src/lib/message.js';
import { createMemoryRepo } from '../src/lib/repo.js';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/lib/config.js';
import { summarizeTranscript } from '../src/lib/summarizer.js';

const SECRET = 'test-secret';

function fakeLine({ ok = true, error = '' } = {}) {
  const sent = [];
  return {
    sent,
    configured: true,
    async pushText(to, text) { sent.push({ to, text }); return ok ? { ok: true } : { ok: false, error }; },
    async getQuota() { return { ok: true, limit: 300, used: 12, groupMembers: 6 }; },
    async getGroupName() { return 'กลุ่มทดสอบ'; },
  };
}

async function startApp({ line = fakeLine(), settings = { line_group_id: 'Cgroup' }, getUserFromToken } = {}) {
  const repo = createMemoryRepo({
    customers: [{ id: 'c1', phone: '+66891111187', name: 'คุณธนพล', company: 'หจก. ธนพลก่อสร้าง' }],
    settings,
  });
  if (getUserFromToken) repo.getUserFromToken = getUserFromToken;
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

test('แอดมินส่งข้อความไปยัง LINE กลุ่มที่ผูกไว้และเปิดประวัติได้', async () => {
  const { server, req, line } = await startApp({
    settings: { line_group_id: 'Cgroup', line_chat_group_id: 'Cfixed' },
    getUserFromToken: async (token) => ({
      id: token,
      app_metadata: { line_chat_admin: token === 'admin' },
      user_metadata: { line_chat_admin: true },
    }),
  });
  const route = '/api/line/chat';
  const admin = { Authorization: 'Bearer admin' };
  const input = { text: ' สวัสดีฝ่ายขาย ', groupId: 'Cfixed', requestId: crypto.randomUUID() };
  try {
    assert.equal((await req('POST', route, input, { Authorization: 'Bearer staff' })).status, 403);
    assert.equal((await req('GET', route + '?group=Cfixed', undefined, { Authorization: 'Bearer staff' })).status, 403);
    const staffStatus = await req('GET', '/api/line/status', undefined, { Authorization: 'Bearer staff' });
    assert.equal('chatGroup' in await staffStatus.json(), false);
    const adminStatus = await req('GET', '/api/line/status', undefined, admin);
    assert.deepEqual((await adminStatus.json()).chatGroup, { id: 'Cfixed', name: 'กลุ่มทดสอบ' });
    assert.equal((await req('POST', route, { ...input, groupId: 'Cgroup' }, admin)).status, 409);
    assert.equal((await req('POST', route, { ...input, text: ' '.repeat(3) }, admin)).status, 400);
    assert.equal((await req('POST', route, { ...input, text: 'ก'.repeat(5001) }, admin)).status, 400);
    assert.equal((await req('POST', route, input, admin)).status, 200);
    assert.equal((await req('POST', route, input, admin)).status, 200);
    assert.deepEqual(line.sent, [{ to: 'Cfixed', text: 'สวัสดีฝ่ายขาย' }]);
    const response = await req('GET', route + '?group=Cfixed', undefined, admin);
    const history = (await response.json()).messages;
    assert.equal(history.length, 1);
    assert.equal(history[0].direction, 'outgoing');
    assert.equal(history[0].body, 'สวัสดีฝ่ายขาย');
  } finally { server.close(); }
});

test('LINE ตอบ 409 พร้อม request ID เดิมแล้วถือว่ารับข้อความนั้นไปแล้ว', async () => {
  const key = crypto.randomUUID();
  const client = createLineClient({
    accessToken: 'test-token',
    fetchImpl: async (_url, { headers }) => {
      assert.equal(headers['X-Line-Retry-Key'], key);
      return new Response('{}', { status: 409, headers: { 'X-Line-Accepted-Request-Id': 'first-request' } });
    },
  });
  assert.deepEqual(await client.pushText('Cgroup', 'ทดสอบ', key), { ok: true });
});

test('LINE webhook เก็บข้อความเฉพาะกลุ่มแชท ตัดการส่งซ้ำและเคารพการยกเลิกข้อความ', async () => {
  const { server, req } = await startApp({
    settings: { line_group_id: 'Cfixed', line_chat_group_id: 'Cfixed' },
    getUserFromToken: async () => ({ id: 'admin', app_metadata: { line_chat_admin: true } }),
  });
  const message = {
    source: { type: 'group', groupId: 'Cfixed' },
    type: 'message',
    timestamp: 1796883590472,
    message: { type: 'text', id: 'm1', text: 'รับทราบค่ะ' },
  };
  const sendWebhook = (events) => {
    const body = JSON.stringify({ events });
    const signature = crypto.createHmac('sha256', SECRET).update(body).digest('base64');
    return req('POST', '/api/line/webhook', body, { 'x-line-signature': signature });
  };
  const read = async () => (await (await req('GET', '/api/line/chat?group=Cfixed')).json()).messages;
  try {
    assert.equal((await sendWebhook([message, message, { ...message, source: { type: 'group', groupId: 'Cother' } }])).status, 200);
    assert.deepEqual((await read()).map(({ direction, body }) => [direction, body]), [['incoming', 'รับทราบค่ะ']]);
    assert.equal((await sendWebhook([{ ...message, type: 'unsend', unsend: { messageId: 'm1' } }, message])).status, 200);
    assert.deepEqual(await read(), []);
  } finally { server.close(); }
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

test('Botnoi webhook บันทึกสายโทรศัพท์และส่ง LINE ครั้งเดียวเมื่อส่ง webhook ซ้ำ', async () => {
  const { server, req, repo, line } = await startApp();
  const payload = {
    agent_id: 'agt_test',
    conversation_id: 'oc_test',
    status: 'canceled',
    callerNumber: '0891111187',
    start_time: '2026-12-10T11:36:36+07:00',
    end_time: '2026-12-10T11:37:01+07:00',
    conversation_log: [
      '2026-12-10 11:36:48 [turn=t1] Bot: สวัสดีค่ะ',
      '',
      '2026-12-10 11:36:54 User: ขอซื้อหิน',
      '2026-12-10 11:36:56 [turn=t2] Bot: [ผู้ใช้พูดแทรกก่อนพูดจบ]',
      '2026-12-10 11:36:56 User: ขอซื้อหินแกรนิตดำ 20 แผ่น',
    ].join('\n'),
    analysis: { status: 'skipped', fields: [] },
  };
  try {
    const webhook = '/api/botnoi/webhook';
    const rejected = await req('POST', webhook, payload, { 'x-api-key': 'wrong' });
    assert.equal(rejected.status, 401);
    const responses = await Promise.all([req('POST', webhook, payload), req('POST', webhook, payload)]);
    assert.deepEqual(responses.map(({ status }) => status).sort(), [200, 201]);
    const results = await Promise.all(responses.map((response) => response.json()));
    const created = results.find(({ stage }) => stage === 'sent');
    assert.deepEqual(results.find(({ duplicate }) => duplicate), { id: created.id, duplicate: true });
    const call = await repo.getCall(created.id);
    assert.equal(call.caller_phone, '+66891111187');
    assert.equal(call.customer_type, 'existing');
    assert.equal(call.started_at, '2026-12-10T04:36:36.000Z');
    assert.deepEqual(call.transcript, [
      { role: 'bot', text: 'สวัสดีค่ะ' },
      { role: 'customer', text: 'ขอซื้อหินแกรนิตดำ 20 แผ่น' },
    ]);
    assert.equal(line.sent.length, 1);
    assert.match(line.sent[0].text, /ขอซื้อหินแกรนิตดำ 20 แผ่น/);
  } finally { server.close(); }
});

test('Botnoi webhook ข้าม Preview ที่ไม่มีเบอร์และสายที่ไม่มีคำพูดผู้โทร', async () => {
  const { server, req, repo, line } = await startApp();
  const payload = { agent_id: 'agt_test', conversation_id: 'conv-web-test' };
  try {
    const preview = await req('POST', '/api/botnoi/webhook', payload);
    assert.equal(preview.status, 200);
    assert.deepEqual(await preview.json(), { ignored: 'missing_caller_number' });
    const silent = await req('POST', '/api/botnoi/webhook', {
      ...payload,
      callerNumber: '0891111187',
      conversation_log: '2026-12-10 11:36:48 [turn=t1] Bot: สวัสดีค่ะ',
    });
    assert.equal(silent.status, 200);
    assert.deepEqual(await silent.json(), { ignored: 'empty_customer_transcript' });
    assert.equal((await repo.listCallsByPhone('+66891111187')).length, 0);
    assert.equal(line.sent.length, 0);
  } finally { server.close(); }
});

test('Botnoi webhook แปลงผล Analysis เป็นรายละเอียดสายโดยเว้นค่าที่ไม่มี', async () => {
  const { server, req, repo, line } = await startApp();
  const fields = [
    { name: 'customer_name', status: 'not_found', value: null },
    { name: 'customer_company', status: 'extracted', value: 'บริษัททดสอบ' },
    { name: 'stone_type', status: 'extracted', value: 'หินแกรนิต' },
    { name: 'size_and_quantity', status: 'extracted', value: 'ขนาด: 20 × 20 ซม. | จำนวน: 5 แผ่น' },
    { name: 'delivery_location', status: 'extracted', value: 'ชลบุรี' },
  ];
  const details = {
    company: 'บริษัททดสอบ',
    stone_type: 'หินแกรนิต',
    size: '20 × 20 ซม.',
    quantity: '5 แผ่น',
    delivery_location: 'ชลบุรี',
  };
  const payload = {
    agent_id: 'agt_test',
    conversation_id: 'oc_analysis_test',
    start_time: '2026-12-10T13:19:50+07:00',
    end_time: '2026-12-10T13:22:13+07:00',
    conversation_log: '2026-12-10 13:20:04 User: สนใจหินแกรนิตครับ',
    analysis: { status: 'succeeded', fields },
  };
  const webhook = '/api/botnoi/webhook';
  try {
    const preview = await req('POST', webhook, payload);
    assert.equal(preview.status, 200);
    const ignored = await preview.json();
    assert.equal(ignored.ignored, 'missing_caller_number');
    assert.deepEqual(ignored.enquiry_fields.sort(), Object.keys(details).sort());
    assert.equal(line.sent.length, 0);

    const response = await req('POST', webhook, { ...payload, callerNumber: '0892223333' });
    assert.equal(response.status, 201);
    const saved = await repo.getCall((await response.json()).id);
    assert.equal(saved.caller_name ?? null, null);
    assert.equal(saved.caller_company, details.company);
    assert.deepEqual(saved.enquiry, details);
    assert.equal(saved.stage, 'sent');
    assert.equal(await repo.findCustomerByPhone('+66892223333'), null);
    for (const value of Object.values(details)) assert.ok(line.sent[0].text.includes(value), value);

    const withName = await req('POST', webhook, {
      ...payload,
      conversation_id: 'oc_analysis_named_test',
      callerNumber: '0892223333',
      analysis: { status: 'succeeded', fields: [
        ...fields.slice(1),
        { name: 'customer_name', status: 'extracted', value: 'คุณมะลิ' },
      ] },
    });
    const named = await repo.getCall((await withName.json()).id);
    assert.equal(named.caller_name, 'คุณมะลิ');
    assert.equal(named.enquiry.name, 'คุณมะลิ');
    assert.equal(named.customer_type, 'new');
    const customer = await repo.findCustomerByPhone('+66892223333');
    assert.equal(customer.name, 'คุณมะลิ');
    assert.equal(customer.company, details.company);
    assert.equal(named.customer_id, customer.id);
    assert.match(line.sent[1].text, /คุณมะลิ/);

    const lookup = await req('GET', '/api/customers/lookup?phone=0892223333');
    assert.equal((await lookup.json()).customer.name, 'คุณมะลิ');

    const following = await req('POST', webhook, {
      ...payload,
      conversation_id: 'oc_analysis_following_call',
      callerNumber: '0892223333',
      analysis: { status: 'succeeded', fields: [
        { name: 'customer_name', status: 'extracted', value: 'ชื่อผู้ติดต่ออีกคน' },
      ] },
    });
    assert.equal(following.status, 201);
    const returning = await repo.getCall((await following.json()).id);
    assert.equal(returning.customer_type, 'existing');
    assert.equal(returning.customer_id, named.customer_id);
    assert.equal((await repo.findCustomerByPhone('+66892223333')).name, 'คุณมะลิ');
  } finally { server.close(); }
});

test('MCP tools/list คืนรายชื่อเครื่องมือทั้งหมดและตรวจ x-api-key', async () => {
  const { server, req } = await startApp();
  try {
    const unauthorized = await req('POST', '/api/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, { 'x-api-key': 'wrong' });
    assert.equal(unauthorized.status, 401);

    const res = await req('POST', '/api/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' });
    assert.equal(res.status, 200);
    const data = await res.json();
    const names = data.result.tools.map((t) => t.name);
    assert.deepEqual(names, ['get_agent_profile', 'search_products', 'lookup_customer', 'get_recent_calls_by_phone', 'submit_call_record']);

    const getRes = await req('GET', '/api/mcp');
    assert.equal(getRes.status, 200);
    const getData = await getRes.json();
    assert.deepEqual(getData.tools.map((tool) => tool.name), names);
  } finally { server.close(); }
});

test('staff จัดการสินค้า และ MCP ค้นได้เฉพาะสินค้าที่เปิดใช้งาน', async () => {
  const { server, req } = await startApp();
  try {
    const input = { name: 'แกรนิตดำ', category: 'หินแกรนิต', description: 'ผิวขัดเงา', enabled: true };
    const created = await req('POST', '/api/products', input);
    assert.equal(created.status, 201);
    const product = await created.json();
    const search = async () => {
      const res = await req('POST', '/api/mcp', { jsonrpc: '2.0', id: 7, method: 'tools/call', params: {
        name: 'search_products', arguments: { query: 'แกรนิต ขัดเงา' },
      } });
      return JSON.parse((await res.json()).result.content[0].text).products;
    };
    assert.deepEqual((await search()).map(({ id }) => id), [product.id]);
    assert.equal((await req('PUT', `/api/products/${product.id}`, { ...input, enabled: false })).status, 200);
    assert.deepEqual(await search(), []);
    assert.equal((await (await req('GET', '/api/products')).json())[0].enabled, false);
    assert.equal((await req('POST', '/api/products', { ...input, name: '' })).status, 400);
  } finally { server.close(); }
});

test('เวลาทำการและการเตือนนาทีเก็บที่ backend ใช้ร่วมกันทุกเครื่อง', async () => {
  const { server, req } = await startApp();
  try {
    const first = await (await req('GET', '/api/settings/workspace')).json();
    assert.equal(first.schedule.mon.on, true);
    assert.equal(first.schedule.sun.on, false);
    assert.equal(first.lowMinutes, 100);
    const schedule = { ...first.schedule, sat: { on: true, open: '09:00', close: '12:00' } };
    const saved = await req('PUT', '/api/settings/workspace', { schedule, lowMinutes: 50 });
    assert.equal(saved.status, 200);
    const again = await (await req('GET', '/api/settings/workspace')).json();
    assert.deepEqual(again.schedule.sat, { on: true, open: '09:00', close: '12:00' });
    assert.equal(again.lowMinutes, 50);
    const bad = { ...schedule, mon: { on: true, open: '18:00', close: '09:00' } };
    assert.equal((await req('PUT', '/api/settings/workspace', { schedule: bad, lowMinutes: 50 })).status, 400);
    assert.equal((await req('PUT', '/api/settings/workspace', { schedule, lowMinutes: -1 })).status, 400);
  } finally { server.close(); }
});

test('MCP อ่านโปรไฟล์ที่พนักงานบันทึก และสถานะฝ่ายขายบันทึกแยกจากสถานะสาย', async () => {
  const { server, req, repo } = await startApp();
  try {
    const profile = { greeting: 'สวัสดีค่ะ', persona: 'สุภาพ', instructions: 'ถามรายละเอียดทีละข้อ' };
    assert.equal((await req('PUT', '/api/agent-profile', profile)).status, 200);
    const res = await req('POST', '/api/mcp', { jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'get_agent_profile' } });
    assert.deepEqual(JSON.parse((await res.json()).result.content[0].text), profile);
    const customer = await repo.ensureCustomer({ name: 'ลูกค้าทดสอบ', phone: '+66809999999' });
    const url = `/api/customer-follow-ups/${customer.id}`;
    assert.equal((await req('PUT', url, { status: 'sent' })).status, 400);
    assert.equal((await req('PUT', url, { status: 'quoted' })).status, 200);
    assert.deepEqual(await (await req('GET', '/api/customer-follow-ups')).json(), { [customer.id]: 'quoted' });
  } finally { server.close(); }
});

test('MCP tools/call lookup_customer เจอลูกค้าเก่า +66891111187', async () => {
  const { server, req } = await startApp();
  try {
    const res = await req('POST', '/api/mcp', {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'lookup_customer', arguments: { phone: '089-111-1187' } },
    });
    assert.equal(res.status, 200);
    const rpc = await res.json();
    assert.equal(rpc.result.isError, false);
    const payload = JSON.parse(rpc.result.content[0].text);
    assert.equal(payload.known, true);
    assert.equal(payload.phone, '+66891111187');
    assert.equal(payload.customer.name, 'คุณธนพล');
    assert.equal(payload.customer.company, 'หจก. ธนพลก่อสร้าง');
  } finally { server.close(); }
});

test('MCP tools/call get_recent_calls_by_phone ดึงประวัติสายล่าสุดเรียงจากใหม่ไปเก่า', async () => {
  const { server, req, repo } = await startApp();
  try {
    await repo.createCall({ caller_phone: '+66891111187', customer_type: 'existing', started_at: '2026-12-01T10:00:00Z', summary: 'สายเก่า' });
    await repo.createCall({ caller_phone: '+66891111187', customer_type: 'existing', started_at: '2026-12-08T10:00:00Z', summary: 'สายล่าสุด' });

    const res = await req('POST', '/api/mcp', {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'get_recent_calls_by_phone', arguments: { phone: '0891111187', limit: 5 } },
    });
    const rpc = await res.json();
    const payload = JSON.parse(rpc.result.content[0].text);
    assert.equal(payload.calls.length, 2);
    assert.equal(payload.calls[0].summary, 'สายล่าสุด');
    assert.equal(payload.calls[1].summary, 'สายเก่า');
  } finally { server.close(); }
});

test('MCP tools/call submit_call_record สรุปอัตโนมัติและส่ง LINE สำเร็จ', async () => {
  const { server, req, line } = await startApp();
  try {
    const res = await req('POST', '/api/mcp', {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'submit_call_record',
        arguments: {
          caller_phone: '0891111187',
          transcript: [
            { role: 'bot', text: 'สวัสดีค่ะ น้องหินอ่อนรับสายค่ะ' },
            { role: 'customer', text: 'ขอสั่งเพิ่มหินอ่อนคาราร่า 20 ตารางเมตรครับ' },
          ],
        },
      },
    });
    assert.equal(res.status, 200);
    const rpc = await res.json();
    assert.equal(rpc.result.isError, false);
    const call = JSON.parse(rpc.result.content[0].text);
    assert.equal(call.stage, 'sent');
    assert.equal(call.customer_type, 'existing');
    assert.equal(call.caller_name, 'คุณธนพล');
    assert.ok(call.ended_at);
    assert.equal(call.topic, 'สั่งซื้อเพิ่ม');
    assert.equal(line.sent.length, 1);
    assert.match(line.sent[0].text, /คุณธนพล/);
    assert.match(line.sent[0].text, /คาราร่า/);
  } finally { server.close(); }
});

test('MCP บันทึกรายละเอียดครบหกช่องของลูกค้าใหม่และส่งสรุปเข้า LINE', async () => {
  const { server, req, repo, line } = await startApp();
  const enquiry = {
    name: 'คุณมะลิ',
    company: 'บริษัททดสอบ',
    stone_type: 'แกรนิตดำ',
    size: '60 × 60 ซม.',
    quantity: '20 แผ่น',
    delivery_location: 'บางนา',
  };
  try {
    const res = await req('POST', '/api/mcp', {
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'submit_call_record',
        arguments: {
          caller_phone: '0892223333',
          transcript: [{ role: 'customer', text: 'ต้องการสั่งหินค่ะ' }],
          enquiry: { ...enquiry, size: ' 60 × 60 ซม. ', extra: 'ไม่ใช่รายละเอียดลูกค้า' },
        },
      },
    });
    const { result } = await res.json();
    assert.equal(result.isError, false);
    const call = JSON.parse(result.content[0].text);
    assert.equal(call.customer_type, 'new');
    assert.equal(call.caller_name, enquiry.name);
    assert.equal(call.caller_company, enquiry.company);
    assert.deepEqual((await repo.getCall(call.id)).enquiry, enquiry);
    assert.equal(call.stage, 'sent');
    assert.equal(line.sent.length, 1);
    for (const value of Object.values(enquiry)) assert.ok(line.sent[0].text.includes(value), value);
  } finally { server.close(); }
});

test('รับสายแบบ one-shot ผ่าน REST ต้องใช้ caller ID จริงและบันทึกรายละเอียด', async () => {
  const { server, req, repo, line } = await startApp();
  const body = { summary: 'ลูกค้าใหม่ขอซื้อแกรนิตดำ', enquiry: { stone_type: 'แกรนิตดำ' } };
  try {
    for (const caller_phone of [undefined, '123']) {
      const rejected = await req('POST', '/api/calls', { ...body, caller_phone });
      assert.equal(rejected.status, 400);
    }
    assert.equal(line.sent.length, 0);

    const res = await req('POST', '/api/calls', { ...body, caller_phone: '0812223333' });
    assert.equal(res.status, 201);
    const call = await res.json();
    assert.equal(call.caller_phone, '+66812223333');
    assert.deepEqual((await repo.getCall(call.id)).enquiry, body.enquiry);
    assert.equal(call.stage, 'sent');
    assert.equal(line.sent.length, 1);
  } finally { server.close(); }
});

test('summarizeTranscript โหมด Fallback รองรับเคสสั่งหิน ขนส่ง และชำระเงิน แบบ Free-form 2 ภาษา', async () => {
  const order = await summarizeTranscript([
    { role: 'customer', text: 'อยากสั่งเพิ่มแกรนิตดำแอฟริกา 15 แผ่นครับ' },
  ]);
  assert.equal(order.topic, 'สั่งซื้อเพิ่ม');
  assert.match(order.summary, /แกรนิตดำ/);
  assert.match(order.summary_en, /Additional order/);

  const shipping = await summarizeTranscript([
    { role: 'customer', text: 'สอบถามคิวขนส่งของรอบวันศุกร์ครับ รถจะถึงกี่โมง' },
  ]);
  assert.equal(shipping.topic, 'การขนส่ง');
  assert.match(shipping.summary, /การขนส่ง/);
  assert.match(shipping.summary_en, /Delivery & shipping/);

  const payment = await summarizeTranscript([
    { role: 'customer', text: 'โอนเงินมัดจำเรียบร้อยแล้ว ขอใบเสร็จด้วยค่ะ' },
  ]);
  assert.equal(payment.topic, 'การชำระเงิน');
  assert.match(payment.summary, /การชำระเงิน/);
});

test('สรุปสายถามราคาหินไม่จัดเป็นการขนส่งเพราะบอทถามสถานที่จัดส่ง', async () => {
  const summary = await summarizeTranscript([
    { role: 'customer', text: 'เอ่อ Granite ดำ 20 แผ่น แผ่นละเท่าไหร่ครับ' },
    { role: 'bot', text: 'ขอรายละเอียดส่งฝ่ายขายค่ะ สถานที่จัดส่งอยู่ที่ไหนคะ' },
    { role: 'customer', text: 'จัดส่งที่บางนาครับ' },
  ]);
  assert.equal(summary.topic, 'สอบถามสินค้า');
  assert.match(summary.summary, /20 แผ่น/);
  assert.match(summary.summary_en, /Customer said \(Thai\)/);
  assert.match(summary.summary, /ถามราคา/);
});

test('summarizeTranscript โหมด Mock LLM (fetchImpl) แปลงผลลัพธ์ JSON ถูกต้อง', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, auth: init.headers.Authorization, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({
      choices: [{
        message: {
          content: JSON.stringify({
            topic: 'นัดหมายเข้าโรงงาน',
            summary: 'ลูกค้าขอนัดเข้าดูหินที่โรงงานสามพรานวันเสาร์ 10:00 น.',
            summary_en: 'Customer scheduled a Sam Phran factory visit on Saturday at 10:00 AM.',
            caller_name: 'คุณสมชาย',
            caller_company: 'บ. สยามสโตน',
          }),
        },
      }],
    }), { status: 200 });
  };

  const res = await summarizeTranscript(
    [{ role: 'customer', text: 'วันเสาร์ขอเข้าไปดูหินที่โรงงานสามพรานครับ' }],
    { config: { llmApiKey: 'sk-test', llmApiUrl: 'https://mock.llm/v1/chat/completions', llmModel: 'gpt-4o-mini' }, fetchImpl },
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].auth, 'Bearer sk-test');
  assert.equal(res.topic, 'นัดหมายเข้าโรงงาน');
  assert.equal(res.caller_name, 'คุณสมชาย');
  assert.match(res.summary, /สามพราน/);
  assert.match(res.summary_en, /Sam Phran/);
});

test('GET /api/line/status คืนรูปแบบสรุปล่าสุดพร้อมสถานะ LINE', async () => {
  const { server, req } = await startApp();
  try {
    const initial = await req('GET', '/api/line/status');
    assert.deepEqual((await initial.json()).summaryPrefs, { lang: 'both', includePhone: true });
    const saved = await req('PUT', '/api/settings/summary', { lang: 'th', includePhone: false });
    assert.equal(saved.status, 200);
    const reloaded = await req('GET', '/api/line/status');
    const status = await reloaded.json();
    assert.equal(status.tokenSet, true);
    assert.equal(status.groupConnected, true);
    assert.deepEqual(status.summaryPrefs, { lang: 'th', includePhone: false });
  } finally { server.close(); }
});

test('POST /api/line/test-push ส่งข้อความทดสอบได้เมื่อมี Group ID และ error เมื่อไม่มี Group ID', async () => {
  const app1 = await startApp({ settings: { line_group_id: 'Cgroup' } });
  try {
    const ok = await app1.req('POST', '/api/line/test-push');
    assert.equal(ok.status, 200);
    const data = await ok.json();
    assert.equal(data.ok, true);
    assert.equal(app1.line.sent.length, 1);
    assert.equal(app1.line.sent[0].to, 'Cgroup');
  } finally { app1.server.close(); }

  const app2 = await startApp({ settings: {} });
  try {
    const fail = await app2.req('POST', '/api/line/test-push');
    assert.equal(fail.status, 400);
    const err = await fail.json();
    assert.match(err.error, /Group ID/);
  } finally { app2.server.close(); }
});

test('POST /api/calls/:id/auto-summarize สรุปจาก transcript และส่งเข้า LINE ทันที', async () => {
  const { server, req, line } = await startApp();
  try {
    const created = await (await req('POST', '/api/calls', { caller_phone: '0812223344' })).json();
    await req('PATCH', `/api/calls/${created.id}/transcript`, {
      transcript: [{ role: 'customer', text: 'ขอเช็กคิวขนส่งหินอ่อนไปชลบุรีครับ' }],
    });
    const res = await req('POST', `/api/calls/${created.id}/auto-summarize`);
    assert.equal(res.status, 200);
    const updated = await res.json();
    assert.equal(updated.stage, 'sent');
    assert.equal(updated.topic, 'การขนส่ง');
    assert.equal(line.sent.length, 1);
  } finally { server.close(); }
});

test('สรุปแบบไม่ใช้ AI ใช้ข้อมูลที่ยืนยันแล้ว ไม่ยกคำพูดเพี้ยนมาทั้งหมด', async () => {
  const summary = await summarizeTranscript([
    { role: 'customer', text: 'สนใจหินแกนิคดำครับ' },
    { role: 'customer', text: 'ห้านาฬิกาหก- หกโมงสิบ หกสิบเซนติเมตร' },
    { role: 'customer', text: 'แผ่นละเท่าไหร่ครับ' },
  ], { enquiry: { name: 'ทีม', stone_type: 'หินแกรนิตดำ', size: '60 × 60 ซม.', quantity: '20 แผ่น', delivery_location: 'บางนา' } });
  assert.match(summary.summary, /ต้องการ หินแกรนิตดำ ขนาด 60 × 60 ซม\. จำนวน 20 แผ่น ส่งที่ บางนา/);
  assert.doesNotMatch(summary.summary, /หกโมงสิบ/);
  assert.match(summary.summary_en, /Wants stone: หินแกรนิตดำ, size 60 × 60 ซม\., quantity 20 แผ่น, deliver to บางนา/);
  assert.doesNotMatch(summary.summary_en, /Customer said/);
  assert.equal(summary.caller_name, 'ทีม');
});

test('ค้นสินค้าภาษาไทยเจอแม้มีคำว่าหินนำหน้าหรือเสียงถอดผิด', async () => {
  const { server, req } = await startApp();
  try {
    for (const name of ['แกรนิตดำ Absolute Black', 'หินอ่อนขาว Carrara']) {
      await req('POST', '/api/products', { name, category: name.startsWith('แกรนิต') ? 'หินแกรนิต' : 'หินอ่อน', description: '', enabled: true });
    }
    const search = async (query) => {
      const res = await req('POST', '/api/mcp', { jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'search_products', arguments: { query } } });
      return JSON.parse((await res.json()).result.content[0].text);
    };
    const exact = await search('หินแกรนิตดำ');
    assert.equal(exact.match, 'exact');
    assert.equal(exact.products[0].name, 'แกรนิตดำ Absolute Black');
    const related = await search('แกรนิตดำขัดเงา');
    assert.equal(related.match, 'related');
    assert.equal(related.products[0].name, 'แกรนิตดำ Absolute Black');
    const closest = await search('แกนิคดำ');
    assert.equal(closest.match, 'closest');
    assert.equal(closest.products[0].name, 'แกรนิตดำ Absolute Black');
  } finally { server.close(); }
});

test('สรุปที่ส่งเข้ากลุ่มเดียวกับแชท ขึ้นในแชทกลุ่ม LINE และไม่นับ "บริษัท" เป็นชื่อบริษัท', async () => {
  const { server, req, repo } = await startApp({ settings: { line_group_id: 'Cgroup', line_chat_group_id: 'Cgroup' } });
  try {
    const res = await req('POST', '/api/calls', { caller_phone: '0812223344', summary: 'ทดสอบสรุป', enquiry: { name: 'ทีม', company: 'บริษัท' } });
    const call = await res.json();
    assert.equal(call.stage, 'sent');
    assert.equal((await repo.getCall(call.id)).enquiry.company, undefined);
    const chat = await repo.listLineMessages('Cgroup');
    assert.equal(chat.length, 1);
    assert.match(chat[0].body, /ทดสอบสรุป/);
  } finally { server.close(); }
});

test('Botnoi webhook ใช้สรุปจากช่อง Analysis call_summary_th / call_summary_en ถ้ามี', async () => {
  const { server, req, repo, line } = await startApp();
  const summaryTh = 'คุณทีมสนใจหินแกรนิตดำ 60 × 60 ซม. 20 แผ่น ส่งบางนา ถามราคา ให้ฝ่ายขายส่งใบเสนอราคา';
  const summaryEn = 'Khun Team wants 20 black granite tiles, 60 × 60 cm, delivered to Bang Na. Asked for a price.';
  const payload = {
    agent_id: 'agt_test', conversation_id: 'oc_summary_test', callerNumber: '0892224444',
    start_time: '2026-12-11T12:09:38+07:00', end_time: '2026-12-11T12:12:17+07:00',
    conversation_log: '2026-12-11 12:09:56 User: สนใจหินแกนิคดำครับ แผ่นละเท่าไหร่',
    analysis: { status: 'succeeded', fields: [
      { name: 'customer_name', status: 'extracted', value: 'ทีม' },
      { name: 'call_summary_th', status: 'extracted', value: summaryTh },
      { name: 'call_summary_en', status: 'extracted', value: summaryEn },
    ] },
  };
  try {
    const res = await req('POST', '/api/botnoi/webhook', payload);
    assert.equal(res.status, 201);
    const saved = await repo.getCall((await res.json()).id);
    assert.equal(saved.summary, summaryTh);
    assert.equal(saved.summary_en, summaryEn);
    assert.equal(saved.topic, 'สอบถามสินค้า');
    assert.match(line.sent[0].text, /คุณทีมสนใจหินแกรนิตดำ/);
  } finally { server.close(); }
});

test('Botnoi ช่องเดียว call_summary (TH/EN) และ customer_name แบบรวมชื่อกับบริษัท', async () => {
  const { server, req, repo, line } = await startApp();
  const payload = {
    agent_id: 'agt_test', conversation_id: 'oc_combined_test', callerNumber: '0892225555',
    start_time: '2026-12-11T12:09:38+07:00', end_time: '2026-12-11T12:12:17+07:00',
    conversation_log: '2026-12-11 12:09:56 User: สนใจหินแกรนิตดำครับ',
    analysis: { status: 'succeeded', fields: [
      { name: 'customer_name', status: 'extracted', value: 'ชื่อ: ทีม | บริษัท: หินดีก่อสร้าง' },
      { name: 'size_and_quantity', status: 'extracted', value: 'ขนาด: 60 × 60 ซม. | จำนวน: 20 แผ่น' },
      { name: 'call_summary', status: 'extracted', value: 'TH: คุณทีมจากหินดีก่อสร้างสนใจแกรนิตดำ 20 แผ่น\nEN: Khun Team from Hindee Construction wants 20 black granite tiles.' },
    ] },
  };
  try {
    const res = await req('POST', '/api/botnoi/webhook', payload);
    assert.equal(res.status, 201);
    const saved = await repo.getCall((await res.json()).id);
    assert.equal(saved.enquiry.name, 'ทีม');
    assert.equal(saved.enquiry.company, 'หินดีก่อสร้าง');
    assert.equal(saved.enquiry.size, '60 × 60 ซม.');
    assert.equal(saved.summary, 'คุณทีมจากหินดีก่อสร้างสนใจแกรนิตดำ 20 แผ่น');
    assert.equal(saved.summary_en, 'Khun Team from Hindee Construction wants 20 black granite tiles.');
    assert.equal(line.sent.length, 1);
  } finally { server.close(); }
});

// ---------- Work Package 1: LINE Native Customer Chat (1:1) Foundation ----------

test('WP1 repo: สร้าง/อัปเดต Customer Identity ไม่ทับค่าเดิมด้วย null, ป้องกัน Conversation ซ้ำ และตรวจ composite FK', async () => {
  const repo = createMemoryRepo();
  const chA = await repo.ensureLineChannel({
    project_id: 'proj-a',
    channel_key: 'oa-main',
    destination_user_id: 'UdestA',
    display_name: 'Plasom OA A',
  });
  const chASame = await repo.ensureLineChannel({
    project_id: 'proj-a',
    channel_key: 'oa-main',
    display_name: 'Ignored Duplicate',
  });
  assert.equal(chASame.id, chA.id);
  assert.equal((await repo.findLineChannelByDestination('UdestA')).id, chA.id);
  await assert.rejects(
    () => repo.ensureLineChannel({ project_id: 'proj-b', channel_key: 'oa-b', destination_user_id: 'UdestA', display_name: 'Dup Dest' }),
    (err) => err.code === '23505',
  );

  const id1 = await repo.ensureLineCustomerIdentity({
    project_id: 'proj-a',
    channel_id: chA.id,
    line_user_id: 'Ucust1',
    display_name: 'คุณสมชาย',
    picture_url: null,
  });
  const id2 = await repo.ensureLineCustomerIdentity({
    project_id: 'proj-a',
    channel_id: chA.id,
    line_user_id: 'Ucust1',
    display_name: null,
    picture_url: 'https://example.com/avatar.jpg',
  });
  assert.equal(id2.id, id1.id);
  assert.equal(id2.display_name, 'คุณสมชาย');
  assert.equal(id2.picture_url, 'https://example.com/avatar.jpg');

  // ข้าม project กับ channel ต้องถูกปฏิเสธตาม composite FK
  await assert.rejects(
    () => repo.ensureLineCustomerIdentity({ project_id: 'proj-b', channel_id: chA.id, line_user_id: 'Ucust1' }),
    (err) => err.code === '23503',
  );

  // สร้าง Conversation พร้อมกันต้องไม่ซ้ำ
  const [conv1, conv2] = await Promise.all([
    repo.ensureLineConversation({ project_id: 'proj-a', channel_id: chA.id, customer_identity_id: id1.id, line_user_id: 'Ucust1' }),
    repo.ensureLineConversation({ project_id: 'proj-a', channel_id: chA.id, customer_identity_id: id1.id, line_user_id: 'Ucust1' }),
  ]);
  assert.equal(conv1.id, conv2.id);
  assert.equal(conv1.conversation_type, 'customer_1to1');
});

test('WP1 repo: Idempotency keys, Out-of-order timestamp protection และ Outbound delivery lifecycle', async () => {
  const repo = createMemoryRepo();
  const ch = await repo.ensureLineChannel({ project_id: 'proj-a', channel_key: 'oa-a', display_name: 'OA A' });
  const customer = await repo.ensureLineCustomerIdentity({ project_id: 'proj-a', channel_id: ch.id, line_user_id: 'U1', display_name: 'ลูกค้า 1' });
  const conv = await repo.ensureLineConversation({ project_id: 'proj-a', channel_id: ch.id, customer_identity_id: customer.id, line_user_id: 'U1' });

  // ข้อความใหม่กว่า (T2) เข้ามาก่อน
  const rNew = await repo.recordLineCustomerMessage({
    project_id: 'proj-a',
    channel_id: ch.id,
    conversation_id: conv.id,
    direction: 'inbound',
    message_type: 'text',
    text_content: 'ข้อความล่าสุด T2',
    line_message_id: 'msg-2',
    line_webhook_event_id: 'evt-2',
    occurred_at: '2026-12-11T10:05:00.000Z',
  });
  assert.equal(rNew.duplicate, false);
  assert.equal(rNew.conversation.last_message_preview, 'ข้อความล่าสุด T2');
  assert.equal(rNew.conversation.unread_count, 1);

  // ส่งซ้ำด้วย line_message_id หรือ line_webhook_event_id ต้องได้ duplicate=true และไม่บวก unread ซ้ำ
  const dupByMsg = await repo.recordLineCustomerMessage({
    project_id: 'proj-a',
    channel_id: ch.id,
    conversation_id: conv.id,
    direction: 'inbound',
    message_type: 'text',
    text_content: 'ข้อความล่าสุด T2',
    line_message_id: 'msg-2',
    occurred_at: '2026-12-11T10:05:00.000Z',
  });
  assert.equal(dupByMsg.duplicate, true);
  assert.equal(dupByMsg.message.id, rNew.message.id);
  assert.equal(dupByMsg.conversation.unread_count, 1);

  const dupByEvt = await repo.recordLineCustomerMessage({
    project_id: 'proj-a',
    channel_id: ch.id,
    conversation_id: conv.id,
    direction: 'inbound',
    message_type: 'text',
    text_content: 'ข้อความล่าสุด T2',
    line_webhook_event_id: 'evt-2',
    occurred_at: '2026-12-11T10:05:00.000Z',
  });
  assert.equal(dupByEvt.duplicate, true);

  // ข้อความเก่ากว่า (T1) มาถึงช้ากว่า ต้องบันทึกได้แต่ห้ามย้อน last_message_* กลับไปเป็น T1
  const rOld = await repo.recordLineCustomerMessage({
    project_id: 'proj-a',
    channel_id: ch.id,
    conversation_id: conv.id,
    direction: 'inbound',
    message_type: 'text',
    text_content: 'ข้อความเก่า T1',
    line_message_id: 'msg-1',
    occurred_at: '2026-12-11T10:00:00.000Z',
  });
  assert.equal(rOld.duplicate, false);
  assert.equal(rOld.conversation.last_message_preview, 'ข้อความล่าสุด T2');
  assert.equal(rOld.conversation.last_message_at, '2026-12-11T10:05:00.000Z');
  assert.equal(rOld.conversation.last_message_id, rNew.message.id);
  assert.equal(rOld.conversation.unread_count, 2);

  // Outbound พร้อม client_request_id + อัปเดตสถานะ pending -> sent
  const reqId = crypto.randomUUID();
  const rOut = await repo.recordLineCustomerMessage({
    project_id: 'proj-a',
    channel_id: ch.id,
    conversation_id: conv.id,
    direction: 'outbound',
    message_type: 'text',
    text_content: 'แอดมินตอบกลับครับ',
    client_request_id: reqId,
    occurred_at: '2026-12-11T10:06:00.000Z',
  });
  assert.equal(rOut.duplicate, false);
  assert.equal(rOut.message.delivery_status, 'pending');
  assert.equal(rOut.conversation.last_message_preview, 'แอดมินตอบกลับครับ');

  const dupOut = await repo.recordLineCustomerMessage({
    project_id: 'proj-a',
    channel_id: ch.id,
    conversation_id: conv.id,
    direction: 'outbound',
    message_type: 'text',
    text_content: 'แอดมินตอบกลับครับ',
    client_request_id: reqId,
    occurred_at: '2026-12-11T10:06:00.000Z',
  });
  assert.equal(dupOut.duplicate, true);
  assert.equal(dupOut.message.id, rOut.message.id);

  assert.equal((await repo.findLineCustomerMessageByKey({ projectId: 'proj-a', channelId: ch.id, clientRequestId: reqId })).id, rOut.message.id);
  assert.equal(await repo.updateLineCustomerMessageDelivery({ projectId: 'proj-b', messageId: rOut.message.id, deliveryStatus: 'sent' }), null);

  const sent = await repo.updateLineCustomerMessageDelivery({
    projectId: 'proj-a',
    messageId: rOut.message.id,
    deliveryStatus: 'sent',
    lineMessageId: 'line-out-1',
    sentAt: '2026-12-11T10:06:01.000Z',
  });
  assert.equal(sent.delivery_status, 'sent');
  assert.equal(sent.line_message_id, 'line-out-1');
});

test('WP1 API: Multi-tenant Isolation (2 Projects / 2 Channels), Auth 401/403/404 และไม่อ่านสิทธิ์จาก user_metadata', async () => {
  const userA = '11111111-1111-4111-8111-111111111111';
  const userB = '22222222-2222-4222-8222-222222222222';
  const userNoAccess = '33333333-3333-4333-8333-333333333333';

  const repo = createMemoryRepo({
    projectMembers: [{ project_id: 'proj-a', user_id: userA, role: 'staff' }],
  });
  repo.getUserFromToken = async (token) => {
    if (token === 'token-a') return { id: userA, email: 'a@local' };
    if (token === 'token-b') return { id: userB, email: 'b@local', app_metadata: { project_ids: ['proj-b'] } };
    if (token === 'token-spoof') {
      return { id: userNoAccess, email: 'spoof@local', user_metadata: { project_id: 'proj-a', project_ids: ['proj-a', 'proj-b'] } };
    }
    return null;
  };

  const chA = await repo.ensureLineChannel({ project_id: 'proj-a', channel_key: 'oa-a', display_name: 'OA Project A' });
  const chB = await repo.ensureLineChannel({ project_id: 'proj-b', channel_key: 'oa-b', display_name: 'OA Project B' });
  const custA = await repo.ensureLineCustomerIdentity({ project_id: 'proj-a', channel_id: chA.id, line_user_id: 'U-shared', display_name: 'ลูกค้า A' });
  const custB = await repo.ensureLineCustomerIdentity({ project_id: 'proj-b', channel_id: chB.id, line_user_id: 'U-shared', display_name: 'ลูกค้า B' });
  const convA = await repo.ensureLineConversation({ project_id: 'proj-a', channel_id: chA.id, customer_identity_id: custA.id, line_user_id: 'U-shared' });
  const convB = await repo.ensureLineConversation({ project_id: 'proj-b', channel_id: chB.id, customer_identity_id: custB.id, line_user_id: 'U-shared' });

  await repo.recordLineCustomerMessage({
    project_id: 'proj-a', channel_id: chA.id, conversation_id: convA.id,
    direction: 'inbound', message_type: 'text', text_content: 'ความลับ Project A', line_message_id: 'mA1', occurred_at: '2026-12-11T08:00:00.000Z',
  });
  await repo.recordLineCustomerMessage({
    project_id: 'proj-b', channel_id: chB.id, conversation_id: convB.id,
    direction: 'inbound', message_type: 'text', text_content: 'ความลับ Project B', line_message_id: 'mB1', occurred_at: '2026-12-11T08:01:00.000Z',
  });

  const config = { ...loadConfig({}), lineChannelSecret: SECRET, voicebotApiKey: 'vb-key' };
  const app = createApp({ config, repo, line: fakeLine() });
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (path, token) => fetch(base + path, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  try {
    // 401 เมื่อไม่มี token หรือ token ไม่ถูกต้อง
    assert.equal((await call('/api/line/customer-chat/conversations', null)).status, 401);
    assert.equal((await call('/api/line/customer-chat/conversations', 'invalid-token')).status, 401);

    // 403 แม้ user_metadata จะพยายามปลอม project_id/project_ids
    assert.equal((await call('/api/line/customer-chat/channels', 'token-spoof')).status, 403);
    assert.equal((await call('/api/line/customer-chat/conversations?projectId=proj-a', 'token-spoof')).status, 403);

    // User A เห็นเฉพาะข้อมูลของ proj-a
    const chResA = await call('/api/line/customer-chat/channels', 'token-a');
    assert.equal(chResA.status, 200);
    const chBodyA = await chResA.json();
    assert.deepEqual(chBodyA.projectIds, ['proj-a']);
    assert.deepEqual(chBodyA.items.map((c) => c.id), [chA.id]);

    const convListA = await (await call('/api/line/customer-chat/conversations', 'token-a')).json();
    assert.deepEqual(convListA.items.map((c) => c.id), [convA.id]);
    assert.equal(convListA.items[0].customer.displayName, 'ลูกค้า A');

    // User A พยายามข้ามไปอ่าน proj-b ต้องถูกปฏิเสธ (403 สำหรับ projectId/channelId, 404 สำหรับ conversationId)
    assert.equal((await call('/api/line/customer-chat/conversations?projectId=proj-b', 'token-a')).status, 403);
    assert.equal((await call(`/api/line/customer-chat/conversations?channelId=${chB.id}`, 'token-a')).status, 403);
    assert.equal((await call(`/api/line/customer-chat/conversations/${convB.id}`, 'token-a')).status, 404);
    assert.equal((await call(`/api/line/customer-chat/conversations/${convB.id}/messages`, 'token-a')).status, 404);

    // User B (ได้สิทธิ์จาก app_metadata.project_ids) เห็นเฉพาะ proj-b และอ่านข้อความของ proj-a ไม่ได้
    const convListB = await (await call('/api/line/customer-chat/conversations', 'token-b')).json();
    assert.deepEqual(convListB.items.map((c) => c.id), [convB.id]);
    const msgsB = await (await call(`/api/line/customer-chat/conversations/${convB.id}/messages`, 'token-b')).json();
    assert.deepEqual(msgsB.items.map((m) => m.text), ['ความลับ Project B']);
    assert.equal((await call(`/api/line/customer-chat/conversations/${convA.id}`, 'token-b')).status, 404);
  } finally {
    server.close();
  }
});

test('WP1 API: Pagination และ Stable Ordering ทั้ง Conversation List และ Message History (before/after)', async () => {
  const { server, req, repo } = await startApp();
  try {
    const ch1 = await repo.ensureLineChannel({ project_id: 'default', channel_key: 'oa-1', display_name: 'OA 1' });
    const ch2 = await repo.ensureLineChannel({ project_id: 'default', channel_key: 'oa-2', display_name: 'OA 2' });

    const mkConv = async (ch, userId, name, status = 'open') => {
      const cust = await repo.ensureLineCustomerIdentity({ project_id: 'default', channel_id: ch.id, line_user_id: userId, display_name: name });
      return repo.ensureLineConversation({ project_id: 'default', channel_id: ch.id, customer_identity_id: cust.id, line_user_id: userId, status });
    };

    const c1 = await mkConv(ch1, 'U1', 'ลูกค้า 1', 'open');
    const c2 = await mkConv(ch1, 'U2', 'ลูกค้า 2', 'resolved');
    const c3 = await mkConv(ch2, 'U3', 'ลูกค้า 3', 'open'); // ไม่มีข้อความ (last_message_at = null -> NULLS LAST)

    await repo.recordLineCustomerMessage({
      project_id: 'default', channel_id: ch1.id, conversation_id: c1.id,
      direction: 'inbound', message_type: 'text', text_content: 'c1-m1', occurred_at: '2026-12-11T09:00:00.000Z',
    });
    await repo.recordLineCustomerMessage({
      project_id: 'default', channel_id: ch1.id, conversation_id: c2.id,
      direction: 'inbound', message_type: 'text', text_content: 'c2-m1', occurred_at: '2026-12-11T09:10:00.000Z',
    });

    // Conversation Pagination: เรียง c2 (09:10) -> c1 (09:00) -> c3 (null)
    const p1 = await (await req('GET', '/api/line/customer-chat/conversations?limit=2')).json();
    assert.deepEqual(p1.items.map((x) => x.id), [c2.id, c1.id]);
    assert.equal(p1.pageInfo.hasMore, true);
    assert.ok(p1.pageInfo.nextCursor);

    const p2 = await (await req('GET', `/api/line/customer-chat/conversations?limit=2&cursor=${encodeURIComponent(p1.pageInfo.nextCursor)}`)).json();
    assert.deepEqual(p2.items.map((x) => x.id), [c3.id]);
    assert.equal(p2.pageInfo.hasMore, false);
    assert.equal(p2.pageInfo.nextCursor, null);

    // Filter ตาม channelId และ status
    const onlyOpenCh1 = await (await req('GET', `/api/line/customer-chat/conversations?channelId=${ch1.id}&status=open`)).json();
    assert.deepEqual(onlyOpenCh1.items.map((x) => x.id), [c1.id]);

    // เติมข้อความเพิ่มใน c1 (รวม 5 ข้อความ มี 2 ข้อความ timestamp เท่ากันเพื่อตรวจ tie-breaker)
    await repo.recordLineCustomerMessage({
      id: '00000000-0000-4000-8000-000000000002',
      project_id: 'default', channel_id: ch1.id, conversation_id: c1.id,
      direction: 'outbound', message_type: 'text', text_content: 'c1-m2-tie-a', occurred_at: '2026-12-11T09:01:00.000Z',
    });
    await repo.recordLineCustomerMessage({
      id: '00000000-0000-4000-8000-000000000003',
      project_id: 'default', channel_id: ch1.id, conversation_id: c1.id,
      direction: 'inbound', message_type: 'text', text_content: 'c1-m3-tie-b', occurred_at: '2026-12-11T09:01:00.000Z',
    });
    await repo.recordLineCustomerMessage({
      project_id: 'default', channel_id: ch1.id, conversation_id: c1.id,
      direction: 'outbound', message_type: 'text', text_content: 'c1-m4', occurred_at: '2026-12-11T09:02:00.000Z',
    });
    await repo.recordLineCustomerMessage({
      project_id: 'default', channel_id: ch1.id, conversation_id: c1.id,
      direction: 'inbound', message_type: 'text', text_content: 'c1-m5', occurred_at: '2026-12-11T09:03:00.000Z',
    });

    // ดึงหน้าล่าสุด 2 ข้อความ -> ต้องเรียงเก่าไปใหม่ [c1-m4, c1-m5]
    const latest = await (await req('GET', `/api/line/customer-chat/conversations/${c1.id}/messages?limit=2`)).json();
    assert.deepEqual(latest.items.map((m) => m.text), ['c1-m4', 'c1-m5']);
    assert.equal(latest.pageInfo.hasOlder, true);
    assert.equal(latest.pageInfo.hasNewer, false);
    assert.ok(latest.pageInfo.olderCursor);
    assert.ok(latest.pageInfo.newerCursor);

    // Load Older ด้วย before -> ต้องได้ [c1-m2-tie-a, c1-m3-tie-b] เรียง ASC คงที่
    const older1 = await (await req('GET', `/api/line/customer-chat/conversations/${c1.id}/messages?limit=2&before=${encodeURIComponent(latest.pageInfo.olderCursor)}`)).json();
    assert.deepEqual(older1.items.map((m) => m.text), ['c1-m2-tie-a', 'c1-m3-tie-b']);
    assert.equal(older1.pageInfo.hasOlder, true);

    const older2 = await (await req('GET', `/api/line/customer-chat/conversations/${c1.id}/messages?limit=2&before=${encodeURIComponent(older1.pageInfo.olderCursor)}`)).json();
    assert.deepEqual(older2.items.map((m) => m.text), ['c1-m1']);
    assert.equal(older2.pageInfo.hasOlder, false);
    assert.equal(older2.pageInfo.olderCursor, null);

    // Incremental Poll ด้วย after -> ได้เฉพาะข้อความใหม่กว่า c1-m3-tie-b เรียง ASC [c1-m4, c1-m5]
    const newer = await (await req('GET', `/api/line/customer-chat/conversations/${c1.id}/messages?limit=5&after=${encodeURIComponent(older1.pageInfo.newerCursor)}`)).json();
    assert.deepEqual(newer.items.map((m) => m.text), ['c1-m4', 'c1-m5']);
    assert.equal(newer.pageInfo.hasNewer, false);

    // Validation errors -> 400
    assert.equal((await req('GET', `/api/line/customer-chat/conversations/${c1.id}/messages?before=${encodeURIComponent(latest.pageInfo.olderCursor)}&after=${encodeURIComponent(latest.pageInfo.newerCursor)}`)).status, 400);
    assert.equal((await req('GET', '/api/line/customer-chat/conversations?cursor=not-a-valid-cursor')).status, 400);
    assert.equal((await req('GET', '/api/line/customer-chat/conversations?limit=500')).status, 400);
    assert.equal((await req('GET', '/api/line/customer-chat/conversations/not-a-uuid')).status, 400);
  } finally {
    server.close();
  }
});
