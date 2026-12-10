import crypto from 'node:crypto';

const API = 'https://api.line.me';

// ตรวจลายเซ็น X-Line-Signature (HMAC-SHA256 ของ body ดิบ เข้ารหัส base64)
export function verifySignature(rawBody, signature, channelSecret) {
  if (!rawBody || !signature || !channelSecret) return false;
  const expected = crypto.createHmac('sha256', channelSecret).update(rawBody).digest();
  let given;
  try {
    given = Buffer.from(signature, 'base64');
  } catch {
    return false;
  }
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

// แปลง error จาก LINE เป็นข้อความภาษาไทยให้ทีมขายอ่านเข้าใจ (แสดงในหน้าสถานะงาน)
export function explainLineError(status, body = {}) {
  const msg = String(body.message || '');
  if (status === 429 && /limit|quota|monthly/i.test(msg)) {
    return 'โควตาข้อความ LINE ของเดือนนี้หมดแล้ว ต้องเพิ่มโควตาหรือเปลี่ยนแพ็กเกจใน LINE Official Account';
  }
  if (status === 429) return 'ส่งข้อความถี่เกินไป LINE ให้รอสักครู่แล้วส่งใหม่';
  if (status === 401) return 'Channel access token ไม่ถูกต้องหรือหมดอายุ ตรวจสอบในหน้าตั้งค่า';
  if (status === 403) return 'บอทไม่มีสิทธิ์ส่งเข้ากลุ่มนี้ ตรวจสอบว่าบอทยังอยู่ในกลุ่ม LINE';
  if (status === 400) return `LINE ไม่รับข้อความนี้ (${msg || 'คำขอไม่ถูกต้อง'})`;
  if (status >= 500) return 'ระบบ LINE ขัดข้องชั่วคราว ลองส่งใหม่อีกครั้ง';
  return `ส่ง LINE ไม่สำเร็จ (HTTP ${status}${msg ? `: ${msg}` : ''})`;
}

// ตัวเรียก LINE Messaging API — รับ fetch เข้ามาได้เพื่อใช้ทดสอบ
export function createLineClient({ accessToken, fetchImpl = fetch }) {
  async function call(method, path, body, headers = {}) {
    const res = await fetchImpl(API + path, {
      method,
      headers: { Authorization: `Bearer ${accessToken}`, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = { message: text }; }
    return { ok: res.ok, status: res.status, data, acceptedRequestId: res.headers.get('x-line-accepted-request-id') };
  }

  return {
    configured: Boolean(accessToken),

    async pushText(to, text, retryKey) {
      const headers = retryKey ? { 'X-Line-Retry-Key': retryKey } : undefined;
      const r = await call('POST', '/v2/bot/message/push', { to, messages: [{ type: 'text', text }] }, headers);
      if (retryKey && r.status === 409 && r.acceptedRequestId) return { ok: true };
      if (!r.ok) return { ok: false, error: explainLineError(r.status, r.data) };
      return { ok: true };
    },

    async getGroupName(groupId) {
      const result = await call('GET', `/v2/bot/group/${encodeURIComponent(groupId)}/summary`);
      return result.ok ? result.data.groupName : null;
    },

    // โควตาข้อความของเดือนนี้ + จำนวนสมาชิกในกลุ่ม (ส่งเข้ากลุ่ม 1 ครั้ง นับตามจำนวนสมาชิก)
    async getQuota(groupId) {
      const [quota, used, members] = await Promise.all([
        call('GET', '/v2/bot/message/quota'),
        call('GET', '/v2/bot/message/quota/consumption'),
        groupId ? call('GET', `/v2/bot/group/${encodeURIComponent(groupId)}/members/count`) : Promise.resolve(null),
      ]);
      if (!quota.ok || !used.ok) return { ok: false, error: explainLineError(quota.ok ? used.status : quota.status, quota.ok ? used.data : quota.data) };
      return {
        ok: true,
        limit: quota.data.type === 'limited' ? quota.data.value : null, // null = ไม่จำกัด
        used: used.data.totalUsage ?? 0,
        groupMembers: members?.ok ? members.data.count : null,
      };
    },
  };
}
