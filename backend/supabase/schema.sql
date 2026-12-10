-- Project Marble: ตารางสำหรับ demo
-- รันใน Supabase > SQL Editor

create table if not exists customers (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique,          -- รูปแบบ +66xxxxxxxxx
  name text not null,
  company text,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists calls (
  id uuid primary key default gen_random_uuid(),
  caller_phone text not null,
  caller_name text,                    -- ชื่อที่ลูกค้าใหม่บอกในสาย (ถ้ามี)
  caller_company text,
  customer_id uuid references customers(id) on delete set null,
  customer_type text not null check (customer_type in ('existing', 'new')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  -- ขั้นตอน: received (รับสาย) → transcribed (ถอดความ) → summarized (สรุป) → sent (ส่ง LINE) | failed (ส่ง LINE ไม่สำเร็จ)
  stage text not null default 'received' check (stage in ('received', 'transcribed', 'summarized', 'sent', 'failed')),
  topic text,                          -- หัวข้อสั้น ๆ ที่ AI ตั้งให้ เช่น สอบถามสินค้า, การขนส่ง, การชำระเงิน
  summary text,                        -- สรุปภาษาไทย แบบข้อความอิสระ ไม่ใช้ template ตายตัว
  summary_en text,                     -- สรุปภาษาอังกฤษ (สำหรับเจ้าของที่ไม่ได้พูดไทย)
  enquiry jsonb,                        -- รายละเอียดการสอบถามหินที่ผู้โทรยืนยัน
  transcript jsonb not null default '[]'::jsonb,
  -- [ { "role": "bot" | "customer", "text": "..." } ]
  line_error text                      -- สาเหตุที่ส่ง LINE ไม่สำเร็จ เช่น โควตาข้อความของลูกค้าหมด
);

create index if not exists calls_started_at_idx on calls (started_at desc);
create index if not exists calls_stage_idx on calls (stage);

-- ค่าตั้งค่าทั่วไป เช่น line_group_id, summary_prefs
-- ค่าลับของ LINE (secret, token) เก็บใน environment ของ backend เท่านั้น ห้ามเก็บในตารางนี้
create table if not exists settings (
  key text primary key,
  value jsonb,
  updated_at timestamptz not null default now()
);

-- เปิด Realtime ให้ Dashboard เห็นสายใหม่ทันที
alter publication supabase_realtime add table calls;

-- เฉพาะผู้ใช้ที่ล็อกอินแล้วเท่านั้นที่อ่านและเขียนได้
-- backend ใช้ service_role key (ข้าม RLS ได้) หน้าเว็บใช้ anon key + ล็อกอิน
alter table customers enable row level security;
alter table calls enable row level security;
alter table settings enable row level security;

create policy "staff read customers" on customers for select to authenticated using (true);
create policy "staff write customers" on customers for all to authenticated using (true) with check (true);
create policy "staff read calls" on calls for select to authenticated using (true);
create policy "staff read settings" on settings for select to authenticated using (true);
-- การเขียน calls และ settings ทำผ่าน backend (service_role) เท่านั้น
