-- Allow Music Promotion campaigns to upload and preview audio tracks.
-- This migration is committed to the feature branch only; it is not applied to Supabase.
begin;

alter table public.aam_social_promotions
  add column if not exists media_type text not null default 'image';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.aam_social_promotions'::regclass
      and conname='aam_social_promotions_media_type_check'
  ) then
    alter table public.aam_social_promotions
      add constraint aam_social_promotions_media_type_check
      check (media_type in ('image','audio'));
  end if;
end
$$;

drop function if exists public.aam_social_promotion_create(uuid,text,text,text,text,text,integer);

create or replace function public.aam_social_promotion_create(
  p_token uuid,
  promotion_type text,
  p_title text,
  p_description text,
  p_media_path text,
  p_media_type text,
  p_destination_url text,
  p_requested_days integer
) returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_customer uuid;
  v_id uuid;
  v_type text;
  v_title text;
  v_description text;
  v_path text;
  v_media_type text;
begin
  select customer_id into v_customer
  from public.customer_sessions
  where token=p_token and expires_at>now();
  if v_customer is null then raise exception 'Session expired'; end if;

  if not exists(
    select 1 from public.aam_social_profiles
    where customer_id=v_customer and adult_confirmed_at is not null
  ) then
    raise exception 'Confirm that you are 18 or older to continue';
  end if;

  v_type=lower(trim(coalesce(promotion_type,'')));
  if v_type not in ('viral_profile','viral_video','photo','relationship','business','music','follower_growth') then
    raise exception 'Choose a valid Manager Promotion type';
  end if;

  v_title=trim(coalesce(p_title,''));
  v_description=trim(coalesce(p_description,''));
  v_path=trim(coalesce(p_media_path,''));
  v_media_type=lower(trim(coalesce(p_media_type,'image')));

  if char_length(v_title) not between 3 and 100 then
    raise exception 'Enter an advert title between 3 and 100 characters';
  end if;
  if char_length(v_description) not between 5 and 2000 then
    raise exception 'Enter an advert description';
  end if;
  if v_path not like 'promotions/'||v_customer::text||'/%' or position('..' in v_path)>0 then
    raise exception 'Upload the promotion media using the secure upload control';
  end if;
  if v_media_type not in ('image','audio') then
    raise exception 'Choose a supported promotion media type';
  end if;
  if (v_type='music' and v_media_type<>'audio') or (v_type<>'music' and v_media_type<>'image') then
    raise exception 'Music Promotion requires audio; other promotion types require a picture';
  end if;
  if v_media_type='audio' and v_path !~* '\\.(mp3|m4a|aac|wav|ogg|webm)$' then
    raise exception 'Upload a supported music audio file';
  end if;
  if v_media_type='image' and v_path !~* '\\.(jpg|jpeg|png|webp)$' then
    raise exception 'Upload a supported promotion picture';
  end if;
  if coalesce(p_requested_days,0) not between 1 and 90 then
    raise exception 'Choose a duration from 1 to 90 days';
  end if;

  insert into public.aam_social_promotions(
    customer_id,promotion_type,title,description,media_path,media_type,destination_url,requested_days
  )
  values(
    v_customer,v_type,v_title,v_description,v_path,v_media_type,
    nullif(trim(coalesce(p_destination_url,'')),''),p_requested_days
  )
  returning id into v_id;

  return jsonb_build_object(
    'created',true,'promotion_id',v_id,'status','pending_review',
    'message','Your promotion brief was submitted for review. No coins have been deducted.'
  );
end;
$$;

revoke all on function public.aam_social_promotion_create(uuid,text,text,text,text,text,text,integer)
  from public,anon,authenticated;
grant execute on function public.aam_social_promotion_create(uuid,text,text,text,text,text,text,integer)
  to service_role;

commit;
