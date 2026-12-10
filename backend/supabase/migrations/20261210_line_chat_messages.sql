create table if not exists public.line_chat_messages (
  id text primary key,
  group_id text not null,
  direction text not null check (direction in ('incoming', 'outgoing')),
  body text,
  occurred_at timestamptz not null,
  delivered boolean not null default true
);

create index if not exists line_chat_messages_group_time_idx
  on public.line_chat_messages (group_id, occurred_at desc, id desc);

alter table public.line_chat_messages enable row level security;
revoke all on table public.line_chat_messages from anon, authenticated;
grant select, insert, update on table public.line_chat_messages to service_role;

insert into public.settings (key, value)
select 'line_chat_group_id', value
from public.settings
where key = 'line_group_id' and jsonb_typeof(value) = 'string'
on conflict (key) do nothing;
