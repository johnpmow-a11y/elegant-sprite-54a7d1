-- Give every customer a phone-shaped numeric profile ID without changing the actual phone number.
-- Old numeric IDs remain searchable as legacy aliases.
begin;
alter table public.aam_social_profiles
  add column if not exists legacy_public_profile_id bigint;

-- Remove any old default before retiring its generator.
alter table public.aam_social_profiles alter column public_profile_id drop default;

-- Retire the older optional manual 10-digit TEXT-ID trigger/constraint if it was used.
drop trigger if exists aam_social_profiles_public_profile_id_trg on public.aam_social_profiles;
drop function if exists public.aam_social_set_public_profile_id();
drop function if exists public.aam_generate_public_profile_id();
alter table public.aam_social_profiles
  drop constraint if exists aam_social_profiles_public_profile_id_format_chk;

update public.aam_social_profiles
set legacy_public_profile_id=public_profile_id::text::bigint
where legacy_public_profile_id is null and public_profile_id is not null
  and public_profile_id::text ~ '^[0-9]+$';

alter table public.aam_social_profiles
  alter column public_profile_id type text using public_profile_id::text;

with numbered as (
  select customer_id,row_number() over(order by created_at nulls first,customer_id)::bigint as n
  from public.aam_social_profiles
)
update public.aam_social_profiles p
set public_profile_id='0803'||lpad(numbered.n::text,7,'0')
from numbered
where numbered.customer_id=p.customer_id;

create sequence if not exists public.aam_social_public_profile_id_seq start with 1;
select setval('public.aam_social_public_profile_id_seq',greatest(1,(select count(*)+1 from public.aam_social_profiles)),false);

create or replace function public.aam_generate_phone_style_profile_id()
returns text language sql volatile security definer set search_path=''
as $$
  select '0803'||lpad(nextval('public.aam_social_public_profile_id_seq')::text,7,'0');
$$;
revoke all on function public.aam_generate_phone_style_profile_id() from public,anon,authenticated;
grant execute on function public.aam_generate_phone_style_profile_id() to service_role;

alter table public.aam_social_profiles
  alter column public_profile_id set default public.aam_generate_phone_style_profile_id();
drop index if exists public.aam_social_profiles_public_profile_id_uidx;
create unique index aam_social_profiles_public_profile_id_uidx on public.aam_social_profiles(public_profile_id);
create unique index if not exists aam_social_profiles_legacy_public_profile_id_uidx
  on public.aam_social_profiles(legacy_public_profile_id) where legacy_public_profile_id is not null;
commit;
