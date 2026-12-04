-- Daily subscription checkout: ₦100/day + ₦50 Government Charges.
-- Customer payment durations are 1-14 days. Longer extensions require admin approval.
-- Additive migration; preserves existing customers, access rows and login sessions.
begin;

create table if not exists public.aam_subscription_payments (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  customer_id uuid not null references public.customers(id) on delete cascade,
  days smallint not null check (days between 1 and 14),
  amount_kobo bigint not null check (amount_kobo between 10000 and 140000),
  fee_kobo bigint not null default 5000 check (fee_kobo = 5000),
  currency text not null default 'NGN' check (currency = 'NGN'),
  email text not null,
  status text not null default 'pending' check (status in ('pending','paid','failed','initialization_failed')),
  paystack_transaction_id text unique,
  paystack_channel text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists aam_subscription_payments_customer_created_idx
  on public.aam_subscription_payments(customer_id, created_at desc);

create table if not exists public.aam_subscription_admin_extensions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  days smallint not null check (days between 15 and 365),
  previous_expires_at timestamptz,
  new_expires_at timestamptz not null,
  reason text not null,
  created_at timestamptz not null default now()
);

alter table public.aam_subscription_payments enable row level security;
alter table public.aam_subscription_admin_extensions enable row level security;
revoke all on public.aam_subscription_payments from public, anon, authenticated;
revoke all on public.aam_subscription_admin_extensions from public, anon, authenticated;

-- Internal helper supports both legacy expiry column names found in the
-- recovered login migrations, updating both when both exist.
create or replace function public.aam_apply_customer_subscription_days(
  p_customer_id uuid,
  p_days integer
) returns timestamptz
language plpgsql security definer set search_path = ''
as $function$
declare
  v_access jsonb;
  v_expiry_columns text[];
  v_column text;
  v_columns_sql text := 'customer_id, is_locked';
  v_values_sql text := '$1, false';
  v_updates_sql text := 'is_locked = false';
  v_base timestamptz := now();
  v_new_expiry timestamptz;
begin
  if p_days < 1 or p_days > 365 then raise exception 'INVALID_SUBSCRIPTION_DAYS'; end if;

  -- Serialize concurrent extensions/payments for the same customer, including
  -- the first activation when bt_customer_access has no row to lock yet.
  perform pg_advisory_xact_lock(hashtextextended(p_customer_id::text, 0));

  select to_jsonb(a) into v_access
  from public.bt_customer_access a
  where a.customer_id = p_customer_id
  for update;

  if v_access is not null then
    v_base := greatest(
      now(),
      coalesce(nullif(v_access->>'expires_at','')::timestamptz, '-infinity'::timestamptz),
      coalesce(nullif(v_access->>'subscription_expires_at','')::timestamptz, '-infinity'::timestamptz)
    );
  end if;
  v_new_expiry := v_base + make_interval(days => p_days);

  select array_agg(column_name order by column_name)
  into v_expiry_columns
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'bt_customer_access'
    and column_name in ('expires_at','subscription_expires_at');

  if coalesce(array_length(v_expiry_columns,1),0) = 0 then
    raise exception 'CUSTOMER_ACCESS_EXPIRY_COLUMN_MISSING';
  end if;

  foreach v_column in array v_expiry_columns loop
    v_columns_sql := v_columns_sql || ', ' || quote_ident(v_column);
    v_values_sql := v_values_sql || ', $2';
    v_updates_sql := v_updates_sql || ', ' || quote_ident(v_column) || ' = EXCLUDED.' || quote_ident(v_column);
  end loop;

  execute format(
    'insert into public.bt_customer_access (%s) values (%s) on conflict (customer_id) do update set %s',
    v_columns_sql, v_values_sql, v_updates_sql
  ) using p_customer_id, v_new_expiry;

  return v_new_expiry;
end;
$function$;

