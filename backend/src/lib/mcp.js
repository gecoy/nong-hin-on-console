import { normalizePhone } from './phone.js';
import { lookupCaller, submitCallRecord } from './pipeline.js';
import { getAgentProfile, listProducts, searchProducts } from './sales.js';

export const MCP_TOOLS = [
  {
    name: 'start_call',
    annotations: { readOnlyHint: true },
    description: 'เรียกครั้งเดียวตอนเริ่มสาย ได้ทุกอย่างในครั้งเดียว: คำทักทาย บุคลิก คำสั่งเสริม (profile) ข้อมูลลูกค้าจากเบอร์ (customer) สรุปสายล่าสุด (last_call) และรายการสินค้าที่เปิดขายพร้อมคำถามต่อ (products) ใช้ข้อมูลนี้ตลอดสายโดยไม่ต้องเรียกเครื่องมืออื่นซ้ำ',
    inputSchema: {
      type: 'object',
      properties: { phone: { type: 'string', description: 'callerNumber ของสายนี้ ถ้ามี' } },
    },
  },
  {
    name: 'get_agent_profile',
    annotations: { readOnlyHint: true },
    description: 'อ่านคำทักทาย บุคลิก และคำสั่งเสริมที่ตั้งจากหน้า AI Agent เรียกหนึ่งครั้งต่อสาย ช่องว่างใช้ค่าของ Botnoi',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'search_products',
    annotations: { readOnlyHint: true },
    description: 'ค้นสินค้าที่เปิดใช้งาน เมื่อระบุสินค้าที่ลูกค้าสนใจได้แล้วให้ถาม questions ของสินค้านั้นทีละข้อและข้ามข้อมูลที่ทราบแล้ว ผล related หรือ closest ให้ถามยืนยันสินค้าก่อนนำคำถามมาใช้ ใช้ผลค้นหาโดยไม่เดาสต๊อกหรือราคา',
    inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  },
  {
    name: 'lookup_customer',
    annotations: { readOnlyHint: true },
    description: 'ค้นหาข้อมูลลูกค้าจากเบอร์โทร เพื่อให้บอททักชื่อลูกค้าเก่าได้ทันทีตอนรับสาย',
    inputSchema: {
      type: 'object',
      properties: {
        phone: { type: 'string', description: 'เบอร์ผู้โทรจริงจาก caller ID ของสายเข้า (รองรับเบอร์ไทย)' },
      },
      required: ['phone'],
    },
  },
  {
    name: 'get_recent_calls_by_phone',
    annotations: { readOnlyHint: true },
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
    annotations: { readOnlyHint: false, destructiveHint: false },
    description: 'บันทึกครั้งเดียวหลังจบสาย สรุปจาก transcript ถ้ายังไม่มี summary และส่งเข้ากลุ่ม LINE ทันที',
    inputSchema: {
      type: 'object',
      properties: {
        caller_phone: { type: 'string', description: 'เบอร์ผู้โทรจริงจาก caller ID ของสายเข้า (ไม่ใช้เบอร์ปลายทาง)' },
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
        enquiry: {
          type: 'object',
          description: 'รายละเอียดสายสอบถามหรือสั่งซื้อหิน ใช้เฉพาะข้อมูลที่ผู้โทรให้หรือยืนยัน และละช่องที่ยังไม่ทราบ',
          properties: {
            name: { type: 'string', description: 'ชื่อผู้ติดต่อ' },
            company: { type: 'string', description: 'ชื่อบริษัท หรือระบุว่าติดต่อในนามบุคคลเมื่อยืนยันแล้ว' },
            stone_type: { type: 'string', description: 'ชนิดหิน' },
            size: { type: 'string', description: 'ขนาดพร้อมหน่วย' },
            quantity: { type: 'string', description: 'จำนวนพร้อมหน่วย' },
            delivery_location: { type: 'string', description: 'สถานที่จัดส่ง' },
          },
        },
      },
      required: ['caller_phone'],
    },
  },
];

// บอทใช้แค่ 3 ช่องนี้ ไม่ส่งน้ำเสียงที่เก็บไว้ทั้งหมดไปให้ (ข้อความสั้นลง บอทคิดเร็วขึ้น)
// คำตอบสำเร็จรูปที่ยังไม่ได้กรอกคำตอบ (บรรทัดลงท้ายด้วย ":") ไม่ส่งให้บอท
const filledLines = (text) => String(text || '').split('\n').filter((line) => line.trim() && !/[:：]\s*$/.test(line)).join('\n');
const botProfile = ({ greeting = '', persona = '', instructions = '' } = {}) => ({ greeting, persona, instructions: filledLines(instructions) });

const ORDER_KEYS = ['stone_type', 'size', 'quantity', 'delivery_location'];
const lastOrder = (enquiry) => {
  const order = {};
  for (const key of ORDER_KEYS) if (enquiry?.[key]) order[key] = enquiry[key];
  return Object.keys(order).length ? order : null;
};

const brief = (value, max) => (typeof value === 'string' && value.length > max ? `${value.slice(0, max - 1)}…` : value || '');

// ทุกอย่างที่บอทต้องใช้ในสาย รวมเป็นการเรียกครั้งเดียว ลดจำนวนรอบที่บอทต้องหยุดรอเครื่องมือ
async function startCall(repo, rawPhone) {
  const phone = rawPhone ? normalizePhone(rawPhone) : null;
  const [profile, products, caller, recent] = await Promise.all([
    getAgentProfile(repo),
    listProducts(repo),
    phone ? lookupCaller(repo, phone) : null,
    phone ? repo.listCallsByPhone(phone, 1) : [],
  ]);
  const customer = caller?.customer;
  const last = recent?.[0];
  return {
    profile: botProfile(profile),
    customer: customer ? { name: customer.name, company: customer.company ?? null, note: customer.note ?? null } : null,
    // รายละเอียดออเดอร์ครั้งก่อน ให้บอทตอบได้เมื่อลูกค้าบอกว่า "ขนาดเดิม" หรือ "ส่งที่เดิม" โดยไม่ต้องเรียกเครื่องมืออื่น
    last_call: last ? {
      started_at: last.started_at,
      topic: last.topic ?? null,
      summary: brief(last.summary, 300),
      order: lastOrder(last.enquiry),
    } : null,
    products: products.filter(({ enabled }) => enabled).slice(0, 60).map(({ name, category, description, questions }) => ({
      name, category, description: brief(description, 160), questions: questions ?? [],
    })),
    note: 'ห้ามบอกราคา ถ้าลูกค้าพูดถึงสินค้าที่ไม่อยู่ใน products ให้ถามยืนยันชื่อ แล้วเก็บรายละเอียดส่งฝ่ายขาย',
  };
}

async function executeTool(name, args = {}, { repo, line, config, fetchImpl }) {
  if (name === 'start_call') return startCall(repo, args.phone);
  if (name === 'get_agent_profile') return botProfile(await getAgentProfile(repo));
  if (name === 'search_products') return searchProducts(repo, args.query);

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
    return submitCallRecord(repo, line, config, args, { fetchImpl });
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
