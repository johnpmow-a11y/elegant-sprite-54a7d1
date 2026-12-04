-- Prevent stale RediProfiles status polls from downgrading a completed order
-- before the refund RPC runs. Completed/refunded states are terminal.

create or replace function public.bt_rediprofiles_complete_order(
  p_external_customer_ref text,
  p_supplier_order_id text,
  p_status text,
  p_account_data jsonb,
  p_supplier_response jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.rediprofiles_customer_orders;
begin
  if p_status not in ('pending','pre_ordered','completed','failed','refund_pending','refunded') then
    raise exception 'INVALID_SUPPLIER_ORDER_STATUS';
  end if;

  select * into v_order
  from public.rediprofiles_customer_orders
  where external_customer_ref = p_external_customer_ref
  for update;

  if v_order.id is null then
    raise exception 'ORDER_NOT_FOUND';
  end if;

  if v_order.status in ('completed','refunded') and p_status <> v_order.status then
    return jsonb_build_object(
      'order_id', v_order.id,
      'status', v_order.status,
      'stale_update_ignored', true
    );
  end if;

  if v_order.supplier_order_id is not null
     and p_supplier_order_id is not null
     and v_order.supplier_order_id <> p_supplier_order_id then
    raise exception 'SUPPLIER_ORDER_ID_CONFLICT';
  end if;

  update public.rediprofiles_customer_orders
  set supplier_order_id = coalesce(p_supplier_order_id, supplier_order_id),
      status = p_status,
      account_data = coalesce(p_account_data, account_data),
      supplier_response = coalesce(p_supplier_response, supplier_response),
      updated_at = now()
  where id = v_order.id;

  return jsonb_build_object('order_id', v_order.id, 'status', p_status);
end;
$function$;

revoke all on function public.bt_rediprofiles_complete_order(text,text,text,jsonb,jsonb)
  from public, anon, authenticated;
grant execute on function public.bt_rediprofiles_complete_order(text,text,text,jsonb,jsonb)
  to service_role;
