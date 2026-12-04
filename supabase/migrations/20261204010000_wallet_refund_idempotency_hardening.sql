-- Prevent wallet balance credits from being repeated when an order status marker
-- and its refund-ledger row become inconsistent (for example after legacy repairs).
-- All changes are additive and preserve existing orders and wallet history.
begin;

create or replace function public.bt_rediprofiles_refund_order(
  p_external_customer_ref text,
  p_reason text
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare v_order public.rediprofiles_customer_orders; v_ref text;
begin
  select * into v_order from public.rediprofiles_customer_orders
  where external_customer_ref=p_external_customer_ref for update;
  if v_order.id is null then raise exception 'ORDER_NOT_FOUND'; end if;
  v_ref := v_order.external_customer_ref||'-refund';
  if v_order.status='refunded' or exists(select 1 from public.wallet_transactions where reference=v_ref) then
    update public.rediprofiles_customer_orders set status='refunded',updated_at=now() where id=v_order.id;
    return jsonb_build_object('success',true,'already_refunded',true);
  end if;
  if v_order.status not in ('processing','pending','pre_ordered','refund_pending','failed') then
    raise exception 'ORDER_NOT_REFUNDABLE';
  end if;
  update public.wallet_balances set balance_kobo=balance_kobo+v_order.customer_price_kobo,updated_at=now()
  where customer_id=v_order.customer_id;
  insert into public.wallet_transactions(customer_id,reference,amount_kobo,transaction_type,description)
  values(v_order.customer_id,v_ref,v_order.customer_price_kobo,'refund',
    'Refund: ready-made account order ('||left(coalesce(p_reason,'supplier failed'),180)||')');
  update public.rediprofiles_customer_orders set status='refunded',updated_at=now() where id=v_order.id;
  return jsonb_build_object('success',true,'already_refunded',false);
end;
$function$;

create or replace function public.bt_nexotp_refund_order(
  p_reference text,p_status text,p_provider_response jsonb default null
) returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_order public.nexotp_orders; v_ref text; v_already boolean;
begin
  select * into v_order from public.nexotp_orders where wallet_reference=p_reference for update;
  if v_order.id is null then raise exception 'NEXOTP_ORDER_NOT_FOUND'; end if;
  v_ref := 'refund-'||p_reference;
  v_already := v_order.refunded_at is not null or exists(select 1 from public.wallet_transactions where reference=v_ref);
  if not v_already then
    update public.wallet_balances set balance_kobo=balance_kobo+v_order.customer_charge_kobo,updated_at=now()
      where customer_id=v_order.customer_id;
    insert into public.wallet_transactions(customer_id,reference,amount_kobo,transaction_type,description)
    values(v_order.customer_id,v_ref,v_order.customer_charge_kobo,'refund','NexOTP order refund: '||v_order.service_name);
  end if;
  update public.nexotp_orders set status=p_status,refunded_at=coalesce(refunded_at,now()),
    provider_response=coalesce(p_provider_response,provider_response),updated_at=now()
  where id=v_order.id;
  return jsonb_build_object('success',true,'refunded',true,
    'already_refunded',v_already);
end;
$function$;

create or replace function public.bt_dansms_refund_order(
 p_reference text,p_status text,p_provider_response jsonb default null
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_order public.dansms_orders; v_ref text;
begin
 select * into v_order from public.dansms_orders where wallet_reference=p_reference for update;
 if v_order.id is null then raise exception 'DANSMS_ORDER_NOT_FOUND'; end if;
 v_ref := 'refund-'||p_reference;
 if v_order.refunded_at is null and not exists(select 1 from public.wallet_transactions where reference=v_ref) then
  update public.wallet_balances set balance_kobo=balance_kobo+v_order.customer_charge_kobo,updated_at=now()
   where customer_id=v_order.customer_id;
  insert into public.wallet_transactions(customer_id,reference,amount_kobo,transaction_type,description)
  values(v_order.customer_id,v_ref,v_order.customer_charge_kobo,'refund','DanSMS refund: '||v_order.service_name);
 end if;
 update public.dansms_orders set status=p_status,refunded_at=coalesce(refunded_at,now()),
  provider_response=coalesce(p_provider_response,provider_response),updated_at=now() where id=v_order.id;
 return jsonb_build_object('success',true,'refunded',true);
end;
$function$;

create or replace function public.bt_shadowotp_update_sms_order(
 p_order_id uuid,p_supplier_order_id text default null,p_phone text default null,
 p_status text default null,p_otp_code text default null
) returns jsonb language plpgsql security definer set search_path='' as $function$
declare v public.shadowotp_sms_orders; v_ref text;
begin
 select * into v from public.shadowotp_sms_orders where id=p_order_id for update;
 if not found then raise exception 'ORDER_NOT_FOUND'; end if;
 v_ref := v.wallet_reference||'-refund';
 -- A received/completed activation must never be refunded by a later cancel/failure update.
 if p_status in ('failed','cancelled') and v.status in ('supplier_pending','waiting','refund_pending') then
  if not exists(select 1 from public.wallet_transactions where reference=v_ref) then
   update public.wallet_balances set balance_kobo=balance_kobo+v.customer_charge_kobo,updated_at=now()
    where customer_id=v.customer_id;
   insert into public.wallet_transactions(customer_id,reference,amount_kobo,transaction_type,description)
   values(v.customer_id,v_ref,v.customer_charge_kobo,'refund',
    case when p_status='cancelled' then 'Refund: Shadow OTP SMS number cancelled'
    else 'Refund: Shadow OTP SMS number could not be issued' end);
  end if;
 end if;
 -- A delivered OTP is not eligible for a later failure/cancellation refund.
 if v.status='received' and p_status in ('failed','cancelled') then
  return jsonb_build_object('order_id',v.id,'status',v.status,'phone',v.phone,'otp_code',v.otp_code,'terminal',true);
 end if;
 -- Do not allow terminal orders to be revived by a stale supplier poll.
 if v.status in ('failed','cancelled','completed') and p_status is not null and p_status <> v.status then
  return jsonb_build_object('order_id',v.id,'status',v.status,'phone',v.phone,'otp_code',v.otp_code,'terminal',true);
 end if;
 update public.shadowotp_sms_orders set supplier_order_id=coalesce(p_supplier_order_id,supplier_order_id),
  phone=coalesce(p_phone,phone),otp_code=coalesce(p_otp_code,otp_code),status=coalesce(p_status,status),updated_at=now()
 where id=p_order_id returning * into v;
 return jsonb_build_object('order_id',v.id,'status',v.status,'phone',v.phone,'otp_code',v.otp_code);
end;
$function$;

create or replace function public.bt_shadowotp_update_email_order(
 p_order_id uuid,p_supplier_email_id text default null,p_email_address text default null,
 p_status text default null,p_otp_code text default null,p_message_subject text default null,
 p_message_body text default null,p_cancel_wait_seconds integer default null
) returns jsonb language plpgsql security definer set search_path='' as $function$
declare v_order public.shadowotp_email_orders; v_status text; v_ref text;
begin
 select * into v_order from public.shadowotp_email_orders where id=p_order_id for update;
 if v_order.id is null then raise exception 'ORDER_NOT_FOUND'; end if;
 v_status:=coalesce(p_status,v_order.status);
 if v_status not in ('supplier_pending','waiting','received','cancelled','failed','refund_pending') then
  raise exception 'INVALID_ORDER_STATUS';
 end if;
 v_ref:='refund-'||v_order.wallet_reference;
 -- Only an unfulfilled or still-pending email order may be refunded.
 if v_status in ('cancelled','failed') and v_order.status in ('supplier_pending','waiting','refund_pending') then
  if not exists(select 1 from public.wallet_transactions where reference=v_ref) then
   update public.wallet_balances set balance_kobo=balance_kobo+v_order.customer_charge_kobo,updated_at=now()
    where customer_id=v_order.customer_id;
   insert into public.wallet_transactions(customer_id,reference,amount_kobo,transaction_type,description)
   values(v_order.customer_id,v_ref,v_order.customer_charge_kobo,'refund','Refund for unsuccessful Shadow OTP temporary email');
  end if;
 end if;
 -- Do not let stale supplier responses overwrite a terminal or already-received order.
 if v_order.status in ('received','cancelled','failed') and v_status<>v_order.status then
  return jsonb_build_object('id',v_order.id,'status',v_order.status,'email',v_order.email_address,
   'code',v_order.otp_code,'subject',v_order.message_subject,'body',v_order.message_body,
   'refunded',exists(select 1 from public.wallet_transactions where reference=v_ref),
   'server',v_order.server,'cancel_wait_seconds',v_order.cancel_wait_seconds,
   'customer_charge_kobo',v_order.customer_charge_kobo,'terminal',true);
 end if;
 update public.shadowotp_email_orders set supplier_email_id=coalesce(p_supplier_email_id,supplier_email_id),
  email_address=coalesce(p_email_address,email_address),status=v_status,
  otp_code=coalesce(p_otp_code,otp_code),message_subject=coalesce(p_message_subject,message_subject),
  message_body=coalesce(p_message_body,message_body),cancel_wait_seconds=p_cancel_wait_seconds,
  refunded_at=case when v_status in ('cancelled','failed') and v_order.status in ('supplier_pending','waiting','refund_pending') then coalesce(refunded_at,now()) else refunded_at end,
  updated_at=now() where id=p_order_id returning * into v_order;
 return jsonb_build_object('id',v_order.id,'status',v_order.status,'email',v_order.email_address,
  'code',v_order.otp_code,'subject',v_order.message_subject,'body',v_order.message_body,
  'refunded',exists(select 1 from public.wallet_transactions where reference=v_ref),
  'server',v_order.server,'cancel_wait_seconds',v_order.cancel_wait_seconds,
  'customer_charge_kobo',v_order.customer_charge_kobo);
end;
$function$;

revoke all on function public.bt_rediprofiles_refund_order(text,text) from public,anon,authenticated;
revoke all on function public.bt_nexotp_refund_order(text,text,jsonb) from public,anon,authenticated;
revoke all on function public.bt_dansms_refund_order(text,text,jsonb) from public,anon,authenticated;
revoke all on function public.bt_shadowotp_update_sms_order(uuid,text,text,text,text) from public,anon,authenticated;
revoke all on function public.bt_shadowotp_update_email_order(uuid,text,text,text,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.bt_rediprofiles_refund_order(text,text) to service_role;
grant execute on function public.bt_nexotp_refund_order(text,text,jsonb) to service_role;
grant execute on function public.bt_dansms_refund_order(text,text,jsonb) to service_role;
grant execute on function public.bt_shadowotp_update_sms_order(uuid,text,text,text,text) to service_role;
grant execute on function public.bt_shadowotp_update_email_order(uuid,text,text,text,text,text,text,integer) to service_role;
commit;
