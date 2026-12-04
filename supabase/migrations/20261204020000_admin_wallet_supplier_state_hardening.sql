-- Protect administrator supplier purchases from stale supplier responses.
-- Completed/refunded/failed purchases cannot be transitioned into a refund later.
-- Ambiguous supplier outcomes must remain supplier_pending/refund_pending.

create or replace function public.bt_admin_wallet_update_purchase(
  p_token uuid,
  p_reference text,
  p_supplier_order_id text,
  p_status text,
  p_supplier_response jsonb default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_purchase public.admin_supplier_purchases;
  v_refund_reference text;
begin
  if not exists (
    select 1 from public.admin_sessions
    where token = p_token and expires_at > now()
  ) then
    raise exception 'ADMIN_SESSION_EXPIRED';
  end if;

  if p_status not in ('supplier_pending','pending','completed','failed','refund_pending','refunded') then
    raise exception 'INVALID_ADMIN_PURCHASE_STATUS';
  end if;

  select * into v_purchase
  from public.admin_supplier_purchases
  where reference = p_reference
  for update;

  if v_purchase.id is null then
    raise exception 'ADMIN_PURCHASE_NOT_FOUND';
  end if;

  -- Never let a late poll or callback replace a terminal outcome with a
  -- different state. In particular, completed -> failed must not refund.
  if v_purchase.status in ('completed','failed','refunded')
     and p_status <> v_purchase.status then
    return jsonb_build_object(
      'success', true,
      'status', v_purchase.status,
      'stale_update_ignored', true,
      'already_refunded', v_purchase.status = 'refunded'
    );
  end if;

  -- Once a supplier order ID is recorded, a later response cannot bind this
  -- wallet reservation to a different supplier order.
  if v_purchase.supplier_order_id is not null
     and p_supplier_order_id is not null
     and v_purchase.supplier_order_id <> p_supplier_order_id then
    raise exception 'ADMIN_SUPPLIER_ORDER_ID_CONFLICT';
  end if;

  if p_status in ('failed','refunded') then
    v_refund_reference := 'refund-' || p_reference;
    if not exists (
      select 1 from public.admin_wallet_transactions
      where reference = v_refund_reference
    ) then
      update public.admin_wallet_balances
      set balance_kobo = balance_kobo + v_purchase.supplier_cost_kobo,
          updated_at = now()
      where id = 1;

      insert into public.admin_wallet_transactions(
        reference, amount_kobo, transaction_type, description, provider, service_name
      ) values (
        v_refund_reference,
        v_purchase.supplier_cost_kobo,
        'refund',
        'Refund: admin supplier purchase ' || v_purchase.service_name,
        v_purchase.provider,
        v_purchase.service_name
      );
    end if;
    p_status := 'refunded';
  end if;

  update public.admin_supplier_purchases
  set supplier_order_id = coalesce(p_supplier_order_id, supplier_order_id),
      status = p_status,
      supplier_response = coalesce(p_supplier_response, supplier_response),
      updated_at = now()
  where id = v_purchase.id;

  return jsonb_build_object('success', true, 'status', p_status);
end;
$function$;

revoke all on function public.bt_admin_wallet_update_purchase(uuid,text,text,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.bt_admin_wallet_update_purchase(uuid,text,text,text,jsonb)
  to service_role;
