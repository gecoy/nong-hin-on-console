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

### เชื่อม Voicebot สำหรับเดโมสายจริง

1. โปรเจกต์ Supabase เดิมให้รัน `supabase/migrations/20261210_call_enquiry.sql` หนึ่งครั้ง ก่อนรับสายที่ส่งรายละเอียดแบบแยกช่อง โปรเจกต์ใหม่ใช้ `supabase/schema.sql`
2. ตั้ง URL หน้าเว็บและ API ที่เข้าถึงได้จากระบบโทรศัพท์ ตั้ง `FRONTEND_ORIGIN` เป็น origin ของ Dashboard และตั้งค่า LINE สำหรับกลุ่มที่ใช้เดโมจากหน้า Settings
3. ในโปรเจกต์ Voicebot ที่รับสายจากเบอร์เดิม ให้ต่อ MCP ที่ `https://<โดเมน backend>/api/mcp` ด้วย `x-api-key` ตรวจว่า SIP/ระบบโทรศัพท์ส่งเลขผู้โทรจริงมาถึง Agent แล้วเรียก `lookup_customer` ด้วยเลขนั้นก่อนทักชื่อ
4. **บันทึกสายได้ทางเดียวต่อ Agent** ถ้าใช้ Webhook ของ Botnoi (หัวข้อด้านล่าง ซึ่งแนะนำ) ห้ามเปิดเครื่องมือ `submit_call_record` และห้ามเรียก `POST /api/calls` ซ้ำ ไม่อย่างนั้นสายเดียวจะขึ้น 2 รายการและส่ง LINE 2 ครั้ง (เสียโควตาข้อความ 2 เท่า) ถ้าไม่ใช้ Webhook ให้ส่ง `submit_call_record` ผ่าน MCP หรือ `POST /api/calls` ครั้งเดียว พร้อม `caller_phone`, `started_at`, `ended_at` และ `transcript` หรือสรุปที่ระบบ Voicebot สร้าง ถ้าเป็นสายสอบถามหิน ให้ส่ง `enquiry` เป็น object ที่มีข้อความที่ยืนยันแล้วในช่อง `name`, `company`, `stone_type`, `size`, `quantity`, `delivery_location` เก็บเลขผู้โทรจากระบบโทรศัพท์และเว้นช่องรายละเอียดที่ยังไม่ทราบ

ทดสอบโดยโทรเข้าเบอร์เดิมทั้งสองกรณี

| กรณี | สิ่งที่ตรวจ |
|---|---|
| ลูกค้าเก่า | เพิ่มเบอร์ทดสอบหนึ่งเบอร์ในรายชื่อลูกค้าด้วยชื่อสำหรับเดโม โทรขอสั่งหินเพิ่มและลองขอราคาคร่าว ๆ บอทควรทักชื่อที่บันทึกไว้ และแจ้งว่าฝ่ายขายจะติดต่อกลับเรื่องราคา |
| ลูกค้าใหม่ | ใช้อีกเบอร์ที่ไม่มีในรายชื่อ ขอซื้อแกรนิตดำ ขนาด 60 × 60 ซม. จำนวน 20 แผ่น ส่งบางนา แจ้งชื่อและบริษัทเมื่อบอทถาม แล้วลองถามราคาต่อแผ่น บอทควรถามเฉพาะช่องที่ยังขาด ทวนรายละเอียดครบ และรับเรื่องให้ฝ่ายขายติดต่อกลับ |

หลังวางสาย ตรวจว่า Dashboard มีหนึ่งรายการต่อสาย แยกลูกค้าเก่าและใหม่ถูกต้อง และรายละเอียดสายใหม่ครบหกช่อง ตรวจในกลุ่ม LINE ว่าได้รับสรุปของทั้งสองสายจริง โดยเทียบเวลาและข้อมูลที่แจ้งในสายกับรายการใน Dashboard ถ้าส่งพลาด ดูเหตุผลที่หน้า Pipeline ก่อนกดส่งใหม่

### ใช้ Webhook ของ Botnoi หลังวางสาย

ใน Agent › Webhook เปิดสวิตช์ ใส่ `https://<โดเมน backend>/api/botnoi/webhook` เลือก Auth แบบ API key กำหนดชื่อ header เป็น `x-api-key` ใส่ค่า `VOICEBOT_API_KEY` แล้วกด Publish ใช้ webhook นี้เป็นทางบันทึกสายทางเดียวสำหรับ Agent เดียวกัน

