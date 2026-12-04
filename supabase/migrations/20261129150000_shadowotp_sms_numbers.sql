-- Shadow OTP SMS number purchases. Customer markup is added to verified live supplier cost.
begin;
create table if not exists public.shadowotp_sms_orders(
 id uuid primary key default gen_random_uuid(), customer_id uuid not null references public.customers(id) on delete cascade,
 wallet_reference text not null unique, server integer not null check(server between 1 and 4), country_code text not null,
 country_name text not null, service_code text not null, service_name text not null,
 supplier_price_pkr numeric(14,4) not null check(supplier_price_pkr>0), fx_ngn_per_pkr numeric(14,6) not null check(fx_ngn_per_pkr>0),
 supplier_cost_kobo bigint not null check(supplier_cost_kobo>0), markup_ngn_kobo bigint not null check(markup_ngn_kobo>=0),
 customer_charge_kobo bigint not null check(customer_charge_kobo>0), supplier_order_id text, phone text,
 status text not null default 'supplier_pending' check(status in('supplier_pending','waiting','received','completed','cancelled','failed','refund_pending')),
 otp_code text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists shadowotp_sms_orders_customer_created on public.shadowotp_sms_orders(customer_id,created_at desc);
alter table public.shadowotp_sms_orders enable row level security;
revoke all on public.shadowotp_sms_orders from anon,authenticated;
grant all on public.shadowotp_sms_orders to service_role;
create or replace function public.bt_shadowotp_reserve_sms_order(p_token uuid,p_reference text,p_server integer,p_country_code text,p_country_name text,p_service_code text,p_service_name text,p_supplier_price_pkr numeric,p_fx_ngn_per_pkr numeric,p_markup_ngn_kobo bigint)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare v_customer uuid;v_cost bigint;v_charge bigint;v_balance bigint;v_order public.shadowotp_sms_orders;
begin
 select customer_id into v_customer from public.customer_sessions where token=p_token and expires_at>now();
 if v_customer is null then raise exception 'CUSTOMER_SESSION_EXPIRED';end if;
 if p_server not between 1 and 4 or p_supplier_price_pkr<=0 or p_fx_ngn_per_pkr<=0 or p_markup_ngn_kobo<0 then raise exception 'INVALID_PRICING';end if;
 v_cost:=round(p_supplier_price_pkr*p_fx_ngn_per_pkr*100)::bigint;v_charge:=v_cost+p_markup_ngn_kobo;
 if v_cost<=0 or v_charge<=0 then raise exception 'INVALID_PRICING';end if;
 insert into public.wallet_balances(customer_id,balance_kobo) values(v_customer,0) on conflict(customer_id) do nothing;
 select balance_kobo into v_balance from public.wallet_balances where customer_id=v_customer for update;
 if coalesce(v_balance,0)<v_charge then raise exception 'INSUFFICIENT_WALLET_BALANCE';end if;
 update public.wallet_balances set balance_kobo=balance_kobo-v_charge,updated_at=now() where customer_id=v_customer;
 insert into public.wallet_transactions(customer_id,reference,amount_kobo,transaction_type,description) values(v_customer,p_reference,-v_charge,'debit','Shadow OTP SMS number purchase');
 insert into public.shadowotp_sms_orders(customer_id,wallet_reference,server,country_code,country_name,service_code,service_name,supplier_price_pkr,fx_ngn_per_pkr,supplier_cost_kobo,markup_ngn_kobo,customer_charge_kobo)
 values(v_customer,p_reference,p_server,p_country_code,p_country_name,p_service_code,p_service_name,p_supplier_price_pkr,p_fx_ngn_per_pkr,v_cost,p_markup_ngn_kobo,v_charge) returning * into v_order;
 return jsonb_build_object('order_id',v_order.id,'customer_charge_kobo',v_charge,'status',v_order.status);
end;$f$;
create or replace function public.bt_shadowotp_update_sms_order(p_order_id uuid,p_supplier_order_id text default null,p_phone text default null,p_status text default null,p_otp_code text default null)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare v public.shadowotp_sms_orders;v_refund bigint;
begin
 select * into v from public.shadowotp_sms_orders where id=p_order_id for update;
 if not found then raise exception 'ORDER_NOT_FOUND';end if;
 if p_status in('failed','cancelled') and v.status not in('failed','cancelled','completed') then
  v_refund:=v.customer_charge_kobo;
  update public.wallet_balances set balance_kobo=balance_kobo+v_refund,updated_at=now() where customer_id=v.customer_id;
  insert into public.wallet_transactions(customer_id,reference,amount_kobo,transaction_type,description) values(v.customer_id,v.wallet_reference||'-refund',v_refund,'refund',case when p_status='cancelled' then 'Refund: Shadow OTP SMS number cancelled' else 'Refund: Shadow OTP SMS number could not be issued' end);
 end if;
 update public.shadowotp_sms_orders set supplier_order_id=coalesce(p_supplier_order_id,supplier_order_id),phone=coalesce(p_phone,phone),otp_code=coalesce(p_otp_code,otp_code),status=coalesce(p_status,status),updated_at=now() where id=p_order_id returning * into v;
 return jsonb_build_object('order_id',v.id,'status',v.status,'phone',v.phone,'otp_code',v.otp_code);
end;$f$;
revoke all on function public.bt_shadowotp_reserve_sms_order(uuid,text,integer,text,text,text,text,numeric,numeric,bigint) from public,anon,authenticated;
revoke all on function public.bt_shadowotp_update_sms_order(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.bt_shadowotp_reserve_sms_order(uuid,text,integer,text,text,text,text,numeric,numeric,bigint) to service_role;
grant execute on function public.bt_shadowotp_update_sms_order(uuid,text,text,text,text) to service_role;
commit;
