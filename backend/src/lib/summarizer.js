const TOPIC_RULES = [
  {
    topic: 'นัดหมายเข้าโรงงาน',
    enLabel: 'Factory visit appointment',
    pattern: /สามพราน|โรงงาน|เข้าดู|เข้าไปดู|นัดหมาย|นัดเข้า|เยี่ยมชม|visit|factory|appointment/i,
  },
  {
    topic: 'สั่งซื้อเพิ่ม',
    enLabel: 'Additional order',
    pattern: /สั่งเพิ่ม|เอาเพิ่ม|เพิ่มอีก|สั่งซื้อเพิ่ม|reorder|order more|additional/i,
  },
  {
    topic: 'สอบถามสินค้า',
    enLabel: 'Product inquiry',
    pattern: /สนใจ.{0,30}(?:หิน|แกรนิต|granite|marble)|ขอซื้อ|สั่งซื้อ|แผ่นละเท่าไหร่|ราคาต่อแผ่น|price per (?:slab|tile)/i,
  },
  {
    topic: 'การชำระเงิน',
    enLabel: 'Payment & billing',
    pattern: /ชำระ|จ่ายเงิน|โอนเงิน|โอน|มัดจำ|ใบเสร็จ|บิล|เครดิต|payment|pay|transfer|deposit|invoice/i,
  },
  {
    topic: 'การขนส่ง',
    enLabel: 'Delivery & shipping',
    pattern: /ขนส่ง|ส่งของ|คิวส่ง|จัดส่ง|รถส่ง|ถึงเมื่อ|วันส่ง|delivery|shipping|ship|truck/i,
  },
];

const SYSTEM_PROMPT = [
  'คุณคือผู้ช่วยสรุปสายโทรศัพท์ของร้าน/โรงงานหินอ่อนและแกรนิต "น้องหินอ่อน"',
  'สรุปบทสนทนาเป็นข้อความอิสระ 2 ภาษา (ภาษาไทยและภาษาอังกฤษ) ให้กระชับ เป็นธรรมชาติ ภาษาละ 3-5 บรรทัด',
  'ห้ามใช้ตารางหรือช่องฟอร์มตายตัว รองรับทุกเรื่อง เช่น สั่งซื้อหินใหม่ สั่งเพิ่ม คิวขนส่ง นัดเข้าดูหินที่โรงงานสามพราน หรือการชำระเงิน',
  'สำหรับสายสอบถามหรือสั่งซื้อหิน ให้เก็บชื่อ บริษัท ชนิดหิน ขนาด จำนวน และสถานที่จัดส่งที่ลูกค้าแจ้งไว้ในสรุป ใช้รายละเอียดที่ยืนยันแล้วประกอบและอย่าเดาข้อมูลที่ขาด',
  'กฎสำคัญ: ห้ามแต่งราคาหินหรือเสนอราคาสินค้าขึ้นเองเด็ดขาด',
  'ตอบเป็น JSON Object เท่านั้น โดยมีคีย์: topic, summary, summary_en, caller_name, caller_company',
  'ค่า topic ให้เลือกให้ตรงกับเนื้อหา เช่น สอบถามสินค้า, สั่งซื้อเพิ่ม, การขนส่ง, การชำระเงิน, นัดหมายเข้าโรงงาน',
].join('\n');

function formatTranscriptLines(transcript) {
  return transcript
    .filter((item) => item && typeof item.text === 'string' && item.text.trim())
    .map((item) => `${item.role === 'bot' ? 'Bot' : 'Customer'}: ${item.text.trim()}`);
}

function detectTopic(text) {
  for (const rule of TOPIC_RULES) {
    if (rule.pattern.test(text)) return { topic: rule.topic, enLabel: rule.enLabel };
  }
  return { topic: 'สอบถามสินค้า', enLabel: 'Product inquiry' };
}

const PRICE_ASKED = /ราคา|เท่าไหร่|เท่าไร|price|how much/i;

