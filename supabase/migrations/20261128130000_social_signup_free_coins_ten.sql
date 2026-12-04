-- New social accounts receive 10 Free Coins, not 30.
-- Existing customers' balances are intentionally not reduced or rewritten.
begin;
create or replace function public.aam_social_initialize_customer()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  insert into public.aam_social_profiles(customer_id,display_name)
  values(new.id,new.name) on conflict(customer_id) do nothing;
  insert into public.aam_coin_balances(customer_id,balance_coins,free_coins,purchased_coins)
  values(new.id,10,10,0) on conflict(customer_id) do nothing;
  insert into public.aam_coin_transactions(customer_id,reference,transaction_type,amount_coins,description)
  values(new.id,'signup:'||new.id::text,'admin_adjustment',10,'10 free signup coins')
  on conflict(reference) do nothing;
  return new;
end;
$$;
revoke all on function public.aam_social_initialize_customer() from public,anon,authenticated;
grant execute on function public.aam_social_initialize_customer() to service_role;
commit;
