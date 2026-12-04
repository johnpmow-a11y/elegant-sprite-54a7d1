-- Independent customer shipping portals for National Way, DHL Delivery and FedEx Delivery.
-- Access is mediated by the Netlify function using the Supabase service-role key.
-- Do not add anon/authenticated table policies: the browser must never query these tables directly.
begin;

create table if not exists public.shipping_customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null unique,
  phone text not null,
  pin_salt text not null,
  pin_hash text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.shipping_login_attempts (
  email text primary key,
  failed_count integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.shipping_sessions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.shipping_customers(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.shipping_shipments (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.shipping_customers(id) on delete cascade,
  carrier text not null check (carrier in ('nsl','dhl','fedex')),
  tracking_code text not null unique,
  public_token text not null unique,
  sender_name text not null,
  customer_name text not null,
  customer_email text not null,
  customer_phone text not null,
  description text not null default 'Parcel / luggage',
  origin_country text not null,
  origin_state text not null default '',
  destination_country text not null,
  destination text not null,
  amount numeric(14,2) not null default 0,
  currency text not null default 'USD',
  expected_date date,
  expected_time text,
  customer_language text not null default 'en',
  photo_data text not null default '',
  current_location text not null default 'Processing center',
  current_country text not null default '',
  current_state text not null default '',
  status text not null default 'At Warehouse',
  reason text not null default '',
  progress integer not null default 0 check (progress between 0 and 100),
  vehicle_progress integer not null default 0 check (vehicle_progress between 0 and 100),
  history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists shipping_sessions_customer_idx on public.shipping_sessions(customer_id);
create index if not exists shipping_sessions_expiry_idx on public.shipping_sessions(expires_at);
create index if not exists shipping_shipments_customer_idx on public.shipping_shipments(customer_id, created_at desc);
create index if not exists shipping_shipments_public_token_idx on public.shipping_shipments(public_token);

alter table public.shipping_customers enable row level security;
alter table public.shipping_sessions enable row level security;
alter table public.shipping_login_attempts enable row level security;
alter table public.shipping_shipments enable row level security;

revoke all on public.shipping_customers from anon, authenticated;
revoke all on public.shipping_sessions from anon, authenticated;
revoke all on public.shipping_login_attempts from anon, authenticated;
revoke all on public.shipping_shipments from anon, authenticated;

commit;
