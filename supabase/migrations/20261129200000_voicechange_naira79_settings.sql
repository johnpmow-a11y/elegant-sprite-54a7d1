begin;
alter table public.aam_social_preferences add column if not exists voice_changer_enabled boolean not null default false;
alter table public.aam_social_preferences add column if not exists voice_changer_gender text not null default 'female' check(voice_changer_gender in('male','female'));
alter table public.aam_social_preferences add column if not exists voice_changer_voice_id text;
alter table public.aam_social_preferences add column if not exists voice_changer_voice_label text;
create or replace function public.bt_voicechange_send(p_token uuid,p_job_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare v_customer uuid;v_job public.aam_voicechange_jobs;v_balance bigint;v_message uuid;v_other uuid;v_reference text;
begin
 select customer_id into v_customer from public.customer_sessions where token=p_token and expires_at>now();
 if v_customer is null then raise exception 'CUSTOMER_SESSION_EXPIRED';end if;
 select * into v_job from public.aam_voicechange_jobs where id=p_job_id and customer_id=v_customer for update;
 if not found or v_job.status<>'ready' or v_job.converted_path is null then raise exception 'VOICE_CONVERSION_NOT_READY';end if;
 if not exists(select 1 from public.aam_chat_participants where conversation_id=v_job.conversation_id and customer_id=v_customer) then raise exception 'CONVERSATION_NOT_FOUND';end if;
 v_reference:='voicechange:'||v_job.id::text;
 if exists(select 1 from public.wallet_transactions where reference=v_reference) then raise exception 'VOICE_NOTE_ALREADY_SENT';end if;
 select balance_kobo into v_balance from public.wallet_balances where customer_id=v_customer for update;
 if coalesce(v_balance,0)<7900 then raise exception 'INSUFFICIENT_WALLET_BALANCE';end if;
 update public.wallet_balances set balance_kobo=balance_kobo-7900,updated_at=now() where customer_id=v_customer;
 insert into public.wallet_transactions(customer_id,reference,amount_kobo,transaction_type,description)
 values(v_customer,v_reference,-7900,'debit','Voice note conversion') on conflict(reference) do nothing;
 insert into public.aam_chat_messages(conversation_id,sender_id,message_type,body,media_path)
 values(v_job.conversation_id,v_customer,'voice','Voice note',v_job.converted_path) returning id into v_message;
 update public.aam_voicechange_jobs set status='sent',updated_at=now() where id=v_job.id;
 update public.aam_chat_conversations set updated_at=now() where id=v_job.conversation_id;
 select customer_id into v_other from public.aam_chat_participants where conversation_id=v_job.conversation_id and customer_id<>v_customer limit 1;
 if v_other is not null then insert into public.aam_social_notifications(recipient_id,actor_id,event_type,title,body,message_id) values(v_other,v_customer,'message','New message','You received a voice note.',v_message);end if;
 return jsonb_build_object('ok',true,'message_id',v_message,'amount_charged_naira',79);
end;$f$;
revoke all on function public.bt_voicechange_send(uuid,uuid) from public,anon,authenticated;
grant execute on function public.bt_voicechange_send(uuid,uuid) to service_role;
commit;

-- Administrator voice notes use the same 14 provider voices without a customer wallet debit.
create table if not exists public.aam_admin_voicechange_jobs(
 id uuid primary key default gen_random_uuid(),admin_token uuid not null,customer_id uuid not null references public.customers(id) on delete cascade,
 provider_job_id text not null unique,voice_id text not null,source_path text not null,converted_path text,
 status text not null default 'processing' check(status in('processing','ready','failed','sent')),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create index if not exists aam_admin_voicechange_jobs_admin_idx on public.aam_admin_voicechange_jobs(admin_token,created_at desc);
alter table public.aam_admin_voicechange_jobs enable row level security;
revoke all on public.aam_admin_voicechange_jobs from public,anon,authenticated;
grant all on public.aam_admin_voicechange_jobs to service_role;
update storage.buckets set allowed_mime_types=array['video/mp4','video/quicktime','video/webm','image/jpeg','image/png','image/webp','audio/webm','audio/mp4','audio/mpeg','audio/wav','audio/x-wav','audio/ogg','audio/flac']::text[] where id='ads-manager-private';

create or replace function public.bt_admin_voicechange_send(p_admin_token uuid,p_job_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare v_job public.aam_admin_voicechange_jobs;v_message uuid;
begin
 if not exists(select 1 from public.admin_sessions where token=p_admin_token and expires_at>now()) then raise exception 'ADMIN_SESSION_EXPIRED';end if;
 select * into v_job from public.aam_admin_voicechange_jobs where id=p_job_id and admin_token=p_admin_token for update;
 if not found or v_job.status<>'ready' or v_job.converted_path is null then raise exception 'VOICE_NOTE_NOT_READY_OR_ALREADY_SENT';end if;
 insert into public.ads_manager_private_media_messages(customer_id,message,media_path)
 values(v_job.customer_id,'Voice note',v_job.converted_path) returning id into v_message;
 update public.aam_admin_voicechange_jobs set status='sent',updated_at=now() where id=v_job.id;
 return jsonb_build_object('ok',true,'message_id',v_message,'customer_charged',false);
end;$f$;
revoke all on function public.bt_admin_voicechange_send(uuid,uuid) from public,anon,authenticated;
grant execute on function public.bt_admin_voicechange_send(uuid,uuid) to service_role;
