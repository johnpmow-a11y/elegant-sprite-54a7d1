-- Customer wallet orders for 247Boostr marketplace accounts, growth and virtual numbers.
begin;
create table if not exists public.aam_247boostr_customer_orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  order_ref text not null unique,
  product_type text not null check(product_type in ('account','growth','number_activation','number_rental')),
  supplier_item_id text,
  service_name text not null,
  supplier_order_id text,
  supplier_price_kobo bigint not null check(supplier_price_kobo > 0),
  markup_kobo bigint not null check(markup_kobo >= 0),
  customer_price_kobo bigint not null check(customer_price_kobo = supplier_price_kobo + markup_kobo),
  quantity integer not null default 1 check(quantity > 0),
  target_link text,
  status text not null default 'processing' check(status in ('processing','pending','in_progress','active','completed','partial','failed','refund_pending','refunded','expired')),
  delivery_data jsonb,
  supplier_response jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists aam_247boostr_orders_customer_created_idx on public.aam_247boostr_customer_orders(customer_id,created_at desc);
alter table public.aam_247boostr_customer_orders enable row level security;
revoke all on public.aam_247boostr_customer_orders from public,anon,authenticated;
grant all on public.aam_247boostr_customer_orders to service_role;

create or replace function public.bt_247boostr_reserve_order(
 p_token uuid,p_order_ref text,p_product_type text,p_supplier_item_id text,p_service_name text,
 p_supplier_price_kobo bigint,p_markup_kobo bigint,p_customer_price_kobo bigint,
 p_quantity integer default 1,p_target_link text default null
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_customer_id uuid; v_balance bigint; v_existing public.aam_247boostr_customer_orders; v_order public.aam_247boostr_customer_orders;
begin
 select customer_id into v_customer_id from public.customer_sessions where token=p_token and expires_at>now();
 if v_customer_id is null then raise exception 'CUSTOMER_SESSION_EXPIRED'; end if;
 if p_order_ref is null or length(p_order_ref)<12 or p_product_type not in ('account','growth','number_activation','number_rental')
   or p_service_name is null or p_supplier_price_kobo<=0 or p_markup_kobo<0
   or p_customer_price_kobo<>p_supplier_price_kobo+p_markup_kobo or p_quantity<1 or p_quantity>1000000 then
   raise exception 'INVALID_ORDER_DETAILS';
 end if;
 select * into v_existing from public.aam_247boostr_customer_orders where order_ref=p_order_ref;
 if v_existing.id is not null then
   if v_existing.customer_id<>v_customer_id then raise exception 'ORDER_REFERENCE_CONFLICT'; end if;
   return jsonb_build_object('order_id',v_existing.id,'status',v_existing.status,'already_reserved',true);
 end if;
 insert into public.wallet_balances(customer_id,balance_kobo) values(v_customer_id,0) on conflict(customer_id) do nothing;
 select balance_kobo into v_balance from public.wallet_balances where customer_id=v_customer_id for update;
 if coalesce(v_balance,0)<p_customer_price_kobo then raise exception 'INSUFFICIENT_WALLET_BALANCE'; end if;
 insert into public.aam_247boostr_customer_orders(customer_id,order_ref,product_type,supplier_item_id,service_name,supplier_price_kobo,markup_kobo,customer_price_kobo,quantity,target_link,status)
 values(v_customer_id,p_order_ref,p_product_type,p_supplier_item_id,left(p_service_name,180),p_supplier_price_kobo,p_markup_kobo,p_customer_price_kobo,p_quantity,p_target_link,'processing') returning * into v_order;
 update public.wallet_balances set balance_kobo=balance_kobo-p_customer_price_kobo,updated_at=now() where customer_id=v_customer_id;
 insert into public.wallet_transactions(customer_id,reference,amount_kobo,transaction_type,description)
 values(v_customer_id,p_order_ref,-p_customer_price_kobo,'debit','247Boostr order: '||left(p_service_name,120));
 return jsonb_build_object('order_id',v_order.id,'status',v_order.status,'already_reserved',false);
end;
$$;

create or replace function public.bt_247boostr_complete_order(
 p_order_ref text,p_supplier_order_id text,p_status text,p_delivery_data jsonb,p_supplier_response jsonb
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_order public.aam_247boostr_customer_orders;
begin
 if p_status not in ('pending','in_progress','active','completed','partial','failed','refund_pending','expired') then raise exception 'INVALID_SUPPLIER_ORDER_STATUS'; end if;
 select * into v_order from public.aam_247boostr_customer_orders where order_ref=p_order_ref for update;
 if v_order.id is null then raise exception 'ORDER_NOT_FOUND'; end if;
 if v_order.status='refunded' then raise exception 'ORDER_ALREADY_REFUNDED'; end if;
 update public.aam_247boostr_customer_orders set supplier_order_id=coalesce(p_supplier_order_id,supplier_order_id),status=p_status,
   delivery_data=coalesce(p_delivery_data,delivery_data),supplier_response=coalesce(p_supplier_response,supplier_response),updated_at=now() where id=v_order.id;
 return jsonb_build_object('order_id',v_order.id,'status',p_status);
end;
$$;

create or replace function public.bt_247boostr_refund_order(p_order_ref text,p_reason text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_order public.aam_247boostr_customer_orders;
begin
 select * into v_order from public.aam_247boostr_customer_orders where order_ref=p_order_ref for update;
 if v_order.id is null then raise exception 'ORDER_NOT_FOUND'; end if;
 if v_order.status='refunded' then return jsonb_build_object('success',true,'already_refunded',true); end if;
 if exists(select 1 from public.wallet_transactions where reference=v_order.order_ref||'-refund') then
   update public.aam_247boostr_customer_orders set status='refunded',updated_at=now() where id=v_order.id;
   return jsonb_build_object('success',true,'already_refunded',true);
 end if;
 if v_order.status not in ('processing','pending','in_progress','failed','refund_pending') then raise exception 'ORDER_NOT_REFUNDABLE'; end if;
 update public.wallet_balances set balance_kobo=balance_kobo+v_order.customer_price_kobo,updated_at=now() where customer_id=v_order.customer_id;
 insert into public.wallet_transactions(customer_id,reference,amount_kobo,transaction_type,description)
 values(v_order.customer_id,v_order.order_ref||'-refund',v_order.customer_price_kobo,'refund','Refund: 247Boostr order ('||left(coalesce(p_reason,'supplier failed'),160)||')') on conflict(reference) do nothing;
 update public.aam_247boostr_customer_orders set status='refunded',updated_at=now() where id=v_order.id;
 return jsonb_build_object('success',true,'already_refunded',false);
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
  'quantity',quantity,'target_link',target_link,'status',status,'delivery_data',delivery_data,'created_at',created_at,'updated_at',updated_at)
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
  'markup',o.markup_kobo::numeric/100,'customer_price',o.customer_price_kobo::numeric/100,'quantity',o.quantity,'target_link',o.target_link,
  'status',o.status,'delivery_data',o.delivery_data,'supplier_response',o.supplier_response,'created_at',o.created_at,'updated_at',o.updated_at)
  order by o.created_at desc) from public.aam_247boostr_customer_orders o join public.customers c on c.id=o.customer_id),'[]'::jsonb);
end;
$$;

revoke all on function public.bt_247boostr_reserve_order(uuid,text,text,text,text,bigint,bigint,bigint,integer,text) from public,anon,authenticated;
revoke all on function public.bt_247boostr_complete_order(text,text,text,jsonb,jsonb) from public,anon,authenticated;
revoke all on function public.bt_247boostr_refund_order(text,text) from public,anon,authenticated;
revoke all on function public.bt_customer_247boostr_orders_get(uuid) from public,anon,authenticated;
revoke all on function public.bt_admin_247boostr_orders_get(uuid) from public,anon,authenticated;
grant execute on function public.bt_247boostr_reserve_order(uuid,text,text,text,text,bigint,bigint,bigint,integer,text) to service_role;
grant execute on function public.bt_247boostr_complete_order(text,text,text,jsonb,jsonb) to service_role;
grant execute on function public.bt_247boostr_refund_order(text,text) to service_role;
grant execute on function public.bt_customer_247boostr_orders_get(uuid) to service_role;
grant execute on function public.bt_admin_247boostr_orders_get(uuid) to service_role;
commit;
