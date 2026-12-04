-- Final guard against late supplier responses refunding already delivered orders.
begin;

create or replace function public.bt_nexotp_refund_order(
  p_reference text,p_status text,p_provider_response jsonb default null
) returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_order public.nexotp_orders; v_ref text; v_already boolean;
begin
  if p_status not in ('failed','rejected','expired','cancelled') then raise exception 'INVALID_NEXOTP_REFUND_STATUS'; end if;
  select * into v_order from public.nexotp_orders where wallet_reference=p_reference for update;
  if v_order.id is null then raise exception 'NEXOTP_ORDER_NOT_FOUND'; end if;
  if lower(coalesce(v_order.status,'')) in ('completed','received','success','successful') then
    return jsonb_build_object('success',true,'refunded',false,'status',v_order.status,'stale_update_ignored',true);
  end if;
  v_ref := 'refund-'||p_reference;
  v_already := v_order.refunded_at is not null or exists(select 1 from public.wallet_transactions where reference=v_ref);
  if not v_already then
    update public.wallet_balances set balance_kobo=balance_kobo+v_order.customer_charge_kobo,updated_at=now()
      where customer_id=v_order.customer_id;
    insert into public.wallet_transactions(customer_id,reference,amount_kobo,transaction_type,description)
    values(v_order.customer_id,v_ref,v_order.customer_charge_kobo,'refund','NexOTP order refund: '||v_order.service_name);
  end if;
  update public.nexotp_orders set status=case when v_already then 'refunded' else p_status end,
    refunded_at=coalesce(refunded_at,now()),provider_response=coalesce(p_provider_response,provider_response),updated_at=now()
  where id=v_order.id;
  return jsonb_build_object('success',true,'refunded',true,'already_refunded',v_already,'status',case when v_already then 'refunded' else p_status end);
end;
$function$;

create or replace function public.bt_dansms_refund_order(
 p_reference text,p_status text,p_provider_response jsonb default null
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_order public.dansms_orders; v_ref text; v_already boolean;
begin
 if p_status not in ('failed','cancelled','expired') then raise exception 'INVALID_DANSMS_REFUND_STATUS'; end if;
 select * into v_order from public.dansms_orders where wallet_reference=p_reference for update;
 if v_order.id is null then raise exception 'DANSMS_ORDER_NOT_FOUND'; end if;
 if lower(coalesce(v_order.status,'')) in ('received','completed','success','successful') or v_order.otp_code is not null then
  return jsonb_build_object('success',true,'refunded',false,'status',v_order.status,'stale_update_ignored',true);
 end if;
 v_ref := 'refund-'||p_reference;
 v_already := v_order.refunded_at is not null or exists(select 1 from public.wallet_transactions where reference=v_ref);
 if not v_already then
  update public.wallet_balances set balance_kobo=balance_kobo+v_order.customer_charge_kobo,updated_at=now()
   where customer_id=v_order.customer_id;
  insert into public.wallet_transactions(customer_id,reference,amount_kobo,transaction_type,description)
  values(v_order.customer_id,v_ref,v_order.customer_charge_kobo,'refund','DanSMS refund: '||v_order.service_name);
 end if;
 update public.dansms_orders set status=case when v_already then 'refunded' else p_status end,
  refunded_at=coalesce(refunded_at,now()),provider_response=coalesce(p_provider_response,provider_response),updated_at=now()
 where id=v_order.id;
 return jsonb_build_object('success',true,'refunded',true,'already_refunded',v_already,'status',case when v_already then 'refunded' else p_status end);
end;
$function$;

create or replace function public.bt_247boostr_complete_order(
 p_order_ref text,p_supplier_order_id text,p_status text,p_delivery_data jsonb,p_supplier_response jsonb
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_order public.aam_247boostr_customer_orders;
begin
 if p_status not in ('pending','in_progress','active','completed','partial','failed','refund_pending','expired') then raise exception 'INVALID_SUPPLIER_ORDER_STATUS'; end if;
 select * into v_order from public.aam_247boostr_customer_orders where order_ref=p_order_ref for update;
 if v_order.id is null then raise exception 'ORDER_NOT_FOUND'; end if;
 if v_order.status in ('completed','partial','refunded') and p_status<>v_order.status then
  return jsonb_build_object('order_id',v_order.id,'status',v_order.status,'stale_update_ignored',true);
 end if;
 if v_order.supplier_order_id is not null and p_supplier_order_id is not null and v_order.supplier_order_id<>p_supplier_order_id then
  raise exception 'SUPPLIER_ORDER_ID_CONFLICT';
 end if;
 update public.aam_247boostr_customer_orders set supplier_order_id=coalesce(p_supplier_order_id,supplier_order_id),status=p_status,
  delivery_data=coalesce(p_delivery_data,delivery_data),supplier_response=coalesce(p_supplier_response,supplier_response),updated_at=now()
 where id=v_order.id;
 return jsonb_build_object('order_id',v_order.id,'status',p_status);
end;
$function$;

revoke all on function public.bt_nexotp_refund_order(text,text,jsonb) from public,anon,authenticated;
revoke all on function public.bt_dansms_refund_order(text,text,jsonb) from public,anon,authenticated;
revoke all on function public.bt_247boostr_complete_order(text,text,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.bt_nexotp_refund_order(text,text,jsonb) to service_role;
grant execute on function public.bt_dansms_refund_order(text,text,jsonb) to service_role;
grant execute on function public.bt_247boostr_complete_order(text,text,text,jsonb,jsonb) to service_role;
commit;
