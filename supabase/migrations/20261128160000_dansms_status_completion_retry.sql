-- Remember successful DanSMS completion acknowledgements so a failed status=6 call can be retried.
begin;
alter table public.dansms_orders
  add column if not exists provider_completed_at timestamptz;
commit;
