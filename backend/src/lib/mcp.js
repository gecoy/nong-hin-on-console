import { normalizePhone } from './phone.js';
import { lookupCaller } from './pipeline.js';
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
    name: 'search_products',
    annotations: { readOnlyHint: true },
    description: 'ค้นสินค้าที่เปิดใช้งาน เมื่อระบุสินค้าที่ลูกค้าสนใจได้แล้วให้ถาม questions ของสินค้านั้นทีละข้อและข้ามข้อมูลที่ทราบแล้ว ผล related หรือ closest ให้ถามยืนยันสินค้าก่อนนำคำถามมาใช้ ใช้ผลค้นหาโดยไม่เดาสต๊อกหรือราคา',
    inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  },
];

// บอทใช้แค่ 3 ช่องนี้ ไม่ส่งน้ำเสียงที่เก็บไว้ทั้งหมดไปให้ (ข้อความสั้นลง บอทคิดเร็วขึ้น)
// คำตอบสำเร็จรูปที่ยังไม่ได้กรอกคำตอบ (บรรทัดลงท้ายด้วย ":") ไม่ส่งให้บอท
const filledLines = (text) => String(text || '').split('\n').filter((line) => line.trim() && !/[:：]\s*$/.test(line)).join('\n');
const botProfile = ({ greeting = '', persona = '', instructions = '' } = {}) => ({ greeting, persona, instructions: filledLines(instructions) });

const ORDER_KEYS = ['stone_type', 'size', 'quantity', 'delivery_location'];
// ค่าที่บอกแค่ว่า "เหมือนเดิม" ไม่ใช่ข้อมูลจริง ให้ข้ามไปหาค่าจริงจากสายก่อนหน้า
const PLACEHOLDER = /เดิม|เหมือน(?:ครั้ง|รอบ)?ก่อน|ไม่ทราบ|ไม่ระบุ|ยังไม่แน่ใจ/;
// รวมออเดอร์ล่าสุดจากหลายสาย: แต่ละช่องใช้ค่าจริงล่าสุดที่เคยได้
const lastOrder = (calls) => {
  const order = {};
  for (const call of calls) {
    for (const key of ORDER_KEYS) {
      const value = call?.enquiry?.[key];
      if (!order[key] && typeof value === 'string' && value.trim() && !PLACEHOLDER.test(value)) order[key] = value.trim();
    }
  }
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
    phone ? repo.listCallsByPhone(phone, 5) : [],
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
      order: lastOrder(recent),
    } : null,
    products: products.filter(({ enabled }) => enabled).slice(0, 60).map(({ name, category, description, questions }) => ({
      name, category, description: brief(description, 160), questions: questions ?? [],
    })),
    note: 'ห้ามบอกราคา ถ้าลูกค้าพูดถึงสินค้าที่ไม่อยู่ใน products ให้ถามยืนยันชื่อ แล้วเก็บรายละเอียดส่งฝ่ายขาย',
  };
}

// เหลือแค่ 2 เครื่องมือที่บอทใช้จริง (ตัวเก่า get_agent_profile, lookup_customer, get_recent_calls_by_phone รวมอยู่ใน start_call แล้ว
// ส่วนการบันทึกสายใช้ webhook ของ Botnoi เพื่อไม่ให้สายและข้อความ LINE ซ้ำ)
async function executeTool(name, args = {}, { repo }) {
  if (name === 'start_call') return startCall(repo, args.phone);
  if (name === 'search_products') return searchProducts(repo, args.query);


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