create or replace function public.aam_subscription_payment_create(
  p_token uuid,
  p_reference text,
  p_days integer,
  p_email text
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare
  v_customer_id uuid;
  v_access jsonb;
  v_amount bigint;
  v_payment public.aam_subscription_payments;
begin
  if p_days < 1 or p_days > 14 then raise exception 'SUBSCRIPTION_DURATION_MUST_BE_1_TO_14_DAYS'; end if;
  if p_reference is null or length(p_reference) < 16 then raise exception 'INVALID_SUBSCRIPTION_REFERENCE'; end if;
  if p_email is null or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'INVALID_RECEIPT_EMAIL'; end if;

  select customer_id into v_customer_id
  from public.bt_subscription_sessions
  where token = p_token and expires_at > now()
  for update;
  if v_customer_id is null then raise exception 'SUBSCRIPTION_SESSION_EXPIRED'; end if;

  select to_jsonb(a) into v_access
  from public.bt_customer_access a
  where a.customer_id = v_customer_id;
  if v_access is not null
     and coalesce((v_access->>'is_locked')::boolean,false) = false
     and least(
       coalesce(nullif(v_access->>'expires_at','')::timestamptz, 'infinity'::timestamptz),
       coalesce(nullif(v_access->>'subscription_expires_at','')::timestamptz, 'infinity'::timestamptz)
     ) > now() then
    raise exception 'SUBSCRIPTION_NOT_REQUIRED';
  end if;

  v_amount := p_days * 10000;
  insert into public.aam_subscription_payments(reference,customer_id,days,amount_kobo,fee_kobo,currency,email)
  values(p_reference,v_customer_id,p_days,v_amount,5000,'NGN',lower(trim(p_email)))
  returning * into v_payment;

  return jsonb_build_object('reference',v_payment.reference,'customer_id',v_payment.customer_id,'days',v_payment.days,
    'amount_kobo',v_payment.amount_kobo,'fee_kobo',v_payment.fee_kobo,
    'total_kobo',v_payment.amount_kobo+v_payment.fee_kobo,'status',v_payment.status);
end;
$function$;

create or replace function public.aam_subscription_payment_mark_failed(
  p_reference text,
  p_status text
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare v_payment public.aam_subscription_payments;
begin
  if p_status not in ('failed','initialization_failed') then raise exception 'INVALID_SUBSCRIPTION_PAYMENT_STATUS'; end if;
  select * into v_payment from public.aam_subscription_payments where reference=p_reference for update;
  if v_payment.id is null then raise exception 'SUBSCRIPTION_PAYMENT_NOT_FOUND'; end if;
  if v_payment.status='paid' then return jsonb_build_object('status','paid','stale_update_ignored',true); end if;
  update public.aam_subscription_payments set status=p_status,updated_at=now() where id=v_payment.id;
  return jsonb_build_object('status',p_status);
end;
$function$;

create or replace function public.aam_subscription_payment_activate(
  p_reference text,
  p_transaction_id text,
  p_amount_kobo bigint,
  p_currency text,
  p_metadata_customer_id uuid,
  p_metadata_days integer,
  p_metadata_fee_kobo bigint,
  p_metadata_product text
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare
  v_payment public.aam_subscription_payments;
  v_expiry timestamptz;
begin
  select * into v_payment from public.aam_subscription_payments where reference=p_reference for update;
  if v_payment.id is null then raise exception 'SUBSCRIPTION_PAYMENT_NOT_FOUND'; end if;
  if p_amount_kobo <> v_payment.amount_kobo + v_payment.fee_kobo
     or upper(coalesce(p_currency,'')) <> 'NGN'
     or p_metadata_customer_id <> v_payment.customer_id
     or p_metadata_days <> v_payment.days
     or p_metadata_fee_kobo <> v_payment.fee_kobo
     or p_metadata_product <> 'All Ads Manager Daily Subscription' then
    raise exception 'SUBSCRIPTION_PAYMENT_DETAILS_MISMATCH';
  end if;
  if v_payment.status='paid' then
    return jsonb_build_object('success',true,'already_paid',true,'days',v_payment.days);
  end if;
  if v_payment.status<>'pending' then raise exception 'SUBSCRIPTION_PAYMENT_NOT_PENDING'; end if;
  if p_transaction_id is null or length(p_transaction_id)<1 then raise exception 'INVALID_PAYSTACK_TRANSACTION_ID'; end if;

  v_expiry := public.aam_apply_customer_subscription_days(v_payment.customer_id,v_payment.days);
  update public.aam_subscription_payments
  set status='paid',paystack_transaction_id=p_transaction_id,paid_at=now(),updated_at=now()
  where id=v_payment.id;

  return jsonb_build_object('success',true,'already_paid',false,'days',v_payment.days,'expires_at',v_expiry);
end;
$function$;

create or replace function public.aam_admin_extend_customer_subscription(
  p_token uuid,
  p_customer_id uuid,
  p_days integer,
  p_reason text
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare
  v_previous timestamptz;
  v_new timestamptz;
begin
  if not exists(select 1 from public.admin_sessions where token=p_token and expires_at>now()) then
    raise exception 'ADMIN_SESSION_EXPIRED';
  end if;
  if p_days < 15 or p_days > 365 then raise exception 'ADMIN_EXTENSION_MUST_BE_15_TO_365_DAYS'; end if;
  if p_reason is null or length(trim(p_reason)) < 5 or length(trim(p_reason)) > 500 then raise exception 'ADMIN_EXTENSION_REASON_REQUIRED'; end if;

  select greatest(
    now(),
    coalesce(nullif(to_jsonb(a)->>'expires_at','')::timestamptz, '-infinity'::timestamptz),
    coalesce(nullif(to_jsonb(a)->>'subscription_expires_at','')::timestamptz, '-infinity'::timestamptz)
  ) into v_previous
  from public.bt_customer_access a
  where a.customer_id=p_customer_id
  for update;
  v_new := public.aam_apply_customer_subscription_days(p_customer_id,p_days);
  insert into public.aam_subscription_admin_extensions(customer_id,days,previous_expires_at,new_expires_at,reason)
  values(p_customer_id,p_days,nullif(v_previous,'-infinity'::timestamptz),v_new,trim(p_reason));
  return jsonb_build_object('success',true,'days',p_days,'previous_expires_at',v_previous,'expires_at',v_new);
end;
$function$;

create or replace function public.aam_admin_set_customer_locked(
  p_token uuid,
  p_customer_id uuid,
  p_locked boolean
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
begin
  if not exists(select 1 from public.admin_sessions where token=p_token and expires_at>now()) then
    raise exception 'ADMIN_SESSION_EXPIRED';
  end if;
  if p_locked is distinct from true then raise exception 'USE_APPROVED_SUBSCRIPTION_EXTENSION_TO_UNLOCK'; end if;
  insert into public.bt_customer_access(customer_id,is_locked)
  values(p_customer_id,true)
  on conflict(customer_id) do update set is_locked=true;
  delete from public.customer_sessions where customer_id=p_customer_id;
  delete from public.bt_subscription_sessions where customer_id=p_customer_id;
  return jsonb_build_object('success',true,'is_locked',true);
end;
$function$;

create or replace function public.aam_admin_subscription_overview(p_token uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_customers jsonb; v_payments jsonb;
begin
  if not exists(select 1 from public.admin_sessions where token=p_token and expires_at>now()) then
    raise exception 'ADMIN_SESSION_EXPIRED';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'customer_id',c.id,'name',c.name,
    'is_locked',coalesce((to_jsonb(a)->>'is_locked')::boolean,false),
    'subscription_expires_at',case when nullif(to_jsonb(a)->>'expires_at','') is null and nullif(to_jsonb(a)->>'subscription_expires_at','') is null then null else greatest(coalesce(nullif(to_jsonb(a)->>'expires_at','')::timestamptz,'-infinity'::timestamptz),coalesce(nullif(to_jsonb(a)->>'subscription_expires_at','')::timestamptz,'-infinity'::timestamptz)) end
  ) order by c.created_at desc),'[]'::jsonb)
  into v_customers
  from public.customers c left join public.bt_customer_access a on a.customer_id=c.id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'reference',p.reference,'customer_id',p.customer_id,'customer_name',c.name,
    'days',p.days,'amount',p.amount_kobo/100.0,'fee',p.fee_kobo/100.0,
    'total',(p.amount_kobo+p.fee_kobo)/100.0,'status',p.status,'created_at',p.created_at,'paid_at',p.paid_at
  ) order by p.created_at desc),'[]'::jsonb)
  into v_payments
  from public.aam_subscription_payments p join public.customers c on c.id=p.customer_id;

  return jsonb_build_object('customers',v_customers,'payments',v_payments);
