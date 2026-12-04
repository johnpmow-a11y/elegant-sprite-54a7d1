-- Flat ₦50 Paystack transaction fee and ₦100 minimum Money Coin purchase.
-- amount_kobo remains the amount credited; fee_kobo is charged separately.
begin;
alter table public.wallet_deposits
  add column if not exists fee_kobo bigint not null default 0 check (fee_kobo >= 0);
alter table public.aam_social_coin_payments
  add column if not exists fee_kobo bigint not null default 0 check (fee_kobo >= 0);
alter table if exists public.service_payments
  add column if not exists fee_kobo bigint not null default 0 check (fee_kobo >= 0);
alter table if exists public.aam_ad_unlocks
  add column if not exists fee_kobo bigint not null default 0 check (fee_kobo >= 0);
alter table if exists public.admin_wallet_deposits
  add column if not exists fee_kobo bigint not null default 0 check (fee_kobo >= 0);
alter table if exists public.admin_purchases
  add column if not exists fee_kobo bigint not null default 0 check (fee_kobo >= 0);

alter table public.aam_social_coin_payments
  drop constraint if exists aam_social_coin_payments_amount_kobo_check;
alter table public.aam_social_coin_payments
  add constraint aam_social_coin_payments_amount_kobo_check check (amount_kobo >= 10000);
alter table public.aam_social_coin_payments
  drop constraint if exists aam_social_coin_payments_coin_amount_check;
alter table public.aam_social_coin_payments
  add constraint aam_social_coin_payments_coin_amount_check check (coin_amount >= 100);

