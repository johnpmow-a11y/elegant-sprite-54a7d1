create table if not exists public.shipping_email_threads (
 id uuid primary key default gen_random_uuid(),
 shipment_id uuid not null references public.shipping_shipments(id) on delete cascade,
 carrier text not null check (carrier in ('nsl','dhl','fedex')),
 customer_email text not null,
 customer_name text,
 subject text,
 last_message_at timestamptz not null default now(),
 created_at timestamptz not null default now(),
 unique (shipment_id)
);
create index if not exists shipping_email_threads_recent_idx on public.shipping_email_threads(last_message_at desc);
create table if not exists public.shipping_email_messages (
 id uuid primary key default gen_random_uuid(),
 thread_id uuid not null references public.shipping_email_threads(id) on delete cascade,
 shipment_id uuid not null references public.shipping_shipments(id) on delete cascade,
 direction text not null check (direction in ('inbound','outbound')),
 gmail_message_id text unique,
 in_reply_to text,
 from_email text not null,
 to_email text not null,
 subject text not null,
 body_text text not null,
 received_at timestamptz not null default now(),
 created_at timestamptz not null default now()
);
create index if not exists shipping_email_messages_thread_idx on public.shipping_email_messages(thread_id,received_at);
create table if not exists public.shipping_email_sync_state (
 mailbox text primary key,
 last_uid bigint not null default 0,
 updated_at timestamptz not null default now()
);
alter table public.shipping_email_threads enable row level security;
alter table public.shipping_email_messages enable row level security;
alter table public.shipping_email_sync_state enable row level security;
revoke all on public.shipping_email_threads, public.shipping_email_messages, public.shipping_email_sync_state from anon, authenticated;