end;
$function$;

-- Retire the old weekly/manual-bank-transfer request endpoint.
create or replace function public.bt_customer_request_subscription(p_token uuid,p_weeks integer)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
begin
  raise exception 'WEEKLY_SUBSCRIPTIONS_RETIRED_USE_DAILY_PAYSTACK_CHECKOUT';
end;
$function$;

revoke all on function public.aam_apply_customer_subscription_days(uuid,integer) from public,anon,authenticated;
revoke all on function public.aam_subscription_payment_create(uuid,text,integer,text) from public,anon,authenticated;
revoke all on function public.aam_subscription_payment_mark_failed(text,text) from public,anon,authenticated;
revoke all on function public.aam_subscription_payment_activate(text,text,bigint,text,uuid,integer,bigint,text) from public,anon,authenticated;
revoke all on function public.aam_admin_extend_customer_subscription(uuid,uuid,integer,text) from public,anon,authenticated;
revoke all on function public.aam_admin_subscription_overview(uuid) from public,anon,authenticated;
revoke all on function public.aam_admin_set_customer_locked(uuid,uuid,boolean) from public,anon,authenticated;
revoke all on function public.bt_customer_request_subscription(uuid,integer) from public,anon,authenticated;
grant execute on function public.aam_apply_customer_subscription_days(uuid,integer) to service_role;
grant execute on function public.aam_subscription_payment_create(uuid,text,integer,text) to service_role;
grant execute on function public.aam_subscription_payment_mark_failed(text,text) to service_role;
grant execute on function public.aam_subscription_payment_activate(text,text,bigint,text,uuid,integer,bigint,text) to service_role;
grant execute on function public.aam_admin_extend_customer_subscription(uuid,uuid,integer,text) to anon, authenticated, service_role;
grant execute on function public.aam_admin_subscription_overview(uuid) to anon, authenticated, service_role;
grant execute on function public.aam_admin_set_customer_locked(uuid,uuid,boolean) to anon, authenticated, service_role;

commit;