Endpoint แปลง `callerNumber`, `start_time`, `end_time` และ `conversation_log` เป็นประวัติสาย แล้วสรุปจากบทสนทนาและส่ง LINE Preview ที่ไม่มีเลขโทรและสายที่ไม่มีคำพูดของลูกค้าจะถูกข้าม เหตุการณ์ที่มี `agent_id` และ `conversation_id` ซ้ำจะไม่สร้างสายหรือส่ง LINE ซ้ำ

ตั้ง Insight fields ใน Agent › Analysis เป็น Text ได้แก่ `customer_name`, `customer_company`, `stone_type`, `size_and_quantity` และ `delivery_location` ให้ `size_and_quantity` ใช้รูปแบบ `ขนาด: 20 × 20 ซม. | จำนวน: 5 แผ่น` โดยเว้นค่าที่ไม่ได้ยืนยัน ระบบบันทึกเฉพาะค่าที่ Botnoi ส่งสถานะ `extracted` และแยกขนาดกับจำนวนไว้คนละช่อง

ถ้าต้องการสรุปสายที่อ่านเป็นธรรมชาติโดยไม่ต้องมี `LLM_API_KEY` ให้ใช้ช่อง `call_summary` เขียนรูปแบบ `TH: … EN: …` (หรือแยก 2 ช่อง `call_summary_th` และ `call_summary_en`) ระบบจะใช้เป็นสรุปที่แสดงในเว็บและส่งเข้า LINE ถ้าช่องว่าง ระบบจะสรุปเองแบบเดิม

Botnoi ให้ได้ 5 ช่อง ถ้าช่องเต็ม ให้รวมชื่อกับบริษัทไว้ใน `customer_name` รูปแบบ `ชื่อ: … | บริษัท: …` แล้วลบช่อง `customer_company` ออก

ถ้าเป็นเบอร์ใหม่และ Botnoi ส่งชื่อผู้ติดต่อมา ระบบจะเพิ่มเบอร์พร้อมชื่อและบริษัทที่มีลงรายชื่อลูกค้า สายแรกยังเป็นลูกค้าใหม่และแสดงในประวัติของลูกค้านั้น การโทรครั้งถัดไปจะค้นเจอจากเบอร์เดิม ระบบไม่เขียนทับรายชื่อลูกค้าที่มีอยู่แล้ว

### ใช้สินค้าและโปรไฟล์จากเว็บใน Botnoi

มีสินค้าตัวอย่าง 10 รายการ (ไม่มีราคาและสต๊อก) ให้ทดสอบ: รัน `supabase/seed_products.sql` ใน Supabase › SQL Editor แล้วแก้หรือปิดสินค้าได้ที่หน้าสินค้า

คำทักทายที่ลูกค้าได้ยินคำแรก ควรตั้งเป็นข้อความเปิดสายใน Botnoi ด้วย เพราะบอทอาจพูดประโยคแรกก่อนเรียก get_agent_profile เสร็จ ต้องโทรทดสอบดูว่าใช้คำทักทายจากเว็บทันหรือไม่

หลัง deploy backend ให้เปิดเครื่องมือ `get_agent_profile` และ `search_products` จาก MCP เดิมให้ Agent ใช้ แล้ว Publish ตัว Agent ค่าบนหน้าสินค้า หน้า AI Agent และสถานะฝ่ายขายเก็บในตาราง `settings` ที่มีอยู่แล้ว

เพิ่มคำสั่งต่อไปนี้ใน Instruction ของ Agent แล้วทดสอบด้วยการโทร

> ตอนเริ่มสายให้เรียก get_agent_profile หนึ่งครั้ง ใช้คำทักทาย บุคลิก และคำสั่งเสริมที่มีค่า โดยยังทำตามข้อกำหนดหลักของ Agent ช่องว่างใช้การตั้งค่าเดิม เมื่อผู้โทรถามสินค้า ให้ใช้ search_products ด้วยชื่อ ชนิด หรือสเปกสั้น ๆ ที่ได้ยิน ใช้ผลค้นหาเป็นข้อมูลอ้างอิง ถ้าค้นไม่พบให้รับรายละเอียดเพื่อส่งฝ่ายขาย และอย่าเดาราคาหรือสต๊อก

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

### แชทกลุ่ม LINE ในหน้า Settings

รัน `supabase/migrations/20261210_line_chat_messages.sql` ใน SQL Editor หลังเชื่อมกลุ่ม LINE แล้ว Migration จะจดจำกลุ่มปัจจุบันเป็นปลายทางของแชท หากเปลี่ยนกลุ่ม ให้ทีมตรวจกลุ่มใหม่และอัปเดต `line_chat_group_id` ใน `settings` โดยตรง

