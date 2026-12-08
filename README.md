# น้องหินอ่อน

AI รับสายภาษาไทยสำหรับ Heritage Overseas: รับสาย → ถอดความ → สรุป → ส่งเข้ากลุ่ม LINE

```
nong-hinon/
├── frontend/   หน้าเว็บ Next.js สำหรับทีมขาย (ทีม FE)
└── backend/    API Express + ฐานข้อมูล Supabase + LINE (ทีม BE)
```

## ภาพรวม

```
ลูกค้าโทร ─▶ voicebot (ElevenLabs ASR) ─▶ backend ─▶ Supabase ◀─ frontend (อ่านผ่าน Realtime)
                                             │
                                             └──▶ LINE กลุ่มทีมขาย
```

- **voicebot** เรียก backend 3 ครั้งต่อสาย: วางสาย, ถอดความเสร็จ, สรุปเสร็จ (ดู `backend/README.md`)
- **backend** บันทึกลง Supabase และส่งสรุปเข้า LINE
- **frontend** อ่านข้อมูลจาก Supabase โดยตรง เห็นสายใหม่ทันที และเรียก backend เฉพาะปุ่ม "ส่งใหม่"

## รันบนเครื่องทั้งสองฝั่ง

```bash
cd backend  && npm install && npm run dev    # http://localhost:4000
cd frontend && npm install && npm run dev    # http://localhost:3000
```

ทั้งสองฝั่งรันได้โดยไม่ต้องมี Supabase หรือ LINE: frontend มีโหมดเดโม ส่วน backend เก็บข้อมูลในหน่วยความจำ

## Deploy

แยกเป็น 2 Project บน Vercel จาก repo เดียวกัน ตั้ง Root Directory เป็น `frontend` และ `backend` ตามลำดับ (รายละเอียดใน README ของแต่ละฝั่ง)
