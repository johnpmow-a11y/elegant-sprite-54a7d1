-- Separate free text-to-voice chat feature. It does not call the paid
-- voice-conversion send RPC and does not deduct Money Coins.
begin;
create table if not exists public.aam_text_to_voice_jobs (
 id uuid primary key default gen_random_uuid(),
 customer_id uuid not null references public.customers(id) on delete cascade,
 conversation_id uuid not null references public.aam_chat_conversations(id) on delete cascade,
 provider_job_id text not null unique,
 voice_id text not null,
 text_content text not null check(length(trim(text_content)) between 1 and 1200),
 status text not null default 'processing' check(status in ('processing','ready','failed','cancelled','sent')),
 audio_path text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists aam_text_to_voice_jobs_customer_idx
 on public.aam_text_to_voice_jobs(customer_id,created_at desc);
alter table public.aam_text_to_voice_jobs enable row level security;
revoke all on public.aam_text_to_voice_jobs from public,anon,authenticated;

create or replace function public.aam_text_to_voice_create_job(
 p_token uuid,p_conversation uuid,p_provider_job_id text,p_voice_id text,p_text text
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_customer uuid;v_id uuid;
begin
 select customer_id into v_customer from public.customer_sessions where token=p_token and expires_at>now();
 if v_customer is null then raise exception 'CUSTOMER_SESSION_EXPIRED'; end if;
 if not exists(select 1 from public.aam_social_profiles where customer_id=v_customer and adult_confirmed_at is not null) then raise exception 'ADULT_CONFIRMATION_REQUIRED'; end if;
 if not exists(select 1 from public.aam_chat_participants where conversation_id=p_conversation and customer_id=v_customer) then raise exception 'CHAT_NOT_FOUND'; end if;
 if exists(select 1 from public.aam_chat_conversations where id=p_conversation and conversation_type='group') and not exists(select 1 from public.aam_chat_group_members where conversation_id=p_conversation and customer_id=v_customer) then raise exception 'CHAT_GROUP_MEMBERSHIP_REQUIRED'; end if;
 if p_text is null or length(trim(p_text)) not between 1 and 1200 then raise exception 'TEXT_MUST_BE_1_TO_1200_CHARACTERS'; end if;
 if p_provider_job_id is null or length(p_provider_job_id)>200 or p_voice_id is null or length(p_voice_id)>120 then raise exception 'INVALID_TEXT_TO_VOICE_JOB'; end if;
 insert into public.aam_text_to_voice_jobs(customer_id,conversation_id,provider_job_id,voice_id,text_content)
 values(v_customer,p_conversation,p_provider_job_id,p_voice_id,trim(p_text)) returning id into v_id;
 return jsonb_build_object('job_id',v_id,'status','processing');
end;
$function$;

create or replace function public.aam_text_to_voice_save_audio(p_token uuid,p_job_id uuid,p_audio_path text)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_customer uuid;
begin
 select customer_id into v_customer from public.customer_sessions where token=p_token and expires_at>now();
 if v_customer is null then raise exception 'CUSTOMER_SESSION_EXPIRED'; end if;
 update public.aam_text_to_voice_jobs
 set audio_path=p_audio_path,status='ready',updated_at=now()
 where id=p_job_id and customer_id=v_customer and status='processing'
   and p_audio_path like 'voice/'||v_customer::text||'/text-to-voice/%';
 if not found then raise exception 'TEXT_TO_VOICE_JOB_NOT_AVAILABLE'; end if;
 return jsonb_build_object('job_id',p_job_id,'status','ready');
end;
$function$;

create or replace function public.aam_text_to_voice_mark_failed(p_token uuid,p_job_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_customer uuid;
begin
 select customer_id into v_customer from public.customer_sessions where token=p_token and expires_at>now();
 if v_customer is null then raise exception 'CUSTOMER_SESSION_EXPIRED'; end if;
 update public.aam_text_to_voice_jobs set status='failed',updated_at=now()
 where id=p_job_id and customer_id=v_customer and status='processing';
 return jsonb_build_object('job_id',p_job_id,'status','failed');
end;
$function$;

create or replace function public.aam_text_to_voice_cancel(p_token uuid,p_job_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_customer uuid;v_status text;
begin
 select customer_id into v_customer from public.customer_sessions where token=p_token and expires_at>now();
 if v_customer is null then raise exception 'CUSTOMER_SESSION_EXPIRED'; end if;
 update public.aam_text_to_voice_jobs set status='cancelled',updated_at=now()
 where id=p_job_id and customer_id=v_customer and status in ('processing','ready')
 returning status into v_status;
 if v_status is null then select status into v_status from public.aam_text_to_voice_jobs where id=p_job_id and customer_id=v_customer; end if;
 if v_status is null then raise exception 'TEXT_TO_VOICE_JOB_NOT_FOUND'; end if;
 return jsonb_build_object('job_id',p_job_id,'status',v_status,'cancelled',v_status='cancelled');
end;
$function$;

create or replace function public.aam_text_to_voice_send(p_token uuid,p_job_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_customer uuid;v_job public.aam_text_to_voice_jobs;v_result jsonb;
begin
 select customer_id into v_customer from public.customer_sessions where token=p_token and expires_at>now();
 if v_customer is null then raise exception 'CUSTOMER_SESSION_EXPIRED'; end if;
 select * into v_job from public.aam_text_to_voice_jobs where id=p_job_id and customer_id=v_customer for update;
 if v_job.id is null then raise exception 'TEXT_TO_VOICE_JOB_NOT_FOUND'; end if;
 if v_job.status='sent' then raise exception 'TEXT_TO_VOICE_ALREADY_SENT'; end if;
 if v_job.status<>'ready' or v_job.audio_path is null then raise exception 'TEXT_TO_VOICE_PREVIEW_NOT_READY'; end if;
 v_result := public.aam_chat_send(p_token,v_job.conversation_id,'','voice',v_job.audio_path,null);
 update public.aam_text_to_voice_jobs set status='sent',updated_at=now() where id=v_job.id;
 return v_result || jsonb_build_object('status','sent','job_id',v_job.id);
end;
$function$;

revoke all on function public.aam_text_to_voice_create_job(uuid,uuid,text,text,text) from public,anon,authenticated;
revoke all on function public.aam_text_to_voice_save_audio(uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.aam_text_to_voice_mark_failed(uuid,uuid) from public,anon,authenticated;
revoke all on function public.aam_text_to_voice_cancel(uuid,uuid) from public,anon,authenticated;
revoke all on function public.aam_text_to_voice_send(uuid,uuid) from public,anon,authenticated;
grant execute on function public.aam_text_to_voice_create_job(uuid,uuid,text,text,text) to service_role;
grant execute on function public.aam_text_to_voice_save_audio(uuid,uuid,text) to service_role;
grant execute on function public.aam_text_to_voice_mark_failed(uuid,uuid) to service_role;
grant execute on function public.aam_text_to_voice_cancel(uuid,uuid) to service_role;
grant execute on function public.aam_text_to_voice_send(uuid,uuid) to service_role;
commit;
