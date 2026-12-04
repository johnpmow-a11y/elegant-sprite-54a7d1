-- Run once in the Supabase SQL Editor if this table is not already present.
-- The service-role Netlify function is the only application path allowed to read/write keys.
create table if not exists public.aam_provider_api_keys (
  provider text primary key,
  api_key text not null,
  updated_at timestamptz not null default now()
);
alter table public.aam_provider_api_keys enable row level security;
revoke all on public.aam_provider_api_keys from anon, authenticated;