create or replace function public.bt_paystack_credit_deposit(
  p_reference text,p_transaction_id text,p_channel text,p_paid_at timestamptz,
  p_amount_kobo bigint,p_currency text
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare d public.wallet_deposits;
begin
  select * into d from public.wallet_deposits where reference=p_reference for update;
  if d.id is null then raise exception 'Deposit reference not found'; end if;
  if d.amount_kobo + coalesce(d.fee_kobo,0) <> p_amount_kobo or d.currency <> upper(p_currency) then
    raise exception 'Verified Paystack amount or currency does not match deposit plus fee';
  end if;
  if d.status='success' then return jsonb_build_object('success',true,'alreadyCredited',true); end if;
  if d.status<>'pending' then raise exception 'Deposit is not pending'; end if;
  update public.wallet_deposits set status='success',paystack_transaction_id=p_transaction_id,
    paystack_channel=p_channel,paid_at=coalesce(p_paid_at,now()) where id=d.id;
  insert into public.wallet_balances(customer_id,balance_kobo) values(d.customer_id,d.amount_kobo)
  on conflict(customer_id) do update set balance_kobo=public.wallet_balances.balance_kobo+excluded.balance_kobo,updated_at=now();
  insert into public.wallet_transactions(customer_id,reference,amount_kobo,transaction_type,description)
  values(d.customer_id,d.reference,d.amount_kobo,'deposit',case when d.method='card' then 'Paystack card payment' else 'Paystack bank transfer' end);
  return jsonb_build_object('success',true,'alreadyCredited',false,'credited_kobo',d.amount_kobo,'fee_kobo',coalesce(d.fee_kobo,0));
end;
$function$;

create or replace function public.aam_social_credit_coin_purchase(
 p_reference text,p_transaction_id text,p_channel text,p_paid_at timestamptz,
 p_amount_kobo bigint,p_currency text
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_payment public.aam_social_coin_payments; v_balance bigint;
begin
 select * into v_payment from public.aam_social_coin_payments where reference=p_reference for update;
 if not found then raise exception 'Coin payment not found'; end if;
 if v_payment.status='paid' then return jsonb_build_object('credited',false,'already_credited',true); end if;
 if v_payment.status<>'pending' then raise exception 'Coin payment is not pending and cannot be credited'; end if;
 if p_amount_kobo<>v_payment.amount_kobo+coalesce(v_payment.fee_kobo,0)
   or upper(coalesce(p_currency,''))<>'NGN' or p_transaction_id is null or p_transaction_id='' then
   raise exception 'Paystack amount or currency does not match this coin order plus fee';
 end if;
 update public.aam_coin_balances set purchased_coins=purchased_coins+v_payment.coin_amount,
   balance_coins=balance_coins+v_payment.coin_amount,updated_at=now()
 where customer_id=v_payment.customer_id;
 if not found then
   insert into public.aam_coin_balances(customer_id,balance_coins,free_coins,purchased_coins)
   values(v_payment.customer_id,v_payment.coin_amount,0,v_payment.coin_amount);
 end if;
 insert into public.aam_coin_transactions(customer_id,reference,transaction_type,amount_coins,description)
 values(v_payment.customer_id,'purchase:'||p_reference,'coin_purchase',v_payment.coin_amount,'Paystack-verified purchased Money Coins')
 on conflict(reference) do nothing;
 update public.aam_social_coin_payments set status='paid',paystack_transaction_id=p_transaction_id,
   paystack_channel=coalesce(p_channel,''),paid_at=coalesce(p_paid_at,now()) where id=v_payment.id;
 select balance_coins into v_balance from public.aam_coin_balances where customer_id=v_payment.customer_id;
 return jsonb_build_object('credited',true,'coin_amount',v_payment.coin_amount,'coin_balance',v_balance);
end;
$$;
revoke all on function public.bt_paystack_credit_deposit(text,text,text,timestamptz,bigint,text) from public,anon,authenticated;
revoke all on function public.aam_social_credit_coin_purchase(text,text,text,timestamptz,bigint,text) from public,anon,authenticated;
grant execute on function public.bt_paystack_credit_deposit(text,text,text,timestamptz,bigint,text) to service_role;
grant execute on function public.aam_social_credit_coin_purchase(text,text,text,timestamptz,bigint,text) to service_role;

create or replace function public.bt_admin_wallet_credit_deposit(
  p_token uuid,p_reference text,p_transaction_id text,p_channel text,
  p_paid_at timestamptz,p_amount_kobo bigint,p_currency text
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare d public.admin_wallet_deposits;
begin
  if not exists(select 1 from public.admin_sessions where token=p_token and expires_at>now()) then raise exception 'ADMIN_SESSION_EXPIRED'; end if;
  select * into d from public.admin_wallet_deposits where reference=p_reference for update;
  if d.id is null then raise exception 'ADMIN_DEPOSIT_NOT_FOUND'; end if;
  if d.amount_kobo+coalesce(d.fee_kobo,0)<>p_amount_kobo or d.currency<>upper(p_currency) then raise exception 'ADMIN_DEPOSIT_AMOUNT_MISMATCH'; end if;
  if d.status='success' then return jsonb_build_object('success',true,'already_credited',true); end if;
  if d.status<>'pending' then raise exception 'ADMIN_DEPOSIT_NOT_PENDING'; end if;
  update public.admin_wallet_deposits set status='success',paystack_transaction_id=p_transaction_id,paystack_channel=p_channel,paid_at=coalesce(p_paid_at,now()) where id=d.id;
  update public.admin_wallet_balances set balance_kobo=balance_kobo+d.amount_kobo,updated_at=now() where id=1;
  insert into public.admin_wallet_transactions(reference,amount_kobo,transaction_type,description) values(d.reference,d.amount_kobo,'deposit','Paystack administrator wallet funding');
  return jsonb_build_object('success',true,'already_credited',false);
end;
$function$;

create or replace function public.bt_admin_wallet_credit_deposit_webhook(
  p_reference text,p_transaction_id text,p_channel text,p_paid_at timestamptz,
  p_amount_kobo bigint,p_currency text
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare d public.admin_wallet_deposits;
begin
  select * into d from public.admin_wallet_deposits where reference=p_reference for update;
  if d.id is null then raise exception 'ADMIN_DEPOSIT_NOT_FOUND'; end if;
  if d.amount_kobo+coalesce(d.fee_kobo,0)<>p_amount_kobo or d.currency<>upper(p_currency) then raise exception 'ADMIN_DEPOSIT_AMOUNT_MISMATCH'; end if;
  if d.status='success' then return jsonb_build_object('success',true,'already_credited',true); end if;
  if d.status<>'pending' then raise exception 'ADMIN_DEPOSIT_NOT_PENDING'; end if;
  update public.admin_wallet_deposits set status='success',paystack_transaction_id=p_transaction_id,paystack_channel=p_channel,paid_at=coalesce(p_paid_at,now()) where id=d.id;
  update public.admin_wallet_balances set balance_kobo=balance_kobo+d.amount_kobo,updated_at=now() where id=1;
  insert into public.admin_wallet_transactions(reference,amount_kobo,transaction_type,description) values(d.reference,d.amount_kobo,'deposit','Paystack administrator wallet funding');
  return jsonb_build_object('success',true,'already_credited',false);
end;
$function$;
revoke all on function public.bt_admin_wallet_credit_deposit(uuid,text,text,text,timestamptz,bigint,text) from public,anon,authenticated;
revoke all on function public.bt_admin_wallet_credit_deposit_webhook(text,text,text,timestamptz,bigint,text) from public,anon,authenticated;
grant execute on function public.bt_admin_wallet_credit_deposit(uuid,text,text,text,timestamptz,bigint,text) to service_role;
grant execute on function public.bt_admin_wallet_credit_deposit_webhook(text,text,text,timestamptz,bigint,text) to service_role;
commit;
