# น้องหินอ่อน — Frontend (Next.js + React)

หน้าเว็บสำหรับทีมขาย Heritage Overseas · งานของทีม FE

| หน้า | ที่อยู่ | ต้องล็อกอิน |
|---|---|---|
| หน้าแรก | `/` | ไม่ต้อง |
| ล็อกอิน | `/login` | ไม่ต้อง |
| Dashboard (ภาพรวมสายและนาทีคงเหลือ) | `/dashboard` | ต้อง |
| สถานะงาน (Kanban: รับสาย → ถอดความ → สรุป → ส่ง LINE / ส่งไม่สำเร็จ) | `/pipeline` | ต้อง |
| รายชื่อลูกค้า (ดาวน์โหลด Template, นำเข้า CSV, คลิกดูประวัติการโทร) | `/customers` | ต้อง |
| ตั้งค่า (LINE + โควตา, ภาษาของสรุป, เวลาทำการรายสัปดาห์, แจ้งเตือนนาทีเหลือน้อย, เสียงบอท, รายชื่อหิน) | `/settings` | ต้อง |

## เริ่มใช้งาน

```bash
npm install
npm run dev        # http://localhost:3000
```

ถ้ายังไม่ได้ใส่ค่า Supabase เว็บจะเปิดใน **โหมดข้อมูลตัวอย่าง** กดปุ่ม "เข้าสู่โหมดเดโม" ที่หน้าล็อกอินได้เลย ทีม FE จึงทำงานได้โดยไม่ต้องรอ backend

## ตั้งค่า (`.env.local`)

คัดลอก `.env.example` เป็น `.env.local`

| ตัวแปร | ใช้ทำอะไร |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | อ่านรายการสาย/ลูกค้า และล็อกอิน (anon key เท่านั้น) |
| `NEXT_PUBLIC_BACKEND_URL` | ที่อยู่ backend ใช้กับปุ่ม "ส่งใหม่" และแสดง Webhook URL ในหน้าตั้งค่า |

ตาราง ฐานข้อมูล และ API ทั้งหมดอยู่ใน `../backend`

## ข้อมูลคุยกับใครบ้าง

- **อ่าน** สายและลูกค้า: ตรงจาก Supabase (anon key + RLS ต้องล็อกอิน) และได้สายใหม่ทันทีผ่าน Realtime
- **เพิ่ม/แก้/ลบ** ลูกค้า: ตรงจาก Supabase
- **ส่ง LINE ใหม่**: เรียก backend `POST /api/calls/:id/push` พร้อม token ของพนักงาน
- ตัวเลขโควตา LINE ในหน้าเว็บยังเป็นตัวอย่าง (`DEMO_LINE_QUOTA` ใน `lib/format.js`) ของจริงให้ดึงจาก backend `GET /api/line/status`

## Deploy ขึ้น Vercel (ยังไม่ได้ทำ)

1. Push ขึ้น GitHub แล้วที่ vercel.com กด Add New › Project เลือก repo และตั้ง **Root Directory = `frontend`**
2. ใส่ Environment Variables 3 ตัวตามตารางด้านบน
3. กด Deploy

ทำไฟล์เดโมแบบ static ได้ด้วย `STATIC_EXPORT=1 npm run build` (ได้โฟลเดอร์ `out/`)

## โครงสร้างไฟล์

```
app/
  layout.jsx                 โครงหลัก ฟอนต์ และ AuthProvider
  globals.css                สีและสไตล์ทั้งหมด (หินอ่อนดำ + ทอง)
  page.jsx                   หน้าแรก
  login/page.jsx             หน้าล็อกอิน
  (app)/layout.jsx           ด่านล็อกอิน + เมนูซ้าย + โหลดข้อมูล
  (app)/dashboard/page.jsx   Dashboard
  (app)/pipeline/page.jsx    สถานะงาน (Kanban)
  (app)/customers/page.jsx   รายชื่อลูกค้า
  (app)/settings/page.jsx    ตั้งค่า
components/                  โลโก้และลายหินอ่อน (Brand.jsx) เมนูซ้าย ไอคอน ป้ายสถานะ
lib/
  auth.jsx                   ล็อกอิน ออกจากระบบ โหมดเดโม
  store.jsx                  ดึงข้อมูล Supabase + Realtime + ส่งใหม่ผ่าน backend
  supabase.js                เชื่อม Supabase และที่อยู่ backend
  mock.js                    ข้อมูลตัวอย่าง
  phone.js / csv.js / format.js
```
