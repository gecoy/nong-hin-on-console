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

-- ============================================================
-- LINE Native Customer Chat (1:1) — Multi-Tenant Foundation
-- แยกจาก LINE Group Chat (line_chat_messages) และ BOTNOI Voicebot (calls)
-- ============================================================

create table if not exists public.projects (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.projects (id, name)
values ('default', 'Default Project')
on conflict (id) do nothing;

create table if not exists public.project_members (
  project_id text not null references public.projects(id) on delete cascade,
  user_id uuid not null,
  role text not null default 'staff' check (role in ('owner', 'admin', 'staff')),
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create index if not exists project_members_user_project_idx
  on public.project_members (user_id, project_id);

create table if not exists public.line_channels (
  id uuid primary key default gen_random_uuid(),
  project_id text not null references public.projects(id) on delete cascade,
  channel_key text not null check (channel_key ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  channel_id text,
  destination_user_id text,
  display_name text not null,
  basic_id text,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint line_channels_project_key_uidx unique (project_id, channel_key),
  constraint line_channels_id_project_uidx unique (id, project_id)
);

create unique index if not exists line_channels_destination_uidx
  on public.line_channels (destination_user_id)
  where destination_user_id is not null;

create index if not exists line_channels_project_status_idx
  on public.line_channels (project_id, status, created_at asc, id asc);

create table if not exists public.line_customer_identities (
  id uuid primary key default gen_random_uuid(),
  project_id text not null,
  channel_id uuid not null,
  line_user_id text not null check (length(trim(line_user_id)) > 0),
  display_name text,
  picture_url text,
  status_message text,
  language text,
  profile_synced_at timestamptz,
  linked_customer_id uuid references public.customers(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint line_customer_identities_channel_fk
    foreign key (channel_id, project_id)
    references public.line_channels(id, project_id) on delete restrict,
  constraint line_customer_identities_tenant_user_uidx
    unique (project_id, channel_id, line_user_id),
  constraint line_customer_identities_id_tenant_uidx
    unique (id, project_id, channel_id)
);

create index if not exists line_customer_identities_linked_customer_idx
  on public.line_customer_identities (linked_customer_id)
  where linked_customer_id is not null;

create table if not exists public.line_conversations (
  id uuid primary key default gen_random_uuid(),
  project_id text not null,
  channel_id uuid not null,
  customer_identity_id uuid not null,
  line_user_id text not null check (length(trim(line_user_id)) > 0),
  conversation_type text not null default 'customer_1to1'
    check (conversation_type = 'customer_1to1'),
  status text not null default 'open'
    check (status in ('open', 'pending', 'resolved', 'archived')),
  last_message_id uuid,
  last_message_at timestamptz,
  last_message_preview text,
  last_message_direction text
    check (last_message_direction is null or last_message_direction in ('inbound', 'outbound')),
  last_message_type text
    check (last_message_type is null or last_message_type in ('text', 'image', 'video', 'audio', 'file', 'location', 'sticker', 'unsupported')),
  last_inbound_at timestamptz,
  unread_count integer not null default 0 check (unread_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint line_conversations_channel_fk
    foreign key (channel_id, project_id)
    references public.line_channels(id, project_id) on delete restrict,
  constraint line_conversations_customer_fk
    foreign key (customer_identity_id, project_id, channel_id)
    references public.line_customer_identities(id, project_id, channel_id) on delete restrict,
  constraint line_conversations_tenant_user_uidx
    unique (project_id, channel_id, line_user_id),
  constraint line_conversations_id_tenant_uidx
    unique (id, project_id, channel_id)
);

create index if not exists line_conversations_project_list_idx
  on public.line_conversations (project_id, last_message_at desc nulls last, id desc);

create index if not exists line_conversations_project_channel_status_idx
  on public.line_conversations (project_id, channel_id, status, last_message_at desc nulls last, id desc);

create table if not exists public.line_customer_messages (
  id uuid primary key default gen_random_uuid(),
  project_id text not null,
  channel_id uuid not null,
  conversation_id uuid not null,
  direction text not null check (direction in ('inbound', 'outbound')),
  message_type text not null
    check (message_type in ('text', 'image', 'video', 'audio', 'file', 'location', 'sticker', 'unsupported')),
  text_content text,
  payload jsonb not null default '{}'::jsonb,
  line_message_id text,
  line_webhook_event_id text,
  client_request_id text,
  delivery_status text not null
    check (delivery_status in ('received', 'pending', 'sent', 'failed', 'unsent')),
  delivery_error text,
  sender_user_id uuid,
  occurred_at timestamptz not null,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint line_customer_messages_channel_fk
    foreign key (channel_id, project_id)
    references public.line_channels(id, project_id) on delete restrict,
  constraint line_customer_messages_conversation_fk
    foreign key (conversation_id, project_id, channel_id)
    references public.line_conversations(id, project_id, channel_id) on delete cascade
);

create unique index if not exists line_customer_messages_dedup_line_msg_uidx
  on public.line_customer_messages (project_id, channel_id, line_message_id)
  where line_message_id is not null;

create unique index if not exists line_customer_messages_dedup_webhook_event_uidx
  on public.line_customer_messages (project_id, channel_id, line_webhook_event_id)
  where line_webhook_event_id is not null;

create unique index if not exists line_customer_messages_dedup_client_req_uidx
  on public.line_customer_messages (project_id, channel_id, client_request_id)
  where client_request_id is not null;

create index if not exists line_customer_messages_conv_order_idx
  on public.line_customer_messages (project_id, conversation_id, occurred_at desc, id desc);

create or replace function public.record_line_customer_message(
  p_project_id text,
  p_channel_id uuid,
  p_conversation_id uuid,
  p_direction text,
  p_message_type text,
  p_text_content text default null,
  p_payload jsonb default '{}'::jsonb,
  p_line_message_id text default null,
  p_line_webhook_event_id text default null,
  p_client_request_id text default null,
  p_delivery_status text default 'received',
  p_delivery_error text default null,
  p_sender_user_id uuid default null,
  p_occurred_at timestamptz default now(),
  p_sent_at timestamptz default null,
  p_preview text default null,
  p_id uuid default null
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_conv public.line_conversations%rowtype;
  v_msg public.line_customer_messages%rowtype;
  v_existing public.line_customer_messages%rowtype;
  v_preview text;
  v_is_newer boolean;
begin
  select * into v_conv
  from public.line_conversations
  where id = p_conversation_id
    and project_id = p_project_id
    and channel_id = p_channel_id
  for update;

  if not found then
    raise exception 'Conversation not found for project/channel' using errcode = 'P0002';
  end if;

  if p_line_message_id is not null or p_line_webhook_event_id is not null or p_client_request_id is not null then
    select * into v_existing
    from public.line_customer_messages
    where project_id = p_project_id
      and channel_id = p_channel_id
      and (
        (p_line_message_id is not null and line_message_id = p_line_message_id)
        or (p_line_webhook_event_id is not null and line_webhook_event_id = p_line_webhook_event_id)
        or (p_client_request_id is not null and client_request_id = p_client_request_id)
      )
    limit 1;

    if found then
      return jsonb_build_object(
        'duplicate', true,
        'message', to_jsonb(v_existing),
        'conversation', to_jsonb(v_conv)
      );
    end if;
  end if;

  begin
    insert into public.line_customer_messages (
      id,
      project_id,
      channel_id,
      conversation_id,
      direction,
      message_type,
      text_content,
      payload,
      line_message_id,
      line_webhook_event_id,
      client_request_id,
      delivery_status,
      delivery_error,
      sender_user_id,
      occurred_at,
      sent_at
    )
    values (
      coalesce(p_id, gen_random_uuid()),
      p_project_id,
      p_channel_id,
      p_conversation_id,
      p_direction,
      p_message_type,
      p_text_content,
      coalesce(p_payload, '{}'::jsonb),
      p_line_message_id,
      p_line_webhook_event_id,
      p_client_request_id,
      p_delivery_status,
      p_delivery_error,
      p_sender_user_id,
      p_occurred_at,
      p_sent_at
    )
    returning * into v_msg;
  exception when unique_violation then
    select * into v_existing
    from public.line_customer_messages
    where project_id = p_project_id
      and channel_id = p_channel_id
      and (
        (p_line_message_id is not null and line_message_id = p_line_message_id)
        or (p_line_webhook_event_id is not null and line_webhook_event_id = p_line_webhook_event_id)
        or (p_client_request_id is not null and client_request_id = p_client_request_id)
      )
    limit 1;

    if found then
      return jsonb_build_object(
        'duplicate', true,
        'message', to_jsonb(v_existing),
        'conversation', to_jsonb(v_conv)
      );
    end if;
    raise;
  end;

  v_preview := coalesce(
    p_preview,
    case
      when p_message_type = 'text' and p_text_content is not null then left(p_text_content, 200)
      else '[' || p_message_type || ']'
    end
  );

  v_is_newer := (v_conv.last_message_at is null)
    or (v_msg.occurred_at > v_conv.last_message_at)
    or (v_msg.occurred_at = v_conv.last_message_at and (v_conv.last_message_id is null or v_msg.id > v_conv.last_message_id));

  update public.line_conversations
  set
    last_message_id = case when v_is_newer then v_msg.id else last_message_id end,
    last_message_at = case when v_is_newer then v_msg.occurred_at else last_message_at end,
    last_message_preview = case when v_is_newer then v_preview else last_message_preview end,
    last_message_direction = case when v_is_newer then v_msg.direction else last_message_direction end,
    last_message_type = case when v_is_newer then v_msg.message_type else last_message_type end,
    last_inbound_at = case
      when v_msg.direction = 'inbound' then greatest(coalesce(last_inbound_at, '-infinity'::timestamptz), v_msg.occurred_at)
      else last_inbound_at
    end,
    unread_count = case
      when v_msg.direction = 'inbound' then unread_count + 1
      else unread_count
    end,
    updated_at = now()
  where id = v_conv.id
  returning * into v_conv;

  return jsonb_build_object(
    'duplicate', false,
    'message', to_jsonb(v_msg),
    'conversation', to_jsonb(v_conv)
  );
end;
$$;

revoke all on function public.record_line_customer_message(
  text, uuid, uuid, text, text, text, jsonb, text, text, text, text, text, uuid, timestamptz, timestamptz, text, uuid
) from public, anon, authenticated;

grant execute on function public.record_line_customer_message(
  text, uuid, uuid, text, text, text, jsonb, text, text, text, text, text, uuid, timestamptz, timestamptz, text, uuid
) to service_role;

create or replace function public.user_has_project_access(target_project_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    auth.uid() is not null
    and (
      exists (
        select 1
        from public.project_members pm
        where pm.project_id = target_project_id
          and pm.user_id = auth.uid()
      )
      or (auth.jwt() -> 'app_metadata' ->> 'project_id') = target_project_id
      or coalesce(auth.jwt() -> 'app_metadata' -> 'project_ids', '[]'::jsonb) ? target_project_id
    );
$$;

revoke all on function public.user_has_project_access(text) from public, anon;
grant execute on function public.user_has_project_access(text) to authenticated, service_role;

alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.line_channels enable row level security;
alter table public.line_customer_identities enable row level security;
alter table public.line_conversations enable row level security;
alter table public.line_customer_messages enable row level security;

revoke all on table public.projects from anon, authenticated;
revoke all on table public.project_members from anon, authenticated;
revoke all on table public.line_channels from anon, authenticated;
revoke all on table public.line_customer_identities from anon, authenticated;
revoke all on table public.line_conversations from anon, authenticated;
revoke all on table public.line_customer_messages from anon, authenticated;

grant select on table public.projects to authenticated;
grant select on table public.project_members to authenticated;
grant select on table public.line_channels to authenticated;
grant select on table public.line_customer_identities to authenticated;
grant select on table public.line_conversations to authenticated;
grant select on table public.line_customer_messages to authenticated;

grant select, insert, update, delete on table public.projects to service_role;
grant select, insert, update, delete on table public.project_members to service_role;
grant select, insert, update, delete on table public.line_channels to service_role;
grant select, insert, update, delete on table public.line_customer_identities to service_role;
grant select, insert, update, delete on table public.line_conversations to service_role;
grant select, insert, update, delete on table public.line_customer_messages to service_role;

drop policy if exists "tenant read projects" on public.projects;
create policy "tenant read projects" on public.projects
  for select to authenticated
  using (public.user_has_project_access(id));

drop policy if exists "user read own project memberships" on public.project_members;
create policy "user read own project memberships" on public.project_members
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "tenant read line channels" on public.line_channels;
create policy "tenant read line channels" on public.line_channels
  for select to authenticated
  using (public.user_has_project_access(project_id));

drop policy if exists "tenant read line customer identities" on public.line_customer_identities;
create policy "tenant read line customer identities" on public.line_customer_identities
  for select to authenticated
  using (public.user_has_project_access(project_id));

drop policy if exists "tenant read line conversations" on public.line_conversations;
create policy "tenant read line conversations" on public.line_conversations
  for select to authenticated
  using (public.user_has_project_access(project_id));

drop policy if exists "tenant read line customer messages" on public.line_customer_messages;
create policy "tenant read line customer messages" on public.line_customer_messages
  for select to authenticated
  using (public.user_has_project_access(project_id));
