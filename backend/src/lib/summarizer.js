const TOPIC_RULES = [
  {
    topic: 'นัดหมายเข้าโรงงาน',
    enLabel: 'Factory visit appointment',
    pattern: /สามพราน|โรงงาน|เข้าดู|เข้าไปดู|นัดหมาย|นัดเข้า|เยี่ยมชม|visit|factory|appointment/i,
  },
  {
    topic: 'การขนส่ง',
    enLabel: 'Delivery & shipping',
    pattern: /ขนส่ง|ส่งของ|คิวส่ง|จัดส่ง|รถส่ง|ถึงเมื่อ|วันส่ง|delivery|shipping|ship|truck/i,
  },
  {
    topic: 'การชำระเงิน',
    enLabel: 'Payment & billing',
    pattern: /ชำระ|จ่ายเงิน|โอนเงิน|โอน|มัดจำ|ใบเสร็จ|บิล|เครดิต|payment|pay|transfer|deposit|invoice/i,
  },
  {
    topic: 'สั่งซื้อเพิ่ม',
    enLabel: 'Additional order',
    pattern: /สั่งเพิ่ม|เอาเพิ่ม|เพิ่มอีก|สั่งซื้อเพิ่ม|reorder|order more|additional/i,
  },
];

const SYSTEM_PROMPT = [
  'คุณคือผู้ช่วยสรุปสายโทรศัพท์ของร้าน/โรงงานหินอ่อนและแกรนิต "น้องหินอ่อน"',
  'สรุปบทสนทนาเป็นข้อความอิสระ 2 ภาษา (ภาษาไทยและภาษาอังกฤษ) ให้กระชับ เป็นธรรมชาติ ภาษาละ 3-5 บรรทัด',
  'ห้ามใช้ตารางหรือช่องฟอร์มตายตัว รองรับทุกเรื่อง เช่น สั่งซื้อหินใหม่ สั่งเพิ่ม คิวขนส่ง นัดเข้าดูหินที่โรงงานสามพราน หรือการชำระเงิน',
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

function buildFallbackSummary(transcript, customer) {
  const customerLines = transcript
    .filter((t) => t && t.role !== 'bot' && typeof t.text === 'string' && t.text.trim())
    .map((t) => t.text.trim());
  const allLines = transcript
    .filter((t) => t && typeof t.text === 'string' && t.text.trim())
    .map((t) => t.text.trim());

  const combinedText = allLines.join(' ');
  const { topic, enLabel } = detectTopic(combinedText);
  const keyPoints = (customerLines.length > 0 ? customerLines : allLines).slice(0, 4);
  const joinedPoints = keyPoints.join(' / ') || 'ไม่มีรายละเอียดเพิ่มเติมจากบทสนทนา';

  const callerLabel = customer?.name
    ? `${customer.name}${customer.company ? ` (${customer.company})` : ''}`
    : 'ลูกค้า';

  const summary = [
    `หัวข้อ: ${topic}`,
    `${callerLabel} ติดต่อเข้ามาเกี่ยวกับเรื่อง${topic}`,
    `ใจความสำคัญ: ${joinedPoints}`,
  ].join('\n');

  const summaryEn = [
    `Topic: ${enLabel} (${topic})`,
    `Caller ${customer?.name ? `(${customer.name}) ` : ''}contacted regarding ${enLabel.toLowerCase()}.`,
    `Key points: ${joinedPoints}`,
  ].join('\n');

  return {
    topic,
    summary,
    summary_en: summaryEn,
    caller_name: customer?.name || null,
    caller_company: customer?.company || null,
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

export async function summarizeTranscript(transcript, { customer = null, config = {}, fetchImpl = fetch } = {}) {
  const safeTranscript = Array.isArray(transcript) ? transcript : [];
  if (!config?.llmApiKey) {
    return buildFallbackSummary(safeTranscript, customer);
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
          { role: 'user', content: `${customerContext}\n\nบทสนทนา:\n${lines.join('\n')}` },
        ],
      }),
    });
    if (!res.ok) return buildFallbackSummary(safeTranscript, customer);
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    const parsed = parseLlmJson(content);
    return parsed || buildFallbackSummary(safeTranscript, customer);
  } catch {
    return buildFallbackSummary(safeTranscript, customer);
  }
}
