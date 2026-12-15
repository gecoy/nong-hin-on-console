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
    assert.deepEqual(names, ['start_call', 'search_products']);
    const removed = await req('POST', '/api/mcp', { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'submit_call_record', arguments: {} } });
    assert.equal((await removed.json()).error.code, -32602);

    const getRes = await req('GET', '/api/mcp');
    assert.equal(getRes.status, 200);
    const getData = await getRes.json();
    assert.deepEqual(getData.tools.map((tool) => tool.name), names);
  } finally { server.close(); }
});

test('staff จัดการสินค้า และ MCP ส่งคำถามเฉพาะสินค้าที่เปิดใช้งาน', async () => {
  const { server, req } = await startApp();
  try {
    const questions = ['หน้างานเตรียมพื้นที่แล้วหรือยังคะ?', 'ต้องการรับของภายในวันไหนคะ?'];
    const input = { name: 'แกรนิตดำ', category: 'หินแกรนิต', description: 'ผิวขัดเงา', enabled: true, questions };
    const created = await req('POST', '/api/products', input);
    assert.equal(created.status, 201);
    const product = await created.json();
    const search = async () => {
      const res = await req('POST', '/api/mcp', { jsonrpc: '2.0', id: 7, method: 'tools/call', params: {
        name: 'search_products', arguments: { query: 'แกรนิต ขัดเงา' },
      } });
      return JSON.parse((await res.json()).result.content[0].text).products;
    };
    assert.deepEqual((await search()).map(({ id, questions }) => ({ id, questions })), [{ id: product.id, questions }]);
    const url = `/api/products/${product.id}`;
    const [toggle, edit] = await Promise.all([
      req('PATCH', url, { enabled: false }),
      req('PUT', url, { name: input.name, category: input.category, description: 'ผิวด้าน' }),
    ]);
    assert.equal(toggle.status, 200);
    assert.equal(edit.status, 200);
    assert.deepEqual(await search(), []);
    const [saved] = await (await req('GET', '/api/products')).json();
    assert.equal(saved.enabled, false);
    assert.equal(saved.description, 'ผิวด้าน');
    assert.deepEqual(saved.questions, questions);
    assert.equal((await req('PATCH', url, { enabled: 'true' })).status, 400);
    assert.equal((await req('POST', '/api/products', { ...input, name: '' })).status, 400);
    assert.equal((await req('POST', '/api/products', { ...input, questions: ['ก'.repeat(201)] })).status, 400);
  } finally { server.close(); }
});

test('หมวดหมู่สินค้าเดิมและหมวดที่ยังไม่มีสินค้าแสดงร่วมกันโดยไม่ซ้ำ', async () => {
  const { server, req } = await startApp();
  try {
    const url = '/api/product-categories';
    const product = await req('POST', '/api/products', { name: 'แกรนิตดำ', category: 'หินแกรนิต', enabled: true });
    assert.equal(product.status, 201);
    assert.equal((await req('POST', url, { name: ' หินแกรนิต ' })).status, 409);
    const created = await Promise.all([
      req('POST', url, { name: 'Exterior' }),
      req('POST', url, { name: 'EXTERIOR' }),
    ]);
    assert.deepEqual(created.map(({ status }) => status).sort(), [201, 409]);
    const result = await req('GET', url);
    assert.deepEqual((await result.json()).map((name) => name.toLowerCase()).sort(), ['exterior', 'หินแกรนิต']);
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
    const res = await req('POST', '/api/mcp', { jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'start_call', arguments: {} } });
    assert.deepEqual(JSON.parse((await res.json()).result.content[0].text).profile, profile);
    const customer = await repo.ensureCustomer({ name: 'ลูกค้าทดสอบ', phone: '+66809999999' });
    const url = `/api/customer-follow-ups/${customer.id}`;
    assert.equal((await req('PUT', url, { status: 'sent' })).status, 400);
    assert.equal((await req('PUT', url, { status: 'quoted' })).status, 200);
    assert.deepEqual(await (await req('GET', '/api/customer-follow-ups')).json(), { [customer.id]: 'quoted' });
  } finally { server.close(); }
});

test('MCP start_call รู้จักลูกค้าเก่าจากเบอร์ 089-111-1187', async () => {
  const { server, req } = await startApp();
  try {
    const res = await req('POST', '/api/mcp', {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'start_call', arguments: { phone: '089-111-1187' } },
    });
    assert.equal(res.status, 200);
    const rpc = await res.json();
    assert.equal(rpc.result.isError, false);
    const payload = JSON.parse(rpc.result.content[0].text);
    assert.equal(payload.customer.name, 'คุณธนพล');
    assert.equal(payload.customer.company, 'หจก. ธนพลก่อสร้าง');
  } finally { server.close(); }
});

