-- Store in-app likes and comments for free PeerTube discovery-feed videos.
begin;
create table if not exists public.aam_social_external_video_likes(
 customer_id uuid not null references public.customers(id) on delete cascade,
 video_id text not null check(video_id ~ '^peertube:[A-Za-z0-9_-]{1,100}$'),
 created_at timestamptz not null default now(),
 primary key(customer_id,video_id)
);
create table if not exists public.aam_social_external_video_comments(
 id uuid primary key default gen_random_uuid(),
 customer_id uuid not null references public.customers(id) on delete cascade,
 video_id text not null check(video_id ~ '^peertube:[A-Za-z0-9_-]{1,100}$'),
 body text not null check(length(trim(body)) between 1 and 500),
 created_at timestamptz not null default now()
);
create index if not exists aam_social_external_video_comments_video_idx
 on public.aam_social_external_video_comments(video_id,created_at desc);
create index if not exists aam_social_external_video_comments_customer_idx
 on public.aam_social_external_video_comments(customer_id,created_at desc);
alter table public.aam_social_external_video_likes enable row level security;
alter table public.aam_social_external_video_comments enable row level security;
revoke all on public.aam_social_external_video_likes from public,anon,authenticated;
revoke all on public.aam_social_external_video_comments from public,anon,authenticated;
grant select,insert,delete on public.aam_social_external_video_likes to service_role;
grant select,insert on public.aam_social_external_video_comments to service_role;
create or replace function public.bt_social_external_video_interactions_get(p_customer_id uuid,p_video_id text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_result jsonb;
begin
 if p_video_id !~ '^peertube:[A-Za-z0-9_-]{1,100}$' then raise exception 'Invalid video reference';end if;
 select jsonb_build_object(
  'video_id',p_video_id,
  'liked',exists(select 1 from public.aam_social_external_video_likes l where l.customer_id=p_customer_id and l.video_id=p_video_id),
  'like_count',(select count(*) from public.aam_social_external_video_likes l where l.video_id=p_video_id),
  'comment_count',(select count(*) from public.aam_social_external_video_comments c where c.video_id=p_video_id),
  'comments',coalesce((
    select jsonb_agg(jsonb_build_object('id',x.id,'customer_id',x.customer_id,'body',x.body,'created_at',x.created_at,'display_name',coalesce(sp.display_name,cu.name,'Member')) order by x.created_at asc)
    from (select c.id,c.customer_id,c.body,c.created_at from public.aam_social_external_video_comments c where c.video_id=p_video_id order by c.created_at desc limit 30) x
    left join public.aam_social_profiles sp on sp.customer_id=x.customer_id
    left join public.customers cu on cu.id=x.customer_id
  ),'[]'::jsonb)
 ) into v_result;
 return v_result;
end;
$$;

create or replace function public.bt_social_external_video_toggle_like(p_customer_id uuid,p_video_id text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_deleted boolean:=false;v_count bigint;
begin
 if p_video_id !~ '^peertube:[A-Za-z0-9_-]{1,100}$' then raise exception 'Invalid video reference';end if;
 delete from public.aam_social_external_video_likes where customer_id=p_customer_id and video_id=p_video_id returning true into v_deleted;
 if not coalesce(v_deleted,false) then
  insert into public.aam_social_external_video_likes(customer_id,video_id) values(p_customer_id,p_video_id) on conflict(customer_id,video_id) do nothing;
 end if;
 select count(*) into v_count from public.aam_social_external_video_likes where video_id=p_video_id;
 return jsonb_build_object('ok',true,'liked',not coalesce(v_deleted,false),'like_count',v_count);
end;
$$;

create or replace function public.bt_social_external_video_add_comment(p_customer_id uuid,p_video_id text,p_body text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_comment public.aam_social_external_video_comments%rowtype;v_name text;v_count bigint;
begin
 if p_video_id !~ '^peertube:[A-Za-z0-9_-]{1,100}$' then raise exception 'Invalid video reference';end if;
 if length(trim(coalesce(p_body,''))) not between 1 and 500 then raise exception 'Write a comment of up to 500 characters';end if;
 insert into public.aam_social_external_video_comments(customer_id,video_id,body) values(p_customer_id,p_video_id,trim(p_body)) returning * into v_comment;
 select coalesce(sp.display_name,cu.name) into v_name from public.customers cu left join public.aam_social_profiles sp on sp.customer_id=cu.id where cu.id=p_customer_id;
 select count(*) into v_count from public.aam_social_external_video_comments where video_id=p_video_id;
 return jsonb_build_object('ok',true,'comment',jsonb_build_object('id',v_comment.id,'customer_id',v_comment.customer_id,'video_id',v_comment.video_id,'body',v_comment.body,'created_at',v_comment.created_at,'display_name',coalesce(v_name,'Member')),'comment_count',v_count);
end;
$$;

revoke all on function public.bt_social_external_video_interactions_get(uuid,text) from public,anon,authenticated;
revoke all on function public.bt_social_external_video_toggle_like(uuid,text) from public,anon,authenticated;
revoke all on function public.bt_social_external_video_add_comment(uuid,text,text) from public,anon,authenticated;
grant execute on function public.bt_social_external_video_interactions_get(uuid,text) to service_role;
grant execute on function public.bt_social_external_video_toggle_like(uuid,text) to service_role;
grant execute on function public.bt_social_external_video_add_comment(uuid,text,text) to service_role;
commit;
