import express from 'express';
import { loadConfig } from './lib/config.js';
import { createLineClient, verifySignature } from './lib/line.js';
import { createMemoryRepo, createSupabaseRepo } from './lib/repo.js';
import {
  autoSummarizeAndPush, httpError, lookupCaller, pushToLine, recordCall, rememberPushedMessage, saveSummaryAndPush, saveTranscript, submitCallRecord,
} from './lib/pipeline.js';
import { MCP_TOOLS, handleMcpRequest } from './lib/mcp.js';
import { ingestBotnoiCall } from './lib/botnoi.js';
import { getLineChatGroup, isLineChatAdmin, listLineChat, receiveLineChat, sendLineChat } from './lib/line-chat.js';
import {
  getCustomerChatConversation,
  listCustomerChatChannels,
  listCustomerChatConversations,
  listCustomerChatMessages,
} from './lib/line-customer-chat.js';
import {
  getAgentProfile, getWorkspacePrefs, listFollowUps, listProducts, saveAgentProfile, saveFollowUp, saveProduct, saveWorkspacePrefs,
} from './lib/sales.js';

export function createApp({ config = loadConfig(), repo, line } = {}) {
  repo ??= config.supabaseUrl && config.supabaseServiceKey
    ? createSupabaseRepo(config.supabaseUrl, config.supabaseServiceKey)
    : createMemoryRepo();
  line ??= createLineClient({ accessToken: config.lineAccessToken });

  const app = express();
  app.disable('x-powered-by');

  // CORS สำหรับหน้าเว็บ frontend
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && config.frontendOrigins.includes(origin)) {
      res.set('Access-Control-Allow-Origin', origin);
      res.set('Vary', 'Origin');
      res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, OPTIONS');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  // ---------- ตัวตรวจสิทธิ์ ----------
  // ระบบ voicebot เรียกด้วย header x-api-key
  const requireVoicebot = (req, _res, next) => {
    if (!config.voicebotApiKey && repo.kind === 'memory') return next(); // ทดสอบบนเครื่อง
    if (!config.voicebotApiKey || req.get('x-api-key') !== config.voicebotApiKey) throw httpError(401, 'x-api-key ไม่ถูกต้อง');
    next();
  };
  // พนักงานที่ล็อกอินจากหน้าเว็บ ส่ง Supabase access token มาใน Authorization: Bearer
  const requireStaff = async (req, _res, next) => {
    const token = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const user = token || repo.kind === 'memory' ? await repo.getUserFromToken(token) : null;
    if (!user) throw httpError(401, 'กรุณาล็อกอิน');
    req.user = user;
    next();
  };
  const requireLineChatAdmin = (req, _res, next) => {
    if (!isLineChatAdmin(req.user)) throw httpError(403, 'บัญชีนี้ไม่มีสิทธิ์ใช้แชทกลุ่ม LINE');
    next();
  };

  // ---------- LINE Webhook (ต้องใช้ body ดิบเพื่อตรวจลายเซ็น) ----------
  app.post('/api/line/webhook', express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
    if (!verifySignature(req.body, req.get('x-line-signature'), config.lineChannelSecret)) {
      return res.status(401).json({ error: 'ลายเซ็น LINE ไม่ถูกต้อง' });
    }
    const payload = JSON.parse(req.body.toString('utf8') || '{}');
    const events = payload.events || [];
    for (const ev of events) {
      // เชิญบอทเข้ากลุ่ม หรือมีข้อความในกลุ่ม → จำ Group ID ไว้ส่งสรุป
      if (ev.source?.type === 'group' && ev.source.groupId && ['join', 'message', 'memberJoined'].includes(ev.type)) {
        await repo.setSetting('line_group_id', ev.source.groupId);
      }
      if (ev.type === 'leave' && ev.source?.groupId && (await repo.getSetting('line_group_id')) === ev.source.groupId) {
        await repo.setSetting('line_group_id', null);
      }
    }
    await receiveLineChat(repo, events);
    res.json({ ok: true });
  });

  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => res.json({ ok: true, store: repo.kind, line: line.configured }));

  // ---------- API สำหรับ voicebot ----------
  app.post('/api/botnoi/webhook', requireVoicebot, async (req, res) => {
    const result = await ingestBotnoiCall(repo, line, config, req.body);
    res.status(result.status).json(result.body);
  });

  // ตอนรับสาย: เช็กว่าเป็นลูกค้าเก่าไหม เพื่อทักด้วยชื่อ
  app.get('/api/customers/lookup', requireVoicebot, async (req, res) => {
    const { phone, customer } = await lookupCaller(repo, req.query.phone);
    if (!phone) throw httpError(400, 'phone ไม่ถูกต้อง');
    res.json({ phone, known: Boolean(customer), customer: customer && { id: customer.id, name: customer.name, company: customer.company } });
  });

  // 1) วางสาย
  app.post('/api/calls', requireVoicebot, async (req, res) => {
    const b = req.body || {};
    const hasPayload = b.summary != null || b.summary_en != null || (Array.isArray(b.transcript) && b.transcript.length);
    const call = hasPayload ? await submitCallRecord(repo, line, config, b) : await recordCall(repo, b);
    res.status(201).json(call);
  });

  // 2) ถอดความเสร็จ
  app.patch('/api/calls/:id/transcript', requireVoicebot, async (req, res) => {
    res.json(await saveTranscript(repo, req.params.id, req.body?.transcript));
  });

  // 3) สรุปเสร็จ → ส่ง LINE ทันที (ผลลัพธ์ stage = sent หรือ failed)
  app.patch('/api/calls/:id/summary', requireVoicebot, async (req, res) => {
    res.json(await saveSummaryAndPush(repo, line, req.params.id, req.body));
  });

  // 3.5) สรุปอัตโนมัติจาก transcript แล้วส่ง LINE ทันที
  app.post('/api/calls/:id/auto-summarize', requireVoicebot, async (req, res) => {
    res.json(await autoSummarizeAndPush(repo, line, config, req.params.id));
  });

  // ---------- MCP Server สำหรับ Voicebot Agent ----------
  app.get('/api/mcp', requireVoicebot, (_req, res) => {
    res.json({ name: 'nong-hinon-mcp', version: '0.1.0', tools: MCP_TOOLS });
  });

  app.post('/api/mcp', requireVoicebot, async (req, res) => {
    const response = await handleMcpRequest(req.body, { repo, line, config });
    if (response === null) return res.sendStatus(204);
    res.json(response);
  });

  // ---------- API สำหรับหน้าเว็บ (พนักงาน) ----------
  app.get('/api/products', requireStaff, async (_req, res) => res.json(await listProducts(repo)));
  app.post('/api/products', requireStaff, async (req, res) => res.status(201).json(await saveProduct(repo, null, req.body)));
  app.put('/api/products/:id', requireStaff, async (req, res) => res.json(await saveProduct(repo, req.params.id, req.body)));
  app.get('/api/agent-profile', requireStaff, async (_req, res) => res.json(await getAgentProfile(repo)));
  app.put('/api/agent-profile', requireStaff, async (req, res) => res.json(await saveAgentProfile(repo, req.body)));
  app.get('/api/customer-follow-ups', requireStaff, async (_req, res) => res.json(await listFollowUps(repo)));
  app.put('/api/customer-follow-ups/:id', requireStaff, async (req, res) => res.json(await saveFollowUp(repo, req.params.id, req.body?.status)));

  // ปุ่ม "ส่งใหม่" ในหน้าสถานะงาน
  app.post('/api/calls/:id/push', requireStaff, async (req, res) => {
    res.json(await pushToLine(repo, line, req.params.id));
  });

  // สถานะการเชื่อม LINE + โควตาข้อความเดือนนี้
  app.get('/api/line/status', requireStaff, async (req, res) => {
    const [groupId, prefs] = await Promise.all([
      repo.getSetting('line_group_id'),
      repo.getSetting('summary_prefs'),
    ]);
    const canChat = isLineChatAdmin(req.user);
    // ถาม LINE พร้อมกัน (โควตา + ชื่อกลุ่มแชท) หน้าเว็บจะได้ไม่ต้องรอทีละอย่าง
    const [quota, chatGroup] = await Promise.all([
      line.configured ? line.getQuota(groupId) : null,
      canChat ? getLineChatGroup(repo, line) : undefined,
    ]);
    res.json({
      tokenSet: line.configured,
      groupConnected: Boolean(groupId),
      quota,
      summaryPrefs: { lang: prefs?.lang || 'both', includePhone: prefs?.includePhone !== false },
      ...(canChat ? { chatGroup } : {}),
    });
  });

  app.get('/api/line/chat', requireStaff, requireLineChatAdmin, async (req, res) => {
    res.json({ messages: await listLineChat(repo, req.query.group) });
  });

  app.post('/api/line/chat', requireStaff, requireLineChatAdmin, async (req, res) => {
    await sendLineChat(repo, line, req.body);
    res.json({ ok: true });
  });

  // ---------- LINE Native Customer Chat (1:1) — Read APIs (Work Package 1) ----------
  app.get('/api/line/customer-chat/channels', requireStaff, async (req, res) => {
    res.json(await listCustomerChatChannels(repo, req.user, config, req.query));
  });

  app.get('/api/line/customer-chat/conversations', requireStaff, async (req, res) => {
    res.json(await listCustomerChatConversations(repo, req.user, config, req.query));
  });

  app.get('/api/line/customer-chat/conversations/:conversationId', requireStaff, async (req, res) => {
    res.json(await getCustomerChatConversation(repo, req.user, config, req.params.conversationId, req.query));
  });

  app.get('/api/line/customer-chat/conversations/:conversationId/messages', requireStaff, async (req, res) => {
    res.json(await listCustomerChatMessages(repo, req.user, config, req.params.conversationId, req.query));
  });

  // ทดสอบส่งข้อความเข้ากลุ่ม LINE (หน้า Settings)
  app.post('/api/line/test-push', requireStaff, async (_req, res) => {
    if (!line.configured) throw httpError(400, 'ยังไม่ได้ใส่ Channel access token ของ LINE');
    const groupId = await repo.getSetting('line_group_id');
    if (!groupId) throw httpError(400, 'ยังไม่ได้เชิญบอทเข้ากลุ่ม LINE (ยังไม่มี Group ID)');
    const text = 'ทดสอบการเชื่อมต่อ LINE จากระบบน้องหินอ่อน สำเร็จเรียบร้อยครับ';
    const result = await line.pushText(groupId, text);
    if (!result.ok) throw httpError(502, result.error || 'ส่งข้อความทดสอบ LINE ไม่สำเร็จ');
    await rememberPushedMessage(repo, groupId, text);
    res.json({ ok: true, groupId });
  });

  // ภาษาของสรุป และการใส่เบอร์โทรในสรุป
  app.put('/api/settings/summary', requireStaff, async (req, res) => {
    const lang = ['th', 'en', 'both'].includes(req.body?.lang) ? req.body.lang : 'both';
    const prefs = { lang, includePhone: req.body?.includePhone !== false };
    await repo.setSetting('summary_prefs', prefs);
    res.json(prefs);
  });

  // เวลาทำการรายสัปดาห์ + การเตือนนาทีใกล้หมด (ใช้ร่วมกันทุกเครื่อง)
  app.get('/api/settings/workspace', requireStaff, async (_req, res) => res.json(await getWorkspacePrefs(repo)));
  app.put('/api/settings/workspace', requireStaff, async (req, res) => res.json(await saveWorkspacePrefs(repo, req.body)));

  // ---------- error ----------
  app.use((req, res) => res.status(404).json({ error: `ไม่พบ ${req.method} ${req.path}` }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'เซิร์ฟเวอร์ขัดข้อง' : err.message });
  });

  return app;
}

// Vercel ใช้ default export นี้เป็น serverless function
export default createApp();