// สรุปแบบไม่ใช้ AI: ใช้ข้อมูลที่ลูกค้ายืนยัน (enquiry) เป็นหลัก ถ้าไม่มีจึงยกคำพูดลูกค้ามาไม่เกิน 4 ช่วง
function buildFallbackSummary(transcript, customer, enquiry) {
  const customerLines = transcript
    .filter((t) => t && t.role !== 'bot' && typeof t.text === 'string' && t.text.trim())
    .map((t) => t.text.trim());
  const allLines = transcript
    .filter((t) => t && typeof t.text === 'string' && t.text.trim())
    .map((t) => t.text.trim());

  const spokenDetails = customerLines.length > 0 ? customerLines : allLines;
  const { topic, enLabel } = detectTopic(spokenDetails.join(' '));
  const joinedPoints = spokenDetails.slice(0, 4).join(' / ') || 'ไม่มีรายละเอียดเพิ่มเติมจากบทสนทนา';
  const askedPrice = customerLines.some((line) => PRICE_ASKED.test(line));

  const name = customer?.name || enquiry.name;
  const company = customer?.company || enquiry.company;
  const callerLabel = name ? `${name}${company ? ` (${company})` : ''}` : (company ? `ลูกค้าจาก ${company}` : 'ลูกค้า');
  const callerLabelEn = name ? callerLabel : (company ? `Caller from ${company}` : 'Caller');

  const productDetails = [
    enquiry.stone_type,
    enquiry.size && `ขนาด ${enquiry.size}`,
    enquiry.quantity && `จำนวน ${enquiry.quantity}`,
    enquiry.delivery_location && `ส่งที่ ${enquiry.delivery_location}`,
  ].filter(Boolean).join(' ');
  const productDetailsEn = [
    enquiry.stone_type && `stone: ${enquiry.stone_type}`,
    enquiry.size && `size ${enquiry.size}`,
    enquiry.quantity && `quantity ${enquiry.quantity}`,
    enquiry.delivery_location && `deliver to ${enquiry.delivery_location}`,
  ].filter(Boolean).join(', ');

  const summary = [
    `${callerLabel} · ${topic}`,
    productDetails ? `ต้องการ ${productDetails}` : `ลูกค้าแจ้งว่า: ${joinedPoints}`,
    ...(askedPrice ? ['ลูกค้าถามราคา ให้ฝ่ายขายติดต่อกลับพร้อมใบเสนอราคา'] : []),
  ].join('\n');

  const summaryEn = [
    `${callerLabelEn} · ${enLabel}`,
    productDetailsEn ? `Wants ${productDetailsEn}` : `Customer said (Thai): ${joinedPoints}`,
    ...(askedPrice ? ['Asked for a price. Sales should call back with a quotation.'] : []),
  ].join('\n');

  return {
    topic,
    summary,
    summary_en: summaryEn,
    caller_name: name || null,
    caller_company: company || null,
  };
}

function parseLlmJson(rawContent) {
  const cleaned = String(rawContent || '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '');
  const parsed = JSON.parse(cleaned);
  if (!parsed || (!parsed.summary && !parsed.summary_en)) return null;
  return {
    topic: typeof parsed.topic === 'string' && parsed.topic.trim() ? parsed.topic.trim() : 'สอบถามสินค้า',
    summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : '',
    summary_en: typeof parsed.summary_en === 'string' ? parsed.summary_en.trim() : '',
    caller_name: typeof parsed.caller_name === 'string' && parsed.caller_name.trim() ? parsed.caller_name.trim() : null,
    caller_company: typeof parsed.caller_company === 'string' && parsed.caller_company.trim() ? parsed.caller_company.trim() : null,
  };
}

export async function summarizeTranscript(transcript, { customer = null, enquiry = {}, config = {}, fetchImpl = fetch } = {}) {
  const safeTranscript = Array.isArray(transcript) ? transcript : [];
  const caller = enquiry.name || enquiry.company
    ? { ...customer, name: enquiry.name || customer?.name, company: enquiry.company || customer?.company }
    : customer;
  if (!config?.llmApiKey) {
    return buildFallbackSummary(safeTranscript, caller, enquiry);
  }

  const lines = formatTranscriptLines(safeTranscript);
  const customerContext = customer
    ? `ข้อมูลลูกค้าเดิม: ชื่อ ${customer.name || '-'}, บริษัท ${customer.company || '-'}, หมายเหตุ ${customer.note || '-'}`
    : 'ข้อมูลลูกค้า: ลูกค้าใหม่หรือยังไม่พบในระบบ';

  const url = config.llmApiUrl || 'https://api.openai.com/v1/chat/completions';
  const model = config.llmModel || 'gpt-4o-mini';

  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.llmApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: `${customerContext}\nรายละเอียดที่ยืนยัน: ${JSON.stringify(enquiry)}\n\nบทสนทนา:\n${lines.join('\n')}` },
        ],
      }),
    });
    if (!res.ok) return buildFallbackSummary(safeTranscript, caller, enquiry);
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    const parsed = parseLlmJson(content);
    return parsed || buildFallbackSummary(safeTranscript, caller, enquiry);
  } catch {
    return buildFallbackSummary(safeTranscript, caller, enquiry);
  }
}