เปิดใช้กับบัญชีที่ได้รับสิทธิ์โดยตั้ง `app_metadata.line_chat_admin` เป็น `true` ผ่าน Supabase Auth Admin API เท่านั้น หน้า Settings จะแสดงข้อความล่าสุด 50 รายการจากกลุ่มที่ผูกไว้ รวมข้อความที่ส่งจากกล่องแชทและข้อความตัวอักษรจาก LINE ตั้งแต่เริ่มเชื่อมแชท

---

### LINE Native Customer Chat (1:1) — Backend Foundation (Work Package 1)

ระบบแชทลูกค้า LINE 1:1 แบบ Multi-Tenant / Multi-LINE OA ที่แยกออกจาก LINE Group Chat (`line_chat_messages`) และ BOTNOI Voicebot (`calls`) อย่างชัดเจน

#### 1. Schema / Data Model Summary

รัน Migration [20261211_line_native_customer_chat.sql](supabase/migrations/20261211_line_native_customer_chat.sql) (สำหรับโปรเจกต์เดิม) หรือ [schema.sql](supabase/schema.sql) (สำหรับโปรเจกต์ใหม่) เพื่อสร้าง 6 ตารางใหม่:

| ตาราง | หน้าที่ | Constraints / Indexes สำคัญ |
|---|---|---|
| `public.projects` | Registry ของ Tenant/Project (seed `'default'` อัตโนมัติ) | `id` PK (`^[a-z0-9][a-z0-9_-]{0,63}$`) |
| `public.project_members` | สิทธิ์เข้าถึงระดับ Project สำหรับ Backend และ RLS | `PRIMARY KEY (project_id, user_id)`, index `(user_id, project_id)` |
| `public.line_channels` | ผูก LINE OA กับ Project (**ห้ามเก็บ Secret/Token ใน DB**) | `UNIQUE (project_id, channel_key)`, `UNIQUE (id, project_id)`, partial unique index `destination_user_id` (ให้ WP2 map `webhook.destination`) |
| `public.line_customer_identities` | ข้อมูลลูกค้า LINE ภายใต้ Project + LINE OA (`display_name`, `picture_url` nullable, optional FK `linked_customer_id -> customers(id)`) | Composite FK `(channel_id, project_id)`, `UNIQUE (project_id, channel_id, line_user_id)` |
| `public.line_conversations` | บทสนทนา `customer_1to1` + denormalized `last_message_*`, `last_inbound_at`, `unread_count` | Composite FKs ไปยัง `line_channels` และ `line_customer_identities`, `UNIQUE (project_id, channel_id, line_user_id)`, indexes `(project_id, last_message_at DESC NULLS LAST, id DESC)` และ `(project_id, channel_id, status, last_message_at DESC NULLS LAST, id DESC)` |
| `public.line_customer_messages` | ข้อความ `inbound`/`outbound` แยกจาก Group Chat | Composite FKs, 3 partial unique indexes สำหรับ Idempotency (`line_message_id`, `line_webhook_event_id`, `client_request_id`) ภายใต้ `(project_id, channel_id)`, ordering index `(project_id, conversation_id, occurred_at DESC, id DESC)` |

- **Atomic Transactional Write (`public.record_line_customer_message`):** ล็อกแถว `line_conversations` (`FOR UPDATE`), ตรวจ Idempotency Key ก่อน insert (ป้องกัน duplicate redelivery), และอัปเดต `last_message_*` เฉพาะเมื่อ `(occurred_at, id) > (last_message_at, last_message_id)` เพื่อป้องกัน Out-of-order event ย้อน preview กลับผิดพลาด
- **RLS (Fail-Closed):** เปิด RLS ทุกตารางใหม่, `REVOKE ALL` จาก `anon`, ให้ `authenticated` อ่าน (`SELECT`) ได้เฉพาะ Project ที่มีสิทธิ์ผ่าน `public.user_has_project_access(project_id)` (ตรวจ `project_members` หรือ JWT `app_metadata.project_id` / `app_metadata.project_ids` เท่านั้น — ไม่อ่าน `user_metadata`), การเขียนทำผ่าน Backend `service_role` เท่านั้น

#### 2. การ Assign สิทธิ์ Staff เดิมเข้า Project `'default'`

สำหรับโปรเจกต์ Supabase เดิมที่มีบัญชีพนักงานอยู่แล้ว ให้เพิ่มสิทธิ์ด้วยวิธีใดวิธีหนึ่ง:

