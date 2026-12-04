const json=(statusCode,body)=>({statusCode,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'},body:JSON.stringify(body)});
async function db(path,options={}){const u=process.env.SUPABASE_URL,k=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!u||!k)throw new Error('Subscription verification is not configured.');const r=await fetch(`${u}/rest/v1/${path}`,{...options,headers:{apikey:k,...(k.startsWith('sb_secret_')?{}:{Authorization:`Bearer ${k}`}),'Content-Type':'application/json',...(options.headers||{})},signal:AbortSignal.timeout(12000)});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.message||d.error||'Subscription verification database request failed.');return d;}
async function rpc(name,args){return db(`rpc/${name}`,{method:'POST',body:JSON.stringify(args)});}
export async function handler(event){
 if(event.httpMethod!=='GET')return json(405,{error:'Method not allowed.'});
 const secret=process.env.PAYSTACK_SECRET_KEY;if(!secret||!secret.startsWith('sk_live_'))return json(503,{error:'Live Paystack verification is not configured.'});
 const q=event.queryStringParameters||{},reference=String(q.reference||''),token=String(q.token||'');
 if(!/^aamsub[0-9]{13}[a-f0-9]{18}$/i.test(reference)||!/^[0-9a-f-]{36}$/i.test(token))return json(400,{error:'Missing subscription payment reference or session.'});
 try{
  const rows=await db(`aam_subscription_payments?select=customer_id,days,amount_kobo,fee_kobo,status&reference=eq.${encodeURIComponent(reference)}&limit=1`);
  if(!rows.length)return json(404,{error:'Subscription payment not found.'});
  const row=rows[0];
  if(row.status==='paid')return json(200,{status:'success',days:row.days,message:'Your subscription payment is confirmed and your account access has been extended.'});
  const sessions=await db(`bt_subscription_sessions?select=customer_id&token=eq.${encodeURIComponent(token)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&limit=1`);
  if(!sessions.length||String(sessions[0].customer_id)!==String(row.customer_id))return json(401,{error:'Your restricted subscription session has expired. Log in again.'});
  const response=await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,{headers:{Authorization:`Bearer ${secret}`},signal:AbortSignal.timeout(12000)});
  const payload=await response.json().catch(()=>({})),tx=payload.data;
  if(!response.ok||!payload.status||tx?.status!=='success')return json(200,{status:'pending',message:'Paystack has not confirmed this payment yet. Do not pay again.'});
  if(Number(tx.amount)!==Number(row.amount_kobo)+Number(row.fee_kobo)||String(tx.currency||'').toUpperCase()!=='NGN'||String(tx.reference||'')!==reference||String(tx.metadata?.customer_id||'')!==String(row.customer_id)||String(tx.metadata?.product||'')!=='All Ads Manager Daily Subscription'||String(tx.metadata?.subscription_reference||'')!==reference||Number(tx.metadata?.days)!==Number(row.days)||Number(tx.metadata?.subscription_amount_kobo)!==Number(row.amount_kobo)||Number(tx.metadata?.transaction_fee_kobo)!==Number(row.fee_kobo))return json(400,{error:'Paystack amount, fee, currency or subscription details do not match.'});
  const activated=await rpc('aam_subscription_payment_activate',{p_reference:reference,p_transaction_id:String(tx.id),p_amount_kobo:Number(tx.amount),p_currency:String(tx.currency||''),p_metadata_customer_id:String(tx.metadata.customer_id),p_metadata_days:Number(tx.metadata.days),p_metadata_fee_kobo:Number(tx.metadata.transaction_fee_kobo),p_metadata_product:String(tx.metadata.product)});
  return json(200,{status:'success',days:row.days,expires_at:activated.expires_at||null,message:'Payment confirmed. Your account subscription has been activated. Please log in again.'});
 }catch(e){console.error('Daily subscription verification:',e.message);return json(500,{error:e.message||'Could not verify the subscription payment.'});}
}
