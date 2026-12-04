import { randomUUID } from 'node:crypto';
import { siteOrigin } from './_site-origin.mjs';
const json=(statusCode,body)=>({statusCode,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'},body:JSON.stringify(body)});
async function db(path,options={}){const u=process.env.SUPABASE_URL,k=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!u||!k)throw new Error('Subscription payment service is not configured.');const r=await fetch(`${u}/rest/v1/${path}`,{...options,headers:{apikey:k,...(k.startsWith('sb_secret_')?{}:{Authorization:`Bearer ${k}`}),'Content-Type':'application/json',...(options.headers||{})},signal:AbortSignal.timeout(12000)});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.message||d.error||'Subscription database request failed.');return d;}
async function rpc(name,args){return db(`rpc/${name}`,{method:'POST',body:JSON.stringify(args)});}
export async function handler(event){
 if(event.httpMethod!=='POST')return json(405,{error:'Method not allowed.'});
 const secret=process.env.PAYSTACK_SECRET_KEY;if(!secret||!secret.startsWith('sk_live_'))return json(503,{error:'Live Paystack subscription payments are not configured.'});
 let reference='';
 try{
  const b=JSON.parse(event.body||'{}'),token=String(b.token||''),email=String(b.email||'').trim().toLowerCase(),days=Number(b.days);
  if(!/^[0-9a-f-]{36}$/i.test(token))return json(401,{error:'Your restricted subscription session has expired. Log in again.'});
  if(!Number.isInteger(days)||days<1||days>14)return json(400,{error:'Choose a subscription duration from 1 to 14 days.'});
  if(!/^\S+@\S+\.\S+$/.test(email))return json(400,{error:'Enter a valid Paystack receipt email.'});
  const origin=siteOrigin();
  reference=`aamsub${Date.now()}${randomUUID().replace(/-/g,'').slice(0,18)}`;
  const payment=await rpc('aam_subscription_payment_create',{p_token:token,p_reference:reference,p_days:days,p_email:email});
  const amountKobo=Number(payment.amount_kobo),feeKobo=Number(payment.fee_kobo),totalKobo=Number(payment.total_kobo);
  if(amountKobo!==days*10000||feeKobo!==5000||totalKobo!==amountKobo+feeKobo)throw new Error('Subscription price validation failed.');
  const callback=`${origin}/subscription-payment-return.html?reference=${encodeURIComponent(reference)}`;
  const response=await fetch('https://api.paystack.co/transaction/initialize',{method:'POST',headers:{Authorization:`Bearer ${secret}`,'Content-Type':'application/json'},body:JSON.stringify({email,amount:String(totalKobo),currency:'NGN',reference,channels:['bank_transfer','card'],callback_url:callback,metadata:{customer_id:payment.customer_id,product:'All Ads Manager Daily Subscription',subscription_reference:reference,days,subscription_amount_kobo:amountKobo,transaction_fee_kobo:feeKobo}}),signal:AbortSignal.timeout(15000)});
  const result=await response.json().catch(()=>({}));
  if(!response.ok||!result.status||!result.data?.authorization_url){await rpc('aam_subscription_payment_mark_failed',{p_reference:reference,p_status:'initialization_failed'});return json(502,{error:result.message||'Paystack could not start the subscription payment.'});}
  return json(200,{authorization_url:result.data.authorization_url,reference,days,subscription_ngn:amountKobo/100,fee_ngn:feeKobo/100,total_payable_ngn:totalKobo/100});
 }catch(e){const m=String(e.message||'Could not start subscription payment.');if(m.includes('SUBSCRIPTION_SESSION_EXPIRED'))return json(401,{error:'Your subscription session has expired. Log in again.'});if(m.includes('SUBSCRIPTION_NOT_REQUIRED'))return json(409,{error:'Your account is already active. Please log in.'});if(m.includes('WEEKLY_SUBSCRIPTIONS_RETIRED'))return json(410,{error:'The old weekly subscription route is retired.'});console.error('Daily subscription initialization:',m);return json(500,{error:m,reference:reference||undefined});}
}
