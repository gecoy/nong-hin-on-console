// ข้อมูลตัวอย่างสำหรับโหมดที่ยังไม่ได้ต่อ Supabase (ชื่อและเบอร์เป็นของสมมติ)

const today = (hh, mm) => {
  const d = new Date();
  d.setHours(hh, mm, 0, 0);
  return d.toISOString();
};
const minutesAgo = (m) => new Date(Date.now() - m * 60000).toISOString();
const plus = (iso, sec) => new Date(new Date(iso).getTime() + sec * 1000).toISOString();

export const mockCustomers = [
  { id: 'c1', phone: '+66891111187', name: 'คุณธนพล ศรีวงศ์', company: 'หจก. ธนพลก่อสร้าง', note: 'ลูกค้าประจำ สั่งหินอ่อนคาราร่าเป็นหลัก', created_at: '2026-09-01T00:00:00Z' },
  { id: 'c2', phone: '+66811119902', name: 'คุณสมศักดิ์ วงศ์ไทย', company: 'บจก. สยามคอนโด', note: 'โครงการคอนโดเฟส 2', created_at: '2026-08-12T00:00:00Z' },
  { id: 'c3', phone: '+66821113344', name: 'คุณปรียา แสงทอง', company: 'บจก. พรีม่า อินทีเรีย', note: '', created_at: '2026-07-20T00:00:00Z' },
  { id: 'c4', phone: '+66871116120', name: 'คุณอนุชา เพชรรัตน์', company: 'อนุชาการช่าง', note: '', created_at: '2026-06-02T00:00:00Z' },
  { id: 'c5', phone: '+66951112271', name: 'คุณกมลชนก บุญมา', company: 'บจก. โฮมดีไซน์ 99', note: 'ขอใบกำกับภาษีทุกครั้ง', created_at: '2026-05-15T00:00:00Z' },
  { id: 'c6', phone: '+66841115508', name: 'คุณวีระ จันทร์เพ็ญ', company: 'หจก. วีระวัสดุ', note: '', created_at: '2026-04-09T00:00:00Z' },
];

const bot = (text) => ({ role: 'bot', text });
const cus = (text) => ({ role: 'customer', text });

const s1 = today(14, 32), s2 = today(13, 5), s3 = today(11, 47), s4 = today(10, 20), s5 = today(9, 12);
const s6 = minutesAgo(9), s7 = minutesAgo(3);
const old1 = new Date(Date.now() - 5 * 864e5).toISOString();

