# น้องหินอ่อน — Backend (Node.js + Express)

API ที่อยู่ระหว่าง **voicebot**, **Supabase** และ **LINE** · งานของ BE

```
voicebot ──(x-api-key)──▶ backend ──▶ Supabase (service_role)
                              │
LINE ◀──── push สรุป ─────────┤
LINE ──── webhook ──────────▶ │
หน้าเว็บ ──(token พนักงาน)──▶ │  ปุ่ม "ส่งใหม่", สถานะ LINE
```

## เริ่มใช้งาน

```bash
npm install
cp .env.example .env     # ใส่ค่าจริง
npm run dev              # http://localhost:4000
npm test                 # รันชุดทดสอบ
```

ถ้ายังไม่ใส่ค่า Supabase backend จะเก็บข้อมูลในหน่วยความจำ (ใช้ทดสอบบนเครื่องเท่านั้น ปิดแล้วข้อมูลหาย)

## ฐานข้อมูล

รัน `supabase/schema.sql` ใน Supabase › SQL Editor ได้ตาราง `customers`, `calls`, `settings` พร้อม RLS
- หน้าเว็บ (ล็อกอินแล้ว) อ่านทุกตาราง และแก้ `customers` ได้
- การเขียน `calls` และ `settings` ทำผ่าน backend (service_role) เท่านั้น

## API

### สำหรับ voicebot (header `x-api-key: <VOICEBOT_API_KEY>`)

| ขั้นตอน | Method / Path | Body | ผลลัพธ์ |
|---|---|---|---|
| ตอนรับสาย (ทักลูกค้าเก่าด้วยชื่อ) | `GET /api/customers/lookup?phone=0891111187` | – | `{ known, customer: { name, company } }` |
| 1. วางสาย | `POST /api/calls` | `{ caller_phone, started_at, ended_at }` | สายใหม่ `stage = received` |
| 2. ถอดความเสร็จ | `PATCH /api/calls/:id/transcript` | `{ transcript: [{ role: "bot"\|"customer", text }] }` | `stage = transcribed` |
| 3. สรุปเสร็จ | `PATCH /api/calls/:id/summary` | `{ summary, summary_en?, topic?, caller_name?, caller_company? }` | ส่ง LINE ทันที ได้ `stage = sent` หรือ `failed` + `line_error` |

สรุปเป็นข้อความอิสระ ไม่ใช้ template ตายตัว · ส่ง `summary_en` มาด้วยถ้าต้องการสรุปภาษาอังกฤษ

### สำหรับหน้าเว็บ (header `Authorization: Bearer <Supabase access token>`)

| Method / Path | ใช้ทำอะไร |
|---|---|
| `POST /api/calls/:id/push` | ปุ่ม "ส่งใหม่" ในหน้าสถานะงาน |
| `GET /api/line/status` | เชื่อม LINE แล้วหรือยัง + โควตาข้อความเดือนนี้ + จำนวนสมาชิกในกลุ่ม |
| `PUT /api/settings/summary` | `{ lang: "th"\|"en"\|"both", includePhone }` ภาษาของสรุปที่ส่งเข้า LINE |

### สำหรับ LINE

| Method / Path | |
|---|---|
| `POST /api/line/webhook` | ตรวจ `X-Line-Signature` แล้ว เมื่อเชิญบอทเข้ากลุ่ม ระบบจะจำ Group ID ให้เอง |

ตั้งค่าที่ LINE Developers › Messaging API › Webhook URL = `https://<โดเมน backend>/api/line/webhook` แล้วเปิด Use webhook

## ข้อจำกัดของ LINE ที่ระบบจัดการให้แล้ว

- ข้อความตัวอักษร 1 ข้อความยาวได้ไม่เกิน 5,000 ตัวอักษร ระบบตัดให้อัตโนมัติ (`src/lib/message.js`)
- แพ็กเกจฟรีของ LINE OA ในไทยส่งได้ 300 ข้อความต่อเดือน และการส่งเข้ากลุ่มนับตามจำนวนสมาชิก ถ้าโควตาหมด LINE จะตอบ 429 ระบบตั้งสายนั้นเป็น `failed` พร้อมเหตุผลภาษาไทย ทีมขายกด "ส่งใหม่" ได้หลังลูกค้าเติมโควตา
- Agent ที่ดึงข้อมูลไปใช้ต่อ ให้เชื่อมผ่าน MCP ตามที่ทีมตกลงไว้

## Deploy ขึ้น Vercel (ยังไม่ได้ทำ)

`src/app.js` export แอป Express เป็น default ไว้ให้ Vercel ใช้
1. ที่ Vercel สร้าง Project ใหม่จาก repo เดียวกัน ตั้ง **Root Directory = `backend`**
2. ใส่ Environment Variables ตาม `.env.example`
3. Deploy แล้วนำโดเมนไปใส่ `NEXT_PUBLIC_BACKEND_URL` ของ frontend และ Webhook URL ของ LINE

## โครงสร้างไฟล์

```
src/
  app.js            เส้นทาง API ทั้งหมด + ตรวจสิทธิ์
  server.js         รันบนเครื่อง (npm run dev)
  lib/pipeline.js   ขั้นตอน รับสาย → ถอดความ → สรุป → ส่ง LINE
  lib/line.js       เรียก LINE API, ตรวจลายเซ็น, แปล error เป็นภาษาไทย
  lib/message.js    สร้างข้อความสรุป (ไทย/อังกฤษ) และตัดไม่ให้เกิน 5,000 ตัวอักษร
  lib/repo.js       ที่เก็บข้อมูล Supabase / หน่วยความจำ
  lib/phone.js      แปลงเบอร์เป็น +66 (ต้องตรงกับ frontend)
supabase/schema.sql ตารางและ RLS
test/               ชุดทดสอบ (npm test)
```