```sql
-- วิธีที่ 1 (แนะนำ): เพิ่มสมาชิกในตาราง project_members
insert into public.project_members (project_id, user_id, role)
select 'default', id, 'staff'
from auth.users
on conflict (project_id, user_id) do nothing;
```

หรือ **วิธีที่ 2:** ตั้งค่า `app_metadata.project_ids = ["default"]` ผ่าน Supabase Auth Admin API (ห้ามตั้งใน `user_metadata`)

#### 3. Rollback SQL (สำหรับถอน Migration นี้โดยไม่กระทบตารางเดิม)

```sql
drop function if exists public.record_line_customer_message(
  text, uuid, uuid, text, text, text, jsonb, text, text, text, text, text, uuid, timestamptz, timestamptz, text, uuid
);
drop table if exists public.line_customer_messages;
drop table if exists public.line_conversations;
drop table if exists public.line_customer_identities;
drop table if exists public.line_channels;
drop table if exists public.project_members;
drop table if exists public.projects;
drop function if exists public.user_has_project_access(text);
```

#### 4. API Contract (สำหรับ Work Package 2 & 3)

- **Authentication:** `Authorization: Bearer <Supabase access token>` (ตรวจผ่าน `requireStaff`)
- **Authorization & Tenant Isolation:** Backend ตรวจ `allowedProjectIds` จาก `project_members` และ `user.app_metadata` เสมอ (ไม่เชื่อ `projectId`/`channelId` จาก Client และไม่ใช้ `user_metadata`)
- **Standard Error Format:** `{ "error": "<ข้อความ>" }`
  - `400 Bad Request`: พารามิเตอร์ไม่ถูกต้อง (`UUID`, `projectId`, `status`, `limit`, `cursor`, หรือส่ง `before` กับ `after` พร้อมกัน)
  - `401 Unauthorized`: ไม่มีหรือไม่ผ่านการยืนยันตัวตน
  - `403 Forbidden`: ไม่มีสิทธิ์ใน Project หรือระบุ `projectId`/`channelId` นอกสิทธิ์
  - `404 Not Found`: ไม่พบ `conversationId` ภายใต้ Project ที่ผู้ใช้มีสิทธิ์

##### 4.1 `GET /api/line/customer-chat/channels`
ดึงรายการ LINE OA ที่ผู้ใช้มีสิทธิ์เข้าถึง
- **Query Params:** `projectId?`, `status?` (`active` | `inactive`)
- **Response `200`:**
```json
{
  "projectIds": ["default"],
  "items": [
    {
      "id": "8e3b9f10-1234-4abc-8def-000000000001",
      "projectId": "default",
      "channelKey": "default",
      "channelId": "2001234567",
      "displayName": "Plasom Official",
      "basicId": "@plasom",
      "status": "active",
      "createdAt": "2026-12-11T05:00:00.000Z",
      "updatedAt": "2026-12-11T05:00:00.000Z"
    }
  ]
}
```

##### 4.2 `GET /api/line/customer-chat/conversations`
ดึงรายการ Customer 1:1 Conversations แบบ Keyset Pagination เรียง `last_message_at DESC NULLS LAST, id DESC`
- **Query Params:**
  - `projectId?`: กรองตาม Project (ต้องอยู่ในสิทธิ์)
  - `channelId?`: UUID ของ LINE Channel (ต้องอยู่ในสิทธิ์)
  - `status?`: `open` | `pending` | `resolved` | `archived`
  - `limit?`: จำนวนต่อหน้า `1..100` (default `20`)
  - `cursor?`: opaque base64url cursor จาก `pageInfo.nextCursor`
- **Response `200`:**
```json
{
  "items": [
    {
      "id": "9f1c2d30-1234-4abc-8def-000000000010",
      "projectId": "default",
      "channelId": "8e3b9f10-1234-4abc-8def-000000000001",
      "channel": {
        "id": "8e3b9f10-1234-4abc-8def-000000000001",
        "projectId": "default",
        "channelKey": "default",
        "channelId": "2001234567",
        "displayName": "Plasom Official",
        "basicId": "@plasom",
        "status": "active",
        "createdAt": "2026-12-11T05:00:00.000Z",
        "updatedAt": "2026-12-11T05:00:00.000Z"
      },
      "conversationType": "customer_1to1",
      "status": "open",
      "customer": {
        "id": "7a2b3c40-1234-4abc-8def-000000000005",
        "lineUserId": "U1234567890abcdef",
        "displayName": "คุณสมชาย",
        "pictureUrl": "https://profile.line-scdn.net/...",
        "statusMessage": null,
        "language": "th",
        "profileSyncedAt": "2026-12-11T05:00:00.000Z",
        "linkedCustomerId": null
      },
      "lastMessage": {
        "id": "5b4c3d20-1234-4abc-8def-000000000100",
        "direction": "inbound",
        "messageType": "text",
        "preview": "สนใจหินแกรนิตดำครับ",
        "occurredAt": "2026-12-11T05:10:00.000Z"
      },
      "lastMessageAt": "2026-12-11T05:10:00.000Z",
      "lastInboundAt": "2026-12-11T05:10:00.000Z",
      "unreadCount": 1,
      "createdAt": "2026-12-11T05:00:00.000Z",
      "updatedAt": "2026-12-11T05:10:00.000Z"
    }
  ],
  "pageInfo": {
    "limit": 20,
    "hasMore": false,
    "nextCursor": null
  }
}
```