// stage: received → transcribed → summarized → sent | failed
export const mockCalls = [
  {
    id: 'k7', caller_phone: '+66951112271', customer_id: 'c5', customer_type: 'existing',
    started_at: s7, ended_at: plus(s7, 74), stage: 'received', topic: null, summary: null, line_error: null,
    transcript: [],
  },
  {
    id: 'k6', caller_phone: '+66831110092', customer_id: null, customer_type: 'new',
    started_at: s6, ended_at: plus(s6, 121), stage: 'transcribed', topic: null, summary: null, line_error: null,
    transcript: [bot('สวัสดีค่ะ Heritage Overseas หินอ่อนยินดีให้บริการค่ะ'), cus('อยากทราบว่าโรงงานที่สามพรานเปิดให้เข้าไปดูหินวันเสาร์ไหมครับ'), bot('ได้ค่ะ ขอทราบชื่อและเบอร์ติดต่อกลับ เพื่อให้เจ้าหน้าที่ยืนยันเวลานะคะ')],
  },
  {
    id: 'k1', caller_name: 'คุณวิภาวรรณ สุขเจริญ', caller_company: 'บจก. ไลฟ์สไตล์โฮม', caller_phone: '+66811114521', customer_id: null, customer_type: 'new',
    started_at: s1, ended_at: plus(s1, 168), stage: 'sent', topic: 'สอบถามสินค้า', line_error: null,
    summary: 'คุณวิภาวรรณ จาก บจก. ไลฟ์สไตล์โฮม สนใจแกรนิตดำขัดเงา ขนาด 60×60 ซม. ประมาณ 180 ตร.ม. สำหรับปูพื้นโชว์รูมที่บางนา ต้องการของภายในเดือนมกราคม ขอให้ฝ่ายขายส่งใบเสนอราคาทาง LINE',
    transcript: [bot('สวัสดีค่ะ Heritage Overseas หินอ่อนยินดีให้บริการค่ะ'), cus('สนใจแกรนิตดำปูพื้นค่ะ ราคาเท่าไหร่คะ'), bot('ฝ่ายขายจะติดต่อกลับพร้อมใบเสนอราคานะคะ ขอทราบขนาดและจำนวนที่ต้องการค่ะ'), cus('60 คูณ 60 ประมาณ 180 ตารางเมตรค่ะ')],
  },
  {
    id: 'k2', caller_phone: '+66891111187', customer_id: 'c1', customer_type: 'existing',
    started_at: s2, ended_at: plus(s2, 92), stage: 'sent', topic: 'สั่งซื้อเพิ่ม', line_error: null,
    summary: 'คุณธนพลสั่งหินอ่อนคาราร่า 80×80 ซม. เพิ่ม 45 ตร.ม. ส่งไซต์ปากเกร็ดเหมือนเดิม ต้องการล็อตสีเดียวกับครั้งก่อน ขอให้เซลส์ยืนยันสต็อก',
    transcript: [bot('สวัสดีค่ะคุณธนพล หินอ่อนยินดีให้บริการค่ะ วันนี้ให้ช่วยเรื่องอะไรดีคะ'), cus('จะสั่งคาราร่าเพิ่มอีก 45 ตารางเมตรครับ'), bot('รับทราบค่ะ ขนาด 80 คูณ 80 เหมือนครั้งก่อนไหมคะ'), cus('ใช่ครับ ส่งที่ไซต์ปากเกร็ดเหมือนเดิม')],
  },
  {
    id: 'k3', caller_name: 'คุณมาลี ทองดี', caller_company: 'ร้านมาลีตกแต่ง', caller_phone: '+66861117730', customer_id: null, customer_type: 'new',
    started_at: s3, ended_at: plus(s3, 185), stage: 'failed', topic: 'การขนส่ง',
    line_error: 'โควตาข้อความ LINE ของเดือนนี้หมดแล้ว (แพ็กเกจฟรี 300 ข้อความ)',
    summary: 'คุณมาลี ร้านมาลีตกแต่ง สอบถามว่าส่งท็อปเคาน์เตอร์แกรนิตไปเชียงใหม่ได้ไหม และค่าขนส่งคิดอย่างไร ต้องการ 3 แผ่น ขอให้ฝ่ายขายโทรกลับช่วงบ่าย',
    transcript: [bot('สวัสดีค่ะ Heritage Overseas หินอ่อนยินดีให้บริการค่ะ'), cus('ส่งท็อปแกรนิตไปเชียงใหม่ได้ไหมคะ'), bot('ได้ค่ะ ฝ่ายขายจะแจ้งค่าขนส่งให้นะคะ ขอทราบจำนวนแผ่นค่ะ'), cus('สามแผ่นค่ะ โทรกลับช่วงบ่ายได้เลย')],
  },
  {
    id: 'k4', caller_phone: '+66921110416', customer_id: null, customer_type: 'new',
    started_at: s4, ended_at: plus(s4, 38), stage: 'sent', topic: 'วางสายก่อนจบ', line_error: null,
    summary: 'ลูกค้าถามว่ามีหินอ่อนขายไหม แล้ววางสายก่อนให้ชื่อและเบอร์ติดต่อ แนะนำให้โทรกลับเบอร์นี้',
    transcript: [bot('สวัสดีค่ะ Heritage Overseas หินอ่อนยินดีให้บริการค่ะ'), cus('มีหินอ่อนขายไหมคะ'), bot('มีค่ะ ขอทราบชื่อและบริษัทของคุณลูกค้าค่ะ'), cus('(วางสาย)')],
  },
  {
    id: 'k5', caller_phone: '+66811119902', customer_id: 'c2', customer_type: 'existing',
    started_at: s5, ended_at: plus(s5, 130), stage: 'sent', topic: 'การชำระเงิน',
    line_error: null,
    summary: 'คุณสมศักดิ์ขอเลขบัญชีสำหรับโอนมัดจำงานล็อบบี้เฟส 2 และขอใบกำกับภาษีในนาม บจก. สยามคอนโด ส่งทางอีเมล',
    transcript: [bot('สวัสดีค่ะคุณสมศักดิ์ หินอ่อนยินดีให้บริการค่ะ'), cus('จะโอนมัดจำงานเฟสสองครับ ขอเลขบัญชีหน่อย'), bot('รับทราบค่ะ ฝ่ายบัญชีจะส่งเลขบัญชีให้ทาง LINE นะคะ ต้องการใบกำกับภาษีด้วยไหมคะ'), cus('เอาครับ ส่งทางอีเมลเหมือนเดิม')],
  },
  {
    id: 'k0', caller_phone: '+66891111187', customer_id: 'c1', customer_type: 'existing',
    started_at: old1, ended_at: plus(old1, 95), stage: 'sent', topic: 'สอบถามสต็อก', line_error: null,
    summary: 'คุณธนพลสอบถามสต็อกหินอ่อนคาราร่า 80×80 ซม. ว่ามีพอสำหรับ 100 ตร.ม. ไหม',
    transcript: [],
  },
];
