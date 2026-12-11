// ข้อมูลตัวอย่างสำหรับโหมดที่ยังไม่ได้ต่อ Supabase (ชื่อและเบอร์เป็นของสมมติ)
// เวลาทุกสายคำนวณย้อนหลังจาก "ตอนนี้" เสมอ จึงไม่มีสายไหนเวลาล้ำอนาคต ไม่ว่าจะเปิดเดโมกี่โมง

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

// สายของวันนี้: กี่นาทีที่แล้ว
const minutesAgo = (m) => new Date(Date.now() - m * MIN).toISOString();

// สายของวันก่อน ๆ: ย้อนไป n วัน ตามเวลาที่กำหนด (อดีตแน่นอนเพราะ n >= 1)
const daysAgoAt = (n, hh, mm) => {
  const d = new Date(Date.now() - n * DAY);
  d.setHours(hh, mm, 0, 0);
  return d.toISOString();
};

// วันเสาร์ล่าสุดที่ผ่านมาแล้ว (อย่างน้อย 1 วันก่อน) ใช้โชว์สายที่โทรเข้าวันหยุด
const lastSaturdayAt = (hh, mm) => {
  const today = new Date().getDay(); // 0 = อาทิตย์, 6 = เสาร์
  const back = ((today - 6 + 7) % 7) || 7;
  return daysAgoAt(back, hh, mm);
};

const plus = (iso, sec) => new Date(new Date(iso).getTime() + sec * 1000).toISOString();

export const mockCustomers = [
  { id: 'c1', phone: '+66891111187', name: 'คุณธนพล ศรีวงศ์', company: 'หจก. ธนพลก่อสร้าง', note: 'ลูกค้าประจำ สั่งหินอ่อนคาราร่าเป็นหลัก', created_at: '2026-09-01T00:00:00Z' },
  { id: 'c2', phone: '+66811119902', name: 'คุณสมศักดิ์ วงศ์ไทย', company: 'บจก. สยามคอนโด', note: 'โครงการคอนโดเฟส 2', created_at: '2026-08-12T00:00:00Z' },
  { id: 'c3', phone: '+66821113344', name: 'คุณปรียา แสงทอง', company: 'บจก. พรีม่า อินทีเรีย', note: '', created_at: '2026-07-20T00:00:00Z' },
  { id: 'c4', phone: '+66871116120', name: 'คุณอนุชา เพชรรัตน์', company: 'อนุชาการช่าง', note: 'ส่งรถมารับหินเองที่โรงงาน', created_at: '2026-06-02T00:00:00Z' },
  { id: 'c5', phone: '+66951112271', name: 'คุณกมลชนก บุญมา', company: 'บจก. โฮมดีไซน์ 99', note: 'ขอใบกำกับภาษีทุกครั้ง', created_at: '2026-05-15T00:00:00Z' },
  { id: 'c6', phone: '+66841115508', name: 'คุณวีระ จันทร์เพ็ญ', company: 'หจก. วีระวัสดุ', note: '', created_at: '2026-04-09T00:00:00Z' },
];

const bot = (text) => ({ role: 'bot', text });
const cus = (text) => ({ role: 'customer', text });
const GREET = 'สวัสดีค่ะ Heritage Overseas หินอ่อนยินดีให้บริการค่ะ';

// เวลาเริ่มของแต่ละสาย
const t = {
  k7: minutesAgo(3),
  k6: minutesAgo(15),
  k1: minutesAgo(48),
  k2: minutesAgo(130),
  k3: minutesAgo(240),
  k5: minutesAgo(285),
  k8: daysAgoAt(1, 19, 40), // หลังเลิกงาน
  k9: daysAgoAt(2, 12, 20), // พักเที่ยง
  k10: lastSaturdayAt(10, 35), // วันหยุด
  k0: daysAgoAt(4, 10, 15), // ในเวลาทำการ
};