##### 4.3 `GET /api/line/customer-chat/conversations/:conversationId`
ดึงรายละเอียด Conversation + Customer + Channel
- **Path / Query Params:** `conversationId` (UUID), `projectId?`
- **Response `200`:** `{ "conversation": { ...ConversationDTO } }`

##### 4.4 `GET /api/line/customer-chat/conversations/:conversationId/messages`
ดึงประวัติข้อความของ Conversation แบบ Keyset Pagination โดย `items` เรียงจากเก่า → ใหม่เสมอ (`occurred_at ASC, id ASC`)
- **Path / Query Params:**
  - `conversationId` (UUID), `projectId?`
  - `limit?`: `1..100` (default `50`)
  - `before?`: opaque cursor จาก `pageInfo.olderCursor` สำหรับโหลดข้อความเก่ากว่า (prepend หน้า array เดิมได้ทันที)
  - `after?`: opaque cursor จาก `pageInfo.newerCursor` สำหรับดึงข้อความใหม่กว่า / polling catch-up (ห้ามส่งพร้อม `before`)
- **Response `200`:**
```json
{
  "conversationId": "9f1c2d30-1234-4abc-8def-000000000010",
  "projectId": "default",
  "channelId": "8e3b9f10-1234-4abc-8def-000000000001",
  "items": [
    {
      "id": "5b4c3d20-1234-4abc-8def-000000000100",
      "conversationId": "9f1c2d30-1234-4abc-8def-000000000010",
      "projectId": "default",
      "channelId": "8e3b9f10-1234-4abc-8def-000000000001",
      "direction": "inbound",
      "messageType": "text",
      "text": "สนใจหินแกรนิตดำครับ",
      "payload": {},
      "lineMessageId": "531234567890",
      "clientRequestId": null,
      "deliveryStatus": "received",
      "deliveryError": null,
      "senderUserId": null,
      "occurredAt": "2026-12-11T05:10:00.000Z",
      "sentAt": null,
      "createdAt": "2026-12-11T05:10:01.000Z"
    }
  ],
  "pageInfo": {
    "limit": 50,
    "hasOlder": false,
    "olderCursor": null,
    "hasNewer": false,
    "newerCursor": "eyJ0IjoiMjAyNi0xMi0xMVQwNToxMDowMC4wMDBaIiwiaWQiOiI1YjRjM2QyMC0xMjM0LTRhYmMtOGRlZi0wMDAwMDAwMDAxMDAifQ"
  }
}
```

##### 4.5 Reserved Contract สำหรับ Work Package 2 (ยังไม่ Implement ใน WP1)
- `POST /api/line/customer-chat/conversations/:conversationId/messages` — ส่งข้อความตอบกลับลูกค้าผ่าน LINE Messaging API (`{ "type": "text", "text": "...", "clientRequestId": "<uuid>" }`) โดยใช้ `repo.recordLineCustomerMessage` (`delivery_status: 'pending'`) และ `repo.updateLineCustomerMessageDelivery` (`sent` / `failed`)
- ขยาย `POST /api/line/webhook` — รับ Inbound 1:1 Event โดย map `payload.destination` ผ่าน `repo.findLineChannelByDestination`

#### 5. Environment Variables & วิธีรันทดสอบ
- `LINE_DEFAULT_PROJECT_ID` (default: `default`) — Project ID เริ่มต้นสำหรับโหมดเดโม/Single-project
- `LINE_DEFAULT_CHANNEL_KEY` (default: `default`) — Channel key เริ่มต้น (ไม่มี Secret/Token ใน Source Code หรือ Database)
- รันชุดทดสอบทั้งหมดใน `backend/`:
  ```bash
  cd backend
  npm test
  ```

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