test('MCP start_call ส่งสายล่าสุดของเบอร์นั้นเป็น last_call', async () => {
  const { server, req, repo } = await startApp();
  try {
    await repo.createCall({ caller_phone: '+66891111187', customer_type: 'existing', started_at: '2026-12-01T10:00:00Z', summary: 'สายเก่า' });
    await repo.createCall({ caller_phone: '+66891111187', customer_type: 'existing', started_at: '2026-12-08T10:00:00Z', summary: 'สายล่าสุด' });

    const res = await req('POST', '/api/mcp', {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'start_call', arguments: { phone: '0891111187' } },
    });
    const payload = JSON.parse((await res.json()).result.content[0].text);
    assert.equal(payload.last_call.summary, 'สายล่าสุด');
  } finally { server.close(); }
});

test('บันทึกสายผ่าน REST สรุปอัตโนมัติและส่ง LINE สำเร็จ', async () => {
  const { server, req, line } = await startApp();
  try {
    const res = await req('POST', '/api/calls', {
      caller_phone: '0891111187',
      transcript: [
        { role: 'bot', text: 'สวัสดีค่ะ น้องหินอ่อนรับสายค่ะ' },
        { role: 'customer', text: 'ขอสั่งเพิ่มหินอ่อนคาราร่า 20 ตารางเมตรครับ' },
      ],
    });
    assert.equal(res.status, 201);
    const call = await res.json();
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

test('บันทึกรายละเอียดครบหกช่องของลูกค้าใหม่และส่งสรุปเข้า LINE', async () => {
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
    const res = await req('POST', '/api/calls', {
      caller_phone: '0892223333',
      transcript: [{ role: 'customer', text: 'ต้องการสั่งหินค่ะ' }],
      enquiry: { ...enquiry, size: ' 60 × 60 ซม. ', extra: 'ไม่ใช่รายละเอียดลูกค้า' },
    });
    assert.equal(res.status, 201);
    const call = await res.json();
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
    assert.deepEqual((await initial.json()).summaryPrefs, { lang: 'both', includePhone: true, includeDetails: true });
    const saved = await req('PUT', '/api/settings/summary', { lang: 'th', includePhone: false, includeDetails: true });
    assert.equal(saved.status, 200);
    const reloaded = await req('GET', '/api/line/status');
    const status = await reloaded.json();
    assert.equal(status.tokenSet, true);
    assert.equal(status.groupConnected, true);
    assert.deepEqual(status.summaryPrefs, { lang: 'th', includePhone: false, includeDetails: true });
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

test('หมวดหมู่เปลี่ยนชื่อแล้วสินค้าย้ายตาม และลบได้เฉพาะหมวดที่ว่าง', async () => {
  const { server, req } = await startApp();
  try {
    await req('POST', '/api/product-categories', { name: 'หินแกรนิต' });
    await req('POST', '/api/product-categories', { name: 'หินว่าง' });
    const created = await (await req('POST', '/api/products', { name: 'แกรนิตดำ', category: 'หินแกรนิต', description: '', enabled: true })).json();
    assert.equal((await req('PUT', '/api/product-categories', { from: 'หินแกรนิต', to: 'หินว่าง' })).status, 409);
    assert.equal((await req('PUT', '/api/product-categories', { from: 'หินแกรนิต', to: 'แกรนิต' })).status, 200);
    const products = await (await req('GET', '/api/products')).json();
    assert.equal(products.find((p) => p.id === created.id).category, 'แกรนิต');
    const categories = await (await req('GET', '/api/product-categories')).json();
    assert.ok(categories.includes('แกรนิต') && !categories.includes('หินแกรนิต'));
    assert.equal((await req('DELETE', `/api/product-categories?name=${encodeURIComponent('แกรนิต')}`)).status, 409);
    assert.equal((await req('DELETE', `/api/product-categories?name=${encodeURIComponent('หินว่าง')}`)).status, 200);
    assert.ok(!(await (await req('GET', '/api/product-categories')).json()).includes('หินว่าง'));
  } finally { server.close(); }
});

test('ข้อความ LINE แยกรายละเอียดเป็นบรรทัด และปิดได้', () => {
  const call = {
    started_at: '2026-12-11T05:50:00Z', customer_type: 'existing', caller_phone: '+66625200791',
    summary: 'คุณทีมสนใจแกรนิต', summary_en: 'Khun Team asked about granite',
    enquiry: { name: 'ทีม', stone_type: 'แกรนิต White Pearl', size: '60 × 60 ซม.', quantity: '50 แผ่น', delivery_location: 'พิษณุโลก' },
  };
  const th = buildSummaryText(call, { lang: 'th' });
  assert.match(th, /\nชื่อ: ทีม\nชนิดหิน: แกรนิต White Pearl\nขนาด: 60 × 60 ซม\.\nจำนวน: 50 แผ่น\nส่งที่: พิษณุโลก\nคุณทีมสนใจแกรนิต/);
  assert.match(buildSummaryText(call, { lang: 'en' }), /\nStone: แกรนิต White Pearl\n/);
  const both = buildSummaryText(call, { lang: 'both' });
  assert.equal(both.match(/ชนิดหิน \(Stone\)/g).length, 1);
  assert.doesNotMatch(buildSummaryText(call, { lang: 'th', includeDetails: false }), /ชนิดหิน:/);
});

test('MCP start_call คืนโปรไฟล์ ลูกค้า สายล่าสุด และสินค้าที่เปิดขายในครั้งเดียว', async () => {
  const { server, req } = await startApp();
  try {
    await req('PUT', '/api/agent-profile', { greeting: 'สวัสดีค่ะ ทดสอบ', persona: '', instructions: '' });
    await req('POST', '/api/products', { name: 'แกรนิตดำ', category: 'หินแกรนิต', description: 'ดำเรียบ', enabled: true, questions: ['เตรียมพื้นที่แล้วหรือยังคะ'] });
    await req('POST', '/api/products', { name: 'หินอ่อนเขียว', category: 'หินอ่อน', description: '', enabled: false });
    await req('POST', '/api/calls', { caller_phone: '0891111187', summary: 'สายก่อนหน้า', topic: 'สอบถามสินค้า', enquiry: { stone_type: 'แกรนิตดำ', size: '60 x 60 ซม.', quantity: '100 ตร.ม.', delivery_location: 'บางนา', name: 'ทีม' } });
    const res = await req('POST', '/api/mcp', { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'start_call', arguments: { phone: '0891111187' } } });
    const data = JSON.parse((await res.json()).result.content[0].text);
    assert.equal(data.profile.greeting, 'สวัสดีค่ะ ทดสอบ');
    assert.equal(data.last_call.summary, 'สายก่อนหน้า');
    assert.deepEqual(data.last_call.order, { stone_type: 'แกรนิตดำ', size: '60 x 60 ซม.', quantity: '100 ตร.ม.', delivery_location: 'บางนา' });
    assert.deepEqual(data.products.map((p) => p.name), ['แกรนิตดำ']);
    assert.deepEqual(data.products[0].questions, ['เตรียมพื้นที่แล้วหรือยังคะ']);
    const noPhone = await req('POST', '/api/mcp', { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'start_call', arguments: {} } });
    assert.equal(JSON.parse((await noPhone.json()).result.content[0].text).customer, null);
  } finally { server.close(); }
});

test('MCP start_call ข้าม "ขนาดเดิม/ที่เดิม" แล้วใช้ค่าจริงจากสายก่อนหน้า', async () => {
  const { server, req, repo } = await startApp();
  try {
    await repo.createCall({ caller_phone: '+66625200791', started_at: '2026-12-15T05:17:00Z', enquiry: { stone_type: 'แกรนิตดำ', size: '40 x 60 ซม.', delivery_location: 'บางนา' } });
    await repo.createCall({ caller_phone: '+66625200791', started_at: '2026-12-15T06:34:00Z', enquiry: { stone_type: 'แกรนิตดำ', size: 'ขนาดเดิม', quantity: '50 ตร.ม.', delivery_location: 'ที่เดิม' } });
    const res = await req('POST', '/api/mcp', { jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'start_call', arguments: { phone: '0625200791' } } });
    const order = JSON.parse((await res.json()).result.content[0].text).last_call.order;
    assert.deepEqual(order, { stone_type: 'แกรนิตดำ', size: '40 x 60 ซม.', quantity: '50 ตร.ม.', delivery_location: 'บางนา' });
  } finally { server.close(); }
});

test('ข้อความ LINE เติมชื่อและบริษัทของลูกค้าเก่าที่บอทไม่ได้ถามซ้ำ', () => {
  const text = buildSummaryText({
    started_at: '2026-12-11T10:18:28Z', customer_type: 'existing', caller_phone: '+66625200791',
    caller_name: 'ทีม', caller_company: 'ทีมมี่มี่', summary: 'สนใจ Imperial Red', enquiry: { stone_type: 'Imperial Red' },
  }, { lang: 'th' });
  assert.match(text, /ชื่อ: ทีม\nบริษัท: ทีมมี่มี่\nชนิดหิน: Imperial Red/);
});

test('โปรไฟล์ Agent เก็บน้ำเสียงที่สร้างเองได้ และตรวจค่าผิด', async () => {
  const { server, req } = await startApp();
  try {
    const tones = [{ id: 't1', name: 'ช่างคุย', text: 'พูดเป็นกันเอง ชวนคุยเรื่องงาน' }];
    assert.equal((await req('PUT', '/api/agent-profile', { greeting: '', persona: tones[0].text, instructions: '', tones })).status, 200);
    const saved = await (await req('GET', '/api/agent-profile')).json();
    assert.deepEqual(saved.tones, tones);
    assert.equal((await req('PUT', '/api/agent-profile', { tones: [{ id: 't2', name: '', text: 'x' }] })).status, 400);
    assert.equal((await req('PUT', '/api/agent-profile', { tones: Array.from({ length: 13 }, (_, i) => ({ id: `t${i}`, name: 'n', text: 't' })) })).status, 400);
  } finally { server.close(); }
});
