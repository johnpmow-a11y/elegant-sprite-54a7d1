begin;
-- Voice Changer customer send price: 800 purchased Money Coins.
-- Free signup/reward coins cannot be used. Charge only on explicit manual send.
-- This restores the coin-wallet billing model from 20261129160000 after the
-- later incorrect Naira-wallet migrations; admin send remains customer-free.
create or replace function public.bt_voicechange_send(p_token uuid,p_job_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare v_customer uuid;v_job public.aam_voicechange_jobs;v_balance bigint;v_message uuid;v_other uuid;
begin
 select customer_id into v_customer from public.customer_sessions where token=p_token and expires_at>now();
 if v_customer is null then raise exception 'CUSTOMER_SESSION_EXPIRED';end if;
 select * into v_job from public.aam_voicechange_jobs where id=p_job_id and customer_id=v_customer for update;
 if not found or v_job.status<>'ready' or v_job.converted_path is null then raise exception 'VOICE_CONVERSION_NOT_READY';end if;
 if not exists(select 1 from public.aam_chat_participants where conversation_id=v_job.conversation_id and customer_id=v_customer) then raise exception 'CONVERSATION_NOT_FOUND';end if;
 select purchased_coins into v_balance from public.aam_coin_balances where customer_id=v_customer for update;
 if coalesce(v_balance,0)<800 then raise exception 'INSUFFICIENT_MONEY_COINS';end if;
 update public.aam_coin_balances set purchased_coins=purchased_coins-800,balance_coins=balance_coins-800,updated_at=now() where customer_id=v_customer;
 insert into public.aam_coin_transactions(customer_id,reference,transaction_type,amount_coins,description)
 values(v_customer,'voicechange:'||v_job.id::text,'voicechange_purchase',-800,'Voice Changer converted voice note (800 Money Coins)') on conflict(reference) do nothing;
 insert into public.aam_chat_messages(conversation_id,sender_id,message_type,body,media_path)
 values(v_job.conversation_id,v_customer,'voice','Voice Changer',v_job.converted_path) returning id into v_message;
 update public.aam_voicechange_jobs set status='sent',updated_at=now() where id=v_job.id;
 update public.aam_chat_conversations set updated_at=now() where id=v_job.conversation_id;
 select customer_id into v_other from public.aam_chat_participants where conversation_id=v_job.conversation_id and customer_id<>v_customer limit 1;
 if v_other is not null then
   insert into public.aam_social_notifications(recipient_id,actor_id,event_type,title,body,message_id)
   values(v_other,v_customer,'message','New message','You received a converted voice note.',v_message);
 end if;
 return jsonb_build_object('ok',true,'message_id',v_message,'coins_charged',800);
end;$f$;
revoke all on function public.bt_voicechange_send(uuid,uuid) from public,anon,authenticated;
grant execute on function public.bt_voicechange_send(uuid,uuid) to service_role;
commit;
