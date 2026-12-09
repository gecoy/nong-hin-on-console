import { normalizePhone } from './phone.js';
import {
  autoSummarizeAndPush,
  lookupCaller,
  recordCall,
  saveSummaryAndPush,
  saveTranscript,
} from './pipeline.js';

export const MCP_TOOLS = [
  {
    name: 'lookup_customer',
    description: 'ค้นหาข้อมูลลูกค้าจากเบอร์โทร เพื่อให้บอททักชื่อลูกค้าเก่าได้ทันทีตอนรับสาย',
    inputSchema: {
      type: 'object',
      properties: {
        phone: { type: 'string', description: 'เบอร์โทรศัพท์ลูกค้า (รองรับทุกรูปแบบเบอร์ไทย)' },
      },
      required: ['phone'],
    },
  },
  {
    name: 'get_recent_calls_by_phone',
    description: 'ดึงประวัติสรุปสายล่าสุดของเบอร์โทรศัพท์ เพื่อใช้เป็นบริบทการสนทนา',
    inputSchema: {
      type: 'object',
      properties: {
        phone: { type: 'string', description: 'เบอร์โทรศัพท์ลูกค้า' },
        limit: { type: 'integer', description: 'จำนวนสายล่าสุดที่ต้องการ (ค่าเริ่มต้น 5)', default: 5 },
      },
      required: ['phone'],
    },
  },
  {
    name: 'submit_call_record',
    description: 'บันทึกสาย สรุปบทสนทนาอัตโนมัติ (ถ้ายังไม่มี summary) และส่งเข้ากลุ่ม LINE ทันที',
    inputSchema: {
      type: 'object',
      properties: {
        caller_phone: { type: 'string', description: 'เบอร์โทรผู้ติดต่อ' },
        started_at: { type: 'string', description: 'เวลาเริ่มสาย (ISO 8601)' },
        ended_at: { type: 'string', description: 'เวลาวางสาย (ISO 8601)' },
        transcript: {
          type: 'array',
          description: 'รายการบทสนทนา [{ role: "bot"|"customer", text: "..." }]',
          items: {
            type: 'object',
            properties: {
              role: { type: 'string', enum: ['bot', 'customer'] },
              text: { type: 'string' },
            },
            required: ['role', 'text'],
          },
        },
        summary: { type: 'string', description: 'สรุปภาษาไทยแบบอิสระ (ถ้าไม่ส่ง ระบบจะสรุปให้จาก transcript)' },
        summary_en: { type: 'string', description: 'สรุปภาษาอังกฤษแบบอิสระ' },
        topic: { type: 'string', description: 'หัวข้อเรื่อง' },
        caller_name: { type: 'string', description: 'ชื่อผู้ติดต่อ' },
        caller_company: { type: 'string', description: 'บริษัทผู้ติดต่อ' },
      },
      required: ['caller_phone'],
    },
  },
];

async function executeTool(name, args = {}, { repo, line, config, fetchImpl }) {
  if (name === 'lookup_customer') {
    const { phone, customer } = await lookupCaller(repo, args.phone);
    if (!phone) throw new Error('phone ไม่ถูกต้อง');
    return {
      known: Boolean(customer),
      phone,
      customer: customer
        ? { id: customer.id, name: customer.name, company: customer.company ?? null, note: customer.note ?? null }
        : null,
    };
  }

  if (name === 'get_recent_calls_by_phone') {
    const phone = normalizePhone(args.phone);
    if (!phone) throw new Error('phone ไม่ถูกต้อง');
    const limit = Number.isInteger(args.limit) && args.limit > 0 ? Math.min(args.limit, 20) : 5;
    const calls = await repo.listCallsByPhone(phone, limit);
    return { phone, calls };
  }

  if (name === 'submit_call_record') {
    const call = await recordCall(repo, {
      caller_phone: args.caller_phone,
      started_at: args.started_at,
      ended_at: args.ended_at,
    });

    if (Array.isArray(args.transcript) && args.transcript.length > 0) {
      await saveTranscript(repo, call.id, args.transcript);
    }

    if (args.summary || args.summary_en) {
      return saveSummaryAndPush(repo, line, call.id, {
        summary: args.summary,
        summary_en: args.summary_en,
        topic: args.topic,
        caller_name: args.caller_name,
        caller_company: args.caller_company,
      });
    }

    if (Array.isArray(args.transcript) && args.transcript.length > 0) {
      return autoSummarizeAndPush(repo, line, config, call.id, { fetchImpl });
    }

    throw new Error('ต้องระบุ summary, summary_en หรือ transcript อย่างน้อย 1 อย่าง');
  }

  throw new Error(`ไม่พบ tool: ${name}`);
}

function rpcOk(id, result) {
  return { jsonrpc: '2.0', id: id ?? null, result };
}

function rpcError(id, code, message) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
}

export async function handleMcpRequest(payload, ctx) {
  if (!payload || typeof payload !== 'object' || payload.jsonrpc !== '2.0' || typeof payload.method !== 'string') {
    return rpcError(payload?.id, -32600, 'Invalid Request');
  }

  const { id, method, params = {} } = payload;

  if (method === 'notifications/initialized' || id === undefined) {
    return null;
  }

  if (method === 'initialize') {
    return rpcOk(id, {
      protocolVersion: '2024-11-05',
      capabilities: { tools: {} },
      serverInfo: { name: 'nong-hinon-mcp', version: '0.1.0' },
    });
  }

  if (method === 'tools/list') {
    return rpcOk(id, { tools: MCP_TOOLS });
  }

  if (method === 'tools/call') {
    const toolName = params?.name;
    if (!toolName || !MCP_TOOLS.some((t) => t.name === toolName)) {
      return rpcError(id, -32602, `Unknown tool: ${toolName || ''}`);
    }
    try {
      const data = await executeTool(toolName, params?.arguments || {}, ctx);
      return rpcOk(id, {
        content: [{ type: 'text', text: JSON.stringify(data) }],
        isError: false,
      });
    } catch (err) {
      return rpcOk(id, {
        content: [{ type: 'text', text: err.message || 'เกิดข้อผิดพลาดในการเรียก tool' }],
        isError: true,
      });
    }
  }

  return rpcError(id, -32601, `Method not found: ${method}`);
}