// stage: received → transcribed → summarized → sent | failed
// summary / summary_en เป็นข้อความอิสระ (Free-form) ไม่ล็อก template ตายตัว
// enquiry (ไม่บังคับ) ใช้ทำป้ายข้อมูลสั้น ๆ เฉพาะสายสั่งซื้อที่ลูกค้าให้ข้อมูลมา
export const mockCalls = [
  // 1) กำลังประมวลผล: เพิ่งวางสาย ยังถอดความไม่เสร็จ
  {
    id: 'k7', caller_phone: '+66951112271', customer_id: 'c5', customer_type: 'existing',
    started_at: t.k7, ended_at: plus(t.k7, 74), stage: 'received', topic: null, summary: null, summary_en: null, line_error: null,
    transcript: [],
  },
  // 2) กำลังประมวลผล: ถอดความเสร็จ กำลังสรุป (เรื่องนัดเข้าดูหินที่โรงงาน)
  {
    id: 'k6', caller_phone: '+66831110092', customer_id: null, customer_type: 'new',
    started_at: t.k6, ended_at: plus(t.k6, 121), stage: 'transcribed', topic: null, summary: null, summary_en: null, line_error: null,
    transcript: [
      bot(GREET),
      cus('อยากทราบว่าโรงงานที่สามพรานเปิดให้เข้าไปดูหินวันเสาร์ไหมครับ'),
      bot('ได้ค่ะ ขอทราบชื่อและเบอร์ติดต่อกลับ เพื่อให้เจ้าหน้าที่ยืนยันเวลานะคะ'),
    ],
  },
  // 3) ลูกค้าใหม่ให้สเปกครบ 6 อย่าง + ถามราคา → บอทปฏิเสธแจ้งราคาอย่างสุภาพ
  {
    id: 'k1', caller_name: 'คุณวิภาวรรณ สุขเจริญ', caller_company: 'บจก. ไลฟ์สไตล์โฮม', caller_phone: '+66811114521',
    customer_id: null, customer_type: 'new',
    started_at: t.k1, ended_at: plus(t.k1, 168), stage: 'sent', topic: 'สอบถามสินค้า', line_error: null,
    enquiry: {
      name: 'คุณวิภาวรรณ', company: 'บจก. ไลฟ์สไตล์โฮม', stone_type: 'แกรนิตดำ ขัดเงา',
      size: '60 × 60 ซม.', quantity: '180 ตร.ม.', delivery_location: 'บางนา กรุงเทพฯ',
    },
    summary: 'คุณวิภาวรรณ จาก บจก. ไลฟ์สไตล์โฮม สนใจแกรนิตดำขัดเงา ขนาด 60×60 ซม. ประมาณ 180 ตร.ม. สำหรับปูพื้นโชว์รูมที่บางนา ต้องการของภายในเดือนมกราคม ลูกค้าถามราคาต่อตารางเมตร บอทแจ้งว่าฝ่ายขายจะส่งใบเสนอราคาทาง LINE',
    summary_en: 'Khun Wipawan from Lifestyle Home Co., Ltd. wants polished black granite, 60×60 cm, about 180 sq.m. for a showroom floor in Bang Na, needed by January. She asked for the price per sq.m.; the bot said Sales will send a quotation via LINE.',
    transcript: [
      bot(GREET),
      cus('สวัสดีค่ะ ดิฉันวิภาวรรณ จากบริษัทไลฟ์สไตล์โฮมค่ะ สนใจแกรนิตดำขัดเงาปูพื้นโชว์รูม'),
      bot('ยินดีค่ะคุณวิภาวรรณ ขอทราบขนาดและจำนวนที่ต้องการค่ะ'),
      cus('60 คูณ 60 ประมาณ 180 ตารางเมตรค่ะ ตารางเมตรละเท่าไหร่คะ'),
      bot('ขออภัยค่ะ หินอ่อนแจ้งราคาทางโทรศัพท์ไม่ได้ ฝ่ายขายจะส่งใบเสนอราคาให้ทาง LINE ค่ะ ขอทราบสถานที่จัดส่งด้วยค่ะ'),
      cus('ส่งที่โชว์รูมบางนาค่ะ ต้องการภายในเดือนมกราคม'),
      bot('ทวนข้อมูลนะคะ แกรนิตดำขัดเงา 60 คูณ 60 ประมาณ 180 ตารางเมตร ส่งบางนา ภายในมกราคม ถูกต้องไหมคะ'),
      cus('ถูกต้องค่ะ'),
    ],
  },
  // 4) ลูกค้าเก่าโทรสั่งเพิ่ม บอทจำเบอร์ได้ ทักชื่อทันที
  {
    id: 'k2', caller_phone: '+66891111187', customer_id: 'c1', customer_type: 'existing',
    started_at: t.k2, ended_at: plus(t.k2, 92), stage: 'sent', topic: 'สั่งซื้อเพิ่ม', line_error: null,
    summary: 'คุณธนพลสั่งหินอ่อนคาราร่า 80×80 ซม. เพิ่ม 45 ตร.ม. ส่งไซต์ปากเกร็ดเหมือนเดิม ต้องการล็อตสีเดียวกับครั้งก่อน ขอให้เซลส์ยืนยันสต็อก',
    summary_en: 'Khun Thanaphon is reordering 45 sq.m. of Carrara marble, 80×80 cm, delivered to the same Pak Kret site. He wants the same colour lot as last time; Sales to confirm stock.',
    transcript: [
      bot('สวัสดีค่ะคุณธนพล หินอ่อนยินดีให้บริการค่ะ วันนี้ให้ช่วยเรื่องอะไรดีคะ'),
      cus('จะสั่งคาราร่าเพิ่มอีก 45 ตารางเมตรครับ'),
      bot('รับทราบค่ะ ขนาด 80 คูณ 80 เหมือนครั้งก่อนไหมคะ'),
      cus('ใช่ครับ ส่งที่ไซต์ปากเกร็ดเหมือนเดิม ขอล็อตสีเดียวกันนะ'),
    ],
  },
  // 5) เรื่องขนส่ง (ไม่ใช่การสั่งหิน) + ส่ง LINE ไม่สำเร็จเพราะโควตาของลูกค้าเต็ม
  {
    id: 'k3', caller_phone: '+66871116120', customer_id: 'c4', customer_type: 'existing',
    started_at: t.k3, ended_at: plus(t.k3, 134), stage: 'failed', topic: 'การขนส่ง',
    line_error: 'โควตาข้อความ LINE รายเดือนของบัญชีลูกค้าเต็มแล้ว (แพ็กเกจฟรี 300 ข้อความ) ระบบน้องหินอ่อนทำงานครบทุกขั้น ลูกค้าต้องเพิ่มโควตาใน LINE Official Account',
    summary: 'คุณอนุชาขอนัดคิวรถหกล้อเข้ารับหินที่โรงงานสามพรานวันพฤหัสนี้ ช่วง 9 โมงเช้า ขอให้ฝ่ายคลังยืนยันคิวและเตรียมพาเลทไว้ให้',
    summary_en: 'Khun Anucha wants to book a 6-wheel truck to pick up stone at the Sam Phran factory this Thursday around 9 am. Warehouse to confirm the slot and prepare the pallets.',
    transcript: [
      bot('สวัสดีค่ะคุณอนุชา หินอ่อนยินดีให้บริการค่ะ'),
      cus('จะส่งรถหกล้อเข้าไปรับหินที่โรงงานวันพฤหัสครับ ได้คิวกี่โมง'),
      bot('รับทราบค่ะ ต้องการเข้าช่วงไหนคะ หินอ่อนจะให้ฝ่ายคลังยืนยันคิวกลับไปนะคะ'),
      cus('ประมาณเก้าโมงเช้าครับ เตรียมพาเลทไว้ให้ด้วย'),
    ],
  },
  // 6) เรื่องการชำระเงิน / วางบิล (ไม่ใช่การสั่งหิน)
  {
    id: 'k5', caller_phone: '+66811119902', customer_id: 'c2', customer_type: 'existing',
    started_at: t.k5, ended_at: plus(t.k5, 130), stage: 'sent', topic: 'การชำระเงิน', line_error: null,
    summary: 'คุณสมศักดิ์ขอเลขบัญชีสำหรับโอนมัดจำงานล็อบบี้เฟส 2 และขอใบกำกับภาษีในนาม บจก. สยามคอนโด ส่งทางอีเมล ถามรอบวางบิลว่าตัดทุกวันที่ 25 ใช่ไหม',
    summary_en: 'Khun Somsak asked for the bank account to pay the deposit for the Phase 2 lobby, and a tax invoice in the name of Siam Condo Co., Ltd. by email. He also asked whether billing is cut off on the 25th.',
    transcript: [
      bot('สวัสดีค่ะคุณสมศักดิ์ หินอ่อนยินดีให้บริการค่ะ'),
      cus('จะโอนมัดจำงานเฟสสองครับ ขอเลขบัญชีหน่อย แล้ววางบิลตัดวันที่ 25 ใช่ไหม'),
      bot('รับทราบค่ะ ฝ่ายบัญชีจะส่งเลขบัญชีและยืนยันรอบวางบิลให้ทาง LINE นะคะ ต้องการใบกำกับภาษีด้วยไหมคะ'),
      cus('เอาครับ ส่งทางอีเมลเหมือนเดิม'),
    ],
  },
  // 7) หลังเลิกงาน: ลูกค้าใหม่ถามราคา บอทปฏิเสธแจ้งราคา
  {
    id: 'k8', caller_name: 'คุณภาคิน ทองมา', caller_company: 'บจก. บ้านสวยเรสซิเดนซ์', caller_phone: '+66861117730',
    customer_id: null, customer_type: 'new',
    started_at: t.k8, ended_at: plus(t.k8, 142), stage: 'sent', topic: 'สอบถามสินค้า', line_error: null,
    enquiry: { name: 'คุณภาคิน', company: 'บจก. บ้านสวยเรสซิเดนซ์', stone_type: 'หินอ่อนขาว', size: '60 × 120 ซม.' },
    summary: 'คุณภาคิน จาก บจก. บ้านสวยเรสซิเดนซ์ โทรมาหลังเลิกงาน สนใจหินอ่อนขาว 60×120 ซม. สำหรับล็อบบี้คอนโด ยังไม่ทราบจำนวนแน่นอน ถามราคา บอทแจ้งว่าฝ่ายขายจะติดต่อกลับพร้อมใบเสนอราคาพรุ่งนี้เช้า',
    summary_en: 'Khun Pakin from Baan Suay Residence Co., Ltd. called after hours about white marble, 60×120 cm, for a condo lobby. Quantity not confirmed yet. He asked for prices; the bot said Sales will call back with a quotation tomorrow morning.',
    transcript: [
      bot(GREET),
      cus('มีหินอ่อนขาวขนาด 60 คูณ 120 ไหมครับ ราคาเท่าไหร่'),
      bot('มีค่ะ แต่หินอ่อนแจ้งราคาทางโทรศัพท์ไม่ได้ ฝ่ายขายจะโทรกลับพร้อมใบเสนอราคาพรุ่งนี้เช้านะคะ ขอทราบชื่อและบริษัทค่ะ'),
      cus('ภาคิน บริษัทบ้านสวยเรสซิเดนซ์ครับ ทำล็อบบี้คอนโด'),
    ],
  },
  // 8) พักเที่ยง: นัดเข้าดูหินที่โรงงาน
  {
    id: 'k9', caller_name: 'คุณจิราพร แก้วใส', caller_company: 'จิราพร อินทีเรีย', caller_phone: '+66921110416',
    customer_id: null, customer_type: 'new',
    started_at: t.k9, ended_at: plus(t.k9, 96), stage: 'sent', topic: 'นัดหมายเข้าโรงงาน', line_error: null,
    summary: 'คุณจิราพร จิราพร อินทีเรีย ขอนัดเข้าดูหินแกรนิตที่โรงงานสามพรานวันเสาร์นี้ช่วงบ่าย พาลูกค้าไปด้วย 2 คน ถามว่ามีที่จอดรถไหม',
    summary_en: 'Khun Jiraporn of Jiraporn Interior wants to visit the Sam Phran factory this Saturday afternoon to see granite, bringing 2 clients. She asked whether parking is available.',
    transcript: [
      bot(GREET),
      cus('ขอนัดเข้าไปดูหินที่โรงงานวันเสาร์บ่ายได้ไหมคะ จะพาลูกค้าไปด้วยสองคน มีที่จอดรถไหม'),
      bot('ได้ค่ะ หินอ่อนจะให้เจ้าหน้าที่ยืนยันเวลาและแจ้งเรื่องที่จอดรถกลับไปนะคะ'),
    ],
  },
  // 9) วันหยุด: ถามเรื่องส่งต่างจังหวัด
  {
    id: 'k10', caller_name: 'คุณมาลี ทองดี', caller_company: 'ร้านมาลีตกแต่ง', caller_phone: '+66831234567',
    customer_id: null, customer_type: 'new',
    started_at: t.k10, ended_at: plus(t.k10, 185), stage: 'sent', topic: 'การขนส่ง', line_error: null,
    summary: 'คุณมาลี ร้านมาลีตกแต่ง โทรมาวันเสาร์ ถามว่าส่งท็อปเคาน์เตอร์แกรนิต 3 แผ่นไปเชียงใหม่ได้ไหม และค่าขนส่งคิดอย่างไร ขอให้ฝ่ายขายโทรกลับวันจันทร์',
    summary_en: 'Khun Malee of Malee Decor called on Saturday asking whether 3 granite countertops can be shipped to Chiang Mai and how delivery is charged. She asked Sales to call back on Monday.',
    transcript: [
      bot(GREET),
      cus('ส่งท็อปแกรนิตไปเชียงใหม่ได้ไหมคะ สามแผ่น ค่าส่งคิดยังไง'),
      bot('ส่งได้ค่ะ ฝ่ายขายจะแจ้งค่าขนส่งให้วันจันทร์นะคะ'),
    ],
  },
  // 10) ในเวลาทำการ วันก่อน: ลูกค้าเก่าถามสต็อก
  {
    id: 'k0', caller_phone: '+66891111187', customer_id: 'c1', customer_type: 'existing',
    started_at: t.k0, ended_at: plus(t.k0, 95), stage: 'sent', topic: 'สอบถามสต็อก', line_error: null,
    summary: 'คุณธนพลสอบถามสต็อกหินอ่อนคาราร่า 80×80 ซม. ว่ามีพอสำหรับ 100 ตร.ม. ไหม',
    summary_en: 'Khun Thanaphon asked whether there is enough Carrara marble, 80×80 cm, in stock for 100 sq.m.',
    transcript: [
      bot('สวัสดีค่ะคุณธนพล หินอ่อนยินดีให้บริการค่ะ'),
      cus('คาราร่า 80 คูณ 80 มีพอร้อยตารางเมตรไหมครับ'),
      bot('หินอ่อนจะให้เซลส์เช็กสต็อกแล้วแจ้งกลับนะคะ'),
    ],
  },
];

