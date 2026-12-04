-- Reconcile the supplier's actual charge for partial growth orders and return any unspent supplier cost to the customer.
begin;
alter table public.aam_247boostr_customer_orders
  add column if not exists partial_refund_kobo bigint not null default 0 check(partial_refund_kobo>=0);

create or replace function public.bt_247boostr_adjust_partial_refund(p_order_ref text,p_actual_supplier_cost_kobo bigint)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_order public.aam_247boostr_customer_orders;v_refund bigint;
begin
 select * into v_order from public.aam_247boostr_customer_orders where order_ref=p_order_ref for update;
 if v_order.id is null then raise exception 'ORDER_NOT_FOUND';end if;
 if v_order.status<>'partial' then raise exception 'ORDER_NOT_PARTIAL';end if;
 if p_actual_supplier_cost_kobo is null or p_actual_supplier_cost_kobo<=0 then raise exception 'INVALID_ACTUAL_SUPPLIER_COST';end if;
 if v_order.partial_refund_kobo>0 or exists(select 1 from public.wallet_transactions where reference=v_order.order_ref||'-partial-refund') then
  return jsonb_build_object('success',true,'already_refunded',true,'refund_kobo',v_order.partial_refund_kobo);
 end if;
 if p_actual_supplier_cost_kobo>=v_order.supplier_price_kobo then
  return jsonb_build_object('success',true,'already_refunded',false,'refund_kobo',0);
 end if;
 v_refund:=v_order.supplier_price_kobo-p_actual_supplier_cost_kobo;
 update public.wallet_balances set balance_kobo=balance_kobo+v_refund,updated_at=now() where customer_id=v_order.customer_id;
 insert into public.wallet_transactions(customer_id,reference,amount_kobo,transaction_type,description)
 values(v_order.customer_id,v_order.order_ref||'-partial-refund',v_refund,'refund','Partial growth order refund: unused supplier cost');
 update public.aam_247boostr_customer_orders set supplier_price_kobo=p_actual_supplier_cost_kobo,
  customer_price_kobo=p_actual_supplier_cost_kobo+markup_kobo,partial_refund_kobo=v_refund,updated_at=now() where id=v_order.id;
 return jsonb_build_object('success',true,'already_refunded',false,'refund_kobo',v_refund);
end;
$$;

create or replace function public.bt_customer_247boostr_orders_get(p_token uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_customer_id uuid;
begin
 select customer_id into v_customer_id from public.customer_sessions where token=p_token and expires_at>now();
 if v_customer_id is null then raise exception 'CUSTOMER_SESSION_EXPIRED'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('order_ref',order_ref,'product_type',product_type,'service_name',service_name,
  'supplier_item_id',supplier_item_id,'supplier_order_id',supplier_order_id,'customer_price',customer_price_kobo::numeric/100,
  'partial_refund',partial_refund_kobo::numeric/100,'quantity',quantity,'target_link',target_link,'status',status,
  'delivery_data',delivery_data,'created_at',created_at,'updated_at',updated_at)
  order by created_at desc) from public.aam_247boostr_customer_orders where customer_id=v_customer_id),'[]'::jsonb);
end;
$$;

create or replace function public.bt_admin_247boostr_orders_get(p_token uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
begin
 if not exists(select 1 from public.admin_sessions where token=p_token and expires_at>now()) then raise exception 'ADMIN_SESSION_EXPIRED'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('order_ref',o.order_ref,'customer_id',o.customer_id,'customer_name',c.name,'product_type',o.product_type,
  'service_name',o.service_name,'supplier_order_id',o.supplier_order_id,'supplier_price',o.supplier_price_kobo::numeric/100,
  'markup',o.markup_kobo::numeric/100,'customer_price',o.customer_price_kobo::numeric/100,'partial_refund',o.partial_refund_kobo::numeric/100,
  'quantity',o.quantity,'target_link',o.target_link,'status',o.status,'delivery_data',o.delivery_data,'supplier_response',o.supplier_response,
  'created_at',o.created_at,'updated_at',o.updated_at)
  order by o.created_at desc) from public.aam_247boostr_customer_orders o join public.customers c on c.id=o.customer_id),'[]'::jsonb);
end;
$$;
revoke all on function public.bt_247boostr_adjust_partial_refund(text,bigint) from public,anon,authenticated;
revoke all on function public.bt_customer_247boostr_orders_get(uuid) from public,anon,authenticated;
revoke all on function public.bt_admin_247boostr_orders_get(uuid) from public,anon,authenticated;
grant execute on function public.bt_247boostr_adjust_partial_refund(text,bigint) to service_role;
grant execute on function public.bt_customer_247boostr_orders_get(uuid) to service_role;
grant execute on function public.bt_admin_247boostr_orders_get(uuid) to service_role;
commit;
