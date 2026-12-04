-- Enforce the DanSMS provider limit globally and keep per-order OTP checks at least 3 seconds apart.
begin;
create table if not exists public.dansms_api_rate_limit_state(
 id boolean primary key default true check(id=true),
 window_started_at timestamptz not null default now(),
 request_count integer not null default 0 check(request_count>=0)
);
insert into public.dansms_api_rate_limit_state(id,window_started_at,request_count)
values(true,now(),0) on conflict(id) do nothing;
alter table public.dansms_api_rate_limit_state enable row level security;

alter table public.dansms_orders add column if not exists last_status_check_at timestamptz;

create or replace function public.bt_dansms_consume_api_rate_limit()
returns boolean language plpgsql security definer set search_path=''
as $$
declare v_count integer;
begin
 update public.dansms_api_rate_limit_state
 set window_started_at=case when window_started_at<=now()-interval '1 minute' then now() else window_started_at end,
     request_count=case when window_started_at<=now()-interval '1 minute' then 1 else request_count+1 end
 where id=true returning request_count into v_count;
 return coalesce(v_count,0)<=60;
end;
$$;

create or replace function public.bt_dansms_claim_status_poll(p_customer_id uuid,p_reference text)
returns boolean language plpgsql security definer set search_path=''
as $$
declare v_claimed boolean:=false;
begin
 update public.dansms_orders set last_status_check_at=now(),updated_at=now()
 where customer_id=p_customer_id and wallet_reference=p_reference
   and (last_status_check_at is null or last_status_check_at<=now()-interval '3 seconds')
 returning true into v_claimed;
 return coalesce(v_claimed,false);
end;
$$;

revoke all on function public.bt_dansms_consume_api_rate_limit() from public,anon,authenticated;
revoke all on function public.bt_dansms_claim_status_poll(uuid,text) from public,anon,authenticated;
grant execute on function public.bt_dansms_consume_api_rate_limit() to service_role;
grant execute on function public.bt_dansms_claim_status_poll(uuid,text) to service_role;
commit;
