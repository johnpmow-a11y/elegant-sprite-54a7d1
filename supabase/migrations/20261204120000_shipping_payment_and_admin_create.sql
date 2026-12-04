-- Shipping portal corrections: paid customer creation, free admin creation, and customer claim of admin-created shipments.
-- Run once in the same Supabase project where the first Shipping Portals SQL succeeded.
begin;

alter table public.shipping_shipments
  alter column customer_id drop not null,
  add column if not exists payment_reference text;

create unique index if not exists shipping_shipments_payment_reference_idx
  on public.shipping_shipments(payment_reference) where payment_reference is not null;

create table if not exists public.shipping_payments (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  customer_id uuid not null references public.shipping_customers(id) on delete cascade,
  carrier text not null check (carrier in ('nsl','dhl','fedex')),
  amount_kobo integer not null check (amount_kobo = 500000),
  status text not null default 'pending' check (status in ('pending','paid','failed')),
  shipment_payload jsonb not null,
  site_origin text not null,
  access_code text,
  shipment_id uuid references public.shipping_shipments(id) on delete set null,
  paystack_transaction_id text,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists shipping_payments_customer_idx
  on public.shipping_payments(customer_id, created_at desc);

create index if not exists shipping_payments_status_idx
  on public.shipping_payments(status, created_at desc);

alter table public.shipping_payments enable row level security;
revoke all on public.shipping_payments from anon, authenticated;

commit;