// สินค้าตัวอย่าง (ชุดเดียวกับ backend/supabase/seed_products.sql) ไม่มีราคาและสต๊อก
export const mockProducts = [
  {
    "id": "88979eb4-3a31-5c01-bf6f-0137c86f2bfd",
    "name": "แกรนิตดำ Absolute Black",
    "category": "หินแกรนิต",
    "description": "สีดำเรียบ ผิวขัดเงาหรือผิวด้าน แผ่นปูพื้น 30×60, 60×60 ซม. หนา 2 ซม. และแผ่นใหญ่สำหรับตัดท็อปเคาน์เตอร์ ใช้ได้ทั้งภายในและภายนอก",
    "enabled": true
  },
  {
    "id": "ef863668-03b1-5e81-9d3a-3290c1ee4481",
    "name": "แกรนิตเทา G603",
    "category": "หินแกรนิต",
    "description": "สีเทาอ่อนลายจุด ผิวขัดเงา ผิวพ่นไฟ หรือผิวพ่นทราย นิยมปูทางเดิน ลานจอดรถ และพื้นภายนอก แผ่น 30×60, 60×60 ซม.",
    "enabled": true
  },
  {
    "id": "25ad8d20-38ec-527c-926d-866facd10119",
    "name": "แกรนิตแดง Imperial Red",
    "category": "หินแกรนิต",
    "description": "สีแดงอมชมพูลายจุด ผิวขัดเงา ใช้ปูพื้น ผนัง บันได และงานตกแต่งหน้าอาคาร",
    "enabled": true
  },
  {
    "id": "6823e436-1541-53d1-a016-d2788fc044b8",
    "name": "แกรนิตเขียว Verde Ubatuba",
    "category": "หินแกรนิต",
    "description": "สีเขียวเข้มเกือบดำ ประกายทอง ผิวขัดเงา นิยมทำท็อปครัวและท็อปห้องน้ำ",
    "enabled": true
  },
  {
    "id": "b6098a4c-c692-5f24-9963-1edacb813b08",
    "name": "หินอ่อนขาว Carrara",
    "category": "หินอ่อน",
    "description": "สีขาวลายเทาบาง ผิวขัดเงาหรือผิวด้าน ใช้ปูพื้นและผนังภายใน ห้องน้ำ ท็อปโต๊ะ แผ่น 60×60, 60×120 ซม. และแผ่นใหญ่",
    "enabled": true
  },
  {
    "id": "4bfe639c-eb8a-5a46-81d7-7591a783b3b7",
    "name": "หินอ่อนครีม Crema Marfil",
    "category": "หินอ่อน",
    "description": "สีครีมเบจ ลายอ่อน ผิวขัดเงา ใช้ปูพื้นและผนังภายใน ล็อบบี้ และงานตกแต่งโทนอบอุ่น",
    "enabled": true
  },
  {
    "id": "371c0c3b-4972-5356-91f7-2346ac0f5897",
    "name": "หินอ่อนดำ Nero Marquina",
    "category": "หินอ่อน",
    "description": "สีดำลายขาวคม ผิวขัดเงา ใช้ผนังตกแต่ง ท็อปโต๊ะ และงานตกแต่งภายใน",
    "enabled": true
  },
  {
    "id": "de716a5a-e3c8-55dd-ad15-4cb05326cc3c",
    "name": "ท็อปเคาน์เตอร์ สั่งตัดตามแบบ",
    "category": "งานสั่งตัด",
    "description": "ตัดและเจียขอบท็อปครัว ท็อปห้องน้ำ และท็อปโต๊ะจากแกรนิตหรือหินอ่อนตามแบบหรือขนาดหน้างาน ฝ่ายขายนัดวัดหน้างานและแจ้งรายละเอียดเอง",
    "enabled": true
  },
  {
    "id": "ced6a113-96cc-5b35-879a-9025d5802e6d",
    "name": "บันไดหิน ลูกตั้งลูกนอน",
    "category": "งานสั่งตัด",
    "description": "ตัดลูกตั้งลูกนอนและชานพักบันไดตามขนาดหน้างาน ทำขอบกันลื่นได้ เลือกได้ทั้งแกรนิตและหินอ่อน",
    "enabled": true
  },
  {
    "id": "b3664cf3-2c65-56e3-b193-891224eb48e3",
    "name": "หินอ่อนเขียว Verde Guatemala",
    "category": "หินอ่อน",
    "description": "สีเขียวเข้มลายขาว ผิวขัดเงา ใช้งานตกแต่งภายใน",
    "enabled": false
  }
];
