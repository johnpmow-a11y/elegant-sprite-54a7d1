import { randomBytes, createHash, scryptSync, timingSafeEqual } from 'node:crypto';
import nodemailer from 'nodemailer';

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  body: JSON.stringify(body)
});
const sha = value => createHash('sha256').update(String(value)).digest('hex');
const clean = (v, max=500) => String(v ?? '').trim().slice(0, max);
const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const pinOk = v => /^\d{8}$/.test(v);
const carriers = {
  nsl: { prefix: 'NSL', name: 'National Way Logistics' },
  dhl: { prefix: 'DHL', name: 'DHL Delivery' },
  fedex: { prefix: 'FDX', name: 'FedEx Delivery' }
};
const statuses = ['Shipment Registered', 'At Warehouse', 'In Transit', 'Out for Delivery', 'Delivered', 'On Hold'];

function credentials() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Shipping database is not configured on the server. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Netlify environment variables, then redeploy.');
  return { url: url.replace(/\/$/, ''), key };
}
async function db(path, options={}) {
  const {url,key} = credentials();
  const r = await fetch(`${url}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: key,
      ...(key.startsWith('sb_secret_') ? {} : { Authorization: `Bearer ${key}` }),
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  const raw = await r.text();
  let data = [];
  try { data = raw ? JSON.parse(raw) : []; } catch {}
  if (!r.ok) {
    const e = new Error(data.message || 'Shipping database request failed.');
    e.status = r.status;
    throw e;
  }
  return data;
}
// Tracking numbers are generated server-side and are never editable by customers or managers.
function newTracking(carrier) {
  const prefix = carriers[carrier].prefix;
  return `${prefix}-${new Date().getUTCFullYear()}-${randomBytes(4).toString('hex').toUpperCase()}`;
}
function pinHash(pin, salt) {
  return scryptSync(pin, salt, 64).toString('hex');
}
function safeEqual(a,b) {
  try {
    const x=Buffer.from(a,'hex'), y=Buffer.from(b,'hex');
    return x.length===y.length && timingSafeEqual(x,y);
  } catch { return false; }
}
async function sessionFor(token) {
  if (!/^[a-f0-9]{64}$/i.test(token)) return null;
  const rows = await db(`shipping_sessions?select=customer_id,expires_at&token_hash=eq.${sha(token)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&limit=1`);
  return rows[0] || null;
}
function shipmentPayload(b, customerId, carrier) {
  const sender_name=clean(b.sender_name,120), customer_name=clean(b.customer_name,120);
  const customer_email=clean(b.customer_email,254).toLowerCase();
  const customer_phone=clean(b.customer_phone,40);
  const description=clean(b.description,180) || 'Parcel / luggage';
  const origin_country=clean(b.origin_country,100), origin_state=clean(b.origin_state,100);
  const destination_country=clean(b.destination_country,100), destination=clean(b.destination,220);
  const expected_date=clean(b.expected_date,10), expected_time=clean(b.expected_time,5), customer_language=clean(b.customer_language,12)||'en', photo_data=clean(b.photo_data,500000);
  if (!sender_name || !customer_name || !emailOk(customer_email) || !customer_phone || !origin_country || !destination_country || !destination) {
    throw Object.assign(new Error('Complete the sender, customer, contact, origin and destination fields.'), {status:400});
  }
  if (expected_date && !/^\d{4}-\d{2}-\d{2}$/.test(expected_date)) throw Object.assign(new Error('Expected delivery date is invalid.'),{status:400});
  if (expected_time && !/^\d{2}:\d{2}$/.test(expected_time)) throw Object.assign(new Error('Expected delivery time is invalid.'),{status:400});
  if (photo_data && !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(photo_data)) throw Object.assign(new Error('Shipment picture must be a compressed JPEG image.'),{status:400});
  if (!['en','fr','es','ar','zh','hi'].includes(customer_language)) throw Object.assign(new Error('Choose a supported customer language.'),{status:400});
  return {
    customer_id: customerId, carrier, sender_name, customer_name, customer_email, customer_phone,
    description, origin_country, origin_state, destination_country, destination,
    amount: Math.max(0, Number(b.amount)||0), currency: clean(b.currency,3).toUpperCase() || 'USD',
    expected_date: expected_date || null, expected_time: expected_time || null, customer_language, photo_data
  };
}
async function createShipment(payload, carrier, siteOrigin='') {
  let tracking_code;
  for (let i=0;i<8;i++) {
    const candidate=newTracking(carrier);
    const exists=await db(`shipping_shipments?select=id&tracking_code=eq.${candidate}&limit=1`);
    if(!exists.length){tracking_code=candidate;break;}
  }
  if(!tracking_code)throw Object.assign(new Error('Could not generate a unique tracking code. Please try again.'),{status:500});
  const public_token=randomBytes(24).toString('hex');
  const now=new Date().toISOString();
  const history=[{status:'At Warehouse',location:'Warehouse',reason:'Shipment registered and awaiting dispatch',at:now}];
  const rows=await db('shipping_shipments',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify([{...payload,tracking_code,public_token,status:'At Warehouse',current_location:'Processing center',current_country:payload.origin_country,progress:0,vehicle_progress:0,history}])});
  const shipment=rows[0];
  return {shipment,tracking_url:`${String(siteOrigin||'').replace(/\/$/,'')}/shipment-track.html?carrier=${encodeURIComponent(carrier)}&track=${public_token}`};
}
function safeOrigin(value, fallback) {
  const configured=[process.env.URL,process.env.DEPLOY_PRIME_URL,process.env.SITE_URL,...String(process.env.SHIPPING_ALLOWED_ORIGINS||'').split(',')]
    .map(v=>String(v||'').trim()).filter(Boolean).map(v=>{try{return new URL(v).origin;}catch{return '';} }).filter(Boolean);
  const safeFallback=configured[0]||'';
  try {
    const candidate=new URL(String(value||fallback||safeFallback||''));
    if(!['https:','http:'].includes(candidate.protocol) || candidate.username || candidate.password) return safeFallback;
    if(configured.length && !configured.includes(candidate.origin)) return safeFallback;
    if(!configured.length && candidate.protocol!=='https:') return '';
    return candidate.origin;
  } catch { return safeFallback; }
}
export async function handler(event) {
  try {
    const method=event.httpMethod;
    const q=event.queryStringParameters||{};
    if (method==='GET') {
      const token=clean(q.track,160);
      // Public tracking must use the unguessable 192-bit per-shipment token.
      // Tracking codes are display identifiers only and are not lookup credentials.
      if (!/^[a-f0-9]{48}$/i.test(token)) return json(400,{error:'A valid private shipment tracking link is required.'});
      const rows=await db(`shipping_shipments?select=carrier,tracking_code,sender_name,customer_name,description,origin_country,origin_state,destination_country,destination,current_country,current_state,current_location,status,reason,expected_date,expected_time,progress,vehicle_progress,history,photo_data,customer_language,created_at,updated_at&public_token=eq.${encodeURIComponent(token)}&limit=1`);
      if(!rows.length)return json(404,{error:'Tracking code not found.'});
      return json(200,{shipment:rows[0]});
    }
    if(method!=='POST') return json(405,{error:'Method not allowed.'});
    const b=JSON.parse(event.body||'{}');
    const action=clean(b.action,40);
    if(action==='register'){
      const name=clean(b.name,120), email=clean(b.email,254).toLowerCase(), phone=clean(b.phone,40), pin=String(b.pin||'');
      if(!name || !emailOk(email) || !phone || !pinOk(pin)) return json(400,{error:'Enter your name, valid email, phone number and an eight-digit access code.'});
      const salt=randomBytes(16).toString('hex');
      const rows=await db('shipping_customers?select=id,name,email&on_conflict=email',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify([{name,email,phone,pin_salt:salt,pin_hash:pinHash(pin,salt)}])});
      const customer=rows[0];
      if(!customer) return json(500,{error:'Could not create your customer account.'});
      const token=randomBytes(32).toString('hex');
      await db('shipping_sessions',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify([{customer_id:customer.id,token_hash:sha(token),expires_at:new Date(Date.now()+30*86400000).toISOString()}])});
      return json(200,{ok:true,token,customer:{id:customer.id,name:customer.name,email:customer.email}});
    }
    if(action==='login'){
      const email=clean(b.email,254).toLowerCase(), pin=String(b.pin||'');
      if(!emailOk(email)||!pinOk(pin))return json(400,{error:'Enter your email and eight-digit access code.'});
      const attempts=await db(`shipping_login_attempts?select=failed_count,locked_until&email=eq.${encodeURIComponent(email)}&limit=1`);
      if(attempts[0]?.locked_until && new Date(attempts[0].locked_until).getTime()>Date.now()) return json(429,{error:'Too many unsuccessful attempts. Please try again in 15 minutes.'});
      const rows=await db(`shipping_customers?select=id,name,email,pin_salt,pin_hash&email=eq.${encodeURIComponent(email)}&limit=1`);
      const customer=rows[0];
      if(!customer || !safeEqual(pinHash(pin,customer.pin_salt),customer.pin_hash)) {
        const failed=(Number(attempts[0]?.failed_count)||0)+1;
        await db('shipping_login_attempts?on_conflict=email',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify([{email,failed_count:failed,locked_until:failed>=5?new Date(Date.now()+15*60*1000).toISOString():null,updated_at:new Date().toISOString()}])});
        return json(401,{error:'Email or access code is incorrect.'});
      }
      await db(`shipping_login_attempts?email=eq.${encodeURIComponent(email)}`,{method:'DELETE',headers:{Prefer:'return=minimal'}});
      const token=randomBytes(32).toString('hex');
      await db('shipping_sessions',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify([{customer_id:customer.id,token_hash:sha(token),expires_at:new Date(Date.now()+30*86400000).toISOString()}])});
      return json(200,{ok:true,token,customer:{id:customer.id,name:customer.name,email:customer.email}});
    }
    if(action==='logout'){
      const token=String(b.token||'');
      if(token) await db(`shipping_sessions?token_hash=eq.${sha(token)}`,{method:'DELETE',headers:{Prefer:'return=minimal'}});
      return json(200,{ok:true});
    }
    if(['manager_list','manager_update','manager_create','manager_shipment_update','manager_email_inbox','manager_email_messages','manager_email_reply'].includes(action)){
      const adminToken=String(b.admin_token||'');
      const adminRows=await db(`admin_sessions?select=token&token=eq.${encodeURIComponent(adminToken)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&limit=1`);
      if(!adminRows.length)return json(401,{error:'Manager session expired. Sign in to All Ads Manager again.'});
      const carrier=clean(b.carrier,12).toLowerCase();
      if(!carriers[carrier])return json(400,{error:'Choose a valid shipping service.'});
      if(action==='manager_email_inbox'){
        const threads=await db(`shipping_email_threads?select=*&carrier=eq.${carrier}&order=last_message_at.desc&limit=100`);
        const ids=threads.map(t=>t.shipment_id);
        const shipments=ids.length?await db(`shipping_shipments?select=id,tracking_code,customer_name,customer_email,public_token&id=in.(${ids.map(encodeURIComponent).join(',')})`):[];
        const byId=Object.fromEntries(shipments.map(x=>[x.id,x]));
        return json(200,{threads:threads.map(t=>({...t,shipment:byId[t.shipment_id]||null}))});
      }
      if(action==='manager_email_messages'){
        const threadId=clean(b.thread_id,64);
        const thread=(await db(`shipping_email_threads?select=id,shipment_id,carrier,customer_email,customer_name,subject&id=eq.${encodeURIComponent(threadId)}&carrier=eq.${carrier}&limit=1`))[0];
        if(!thread)return json(404,{error:'Email conversation not found.'});
        const messages=await db(`shipping_email_messages?select=id,direction,from_email,to_email,subject,body_text,received_at&thread_id=eq.${encodeURIComponent(thread.id)}&order=received_at.asc&limit=200`);
        return json(200,{thread,messages});
      }
      if(action==='manager_email_reply'){
        const threadId=clean(b.thread_id,64),body=clean(b.message,12000);
        if(!threadId||!body)return json(400,{error:'Write a reply before sending.'});
        const thread=(await db(`shipping_email_threads?select=*&id=eq.${encodeURIComponent(threadId)}&carrier=eq.${carrier}&limit=1`))[0];
        if(!thread)return json(404,{error:'Email conversation not found.'});
        const shipment=(await db(`shipping_shipments?select=tracking_code,public_token&id=eq.${encodeURIComponent(thread.shipment_id)}&carrier=eq.${carrier}&limit=1`))[0];
        if(!shipment)return json(404,{error:'Shipment not found.'});
        const user=process.env.GMAIL_USER,pass=process.env.GMAIL_APP_PASSWORD;
        if(!user||!pass)return json(503,{error:'Gmail sending is not configured.'});
        const subject=String(thread.subject||`${carriers[carrier].name} — ${shipment.tracking_code}`).replace(/^Re:\s*/i,'');
        const transporter=nodemailer.createTransport({service:'gmail',auth:{user,pass:String(pass).replace(/\s+/g,'')}});
        const sent=await transporter.sendMail({from:{name:carriers[carrier].name,address:user},to:thread.customer_email,subject:`Re: ${subject}`,text:body+`\n\nTracking: ${String(process.env.URL||'').replace(/\/$/,'')}/shipment-track.html?track=${encodeURIComponent(shipment.public_token)}`});
        const saved=await db('shipping_email_messages',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify([{thread_id:thread.id,shipment_id:thread.shipment_id,direction:'outbound',gmail_message_id:sent.messageId,from_email:user,to_email:thread.customer_email,subject:`Re: ${subject}`,body_text:body,received_at:new Date().toISOString()}])});
        await db(`shipping_email_threads?id=eq.${encodeURIComponent(thread.id)}`,{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({last_message_at:new Date().toISOString()})});
        return json(200,{ok:true,message:saved[0]||null});
      }
      if(action==='manager_list'){
        const rows=await db(`shipping_shipments?select=*&carrier=eq.${carrier}&order=created_at.desc`);
        return json(200,{shipments:rows});
      }
      if(action==='manager_shipment_update'){
        const id=clean(b.id,64);
        const current=(await db(`shipping_shipments?select=id,history,tracking_code,public_token&carrier=eq.${carrier}&id=eq.${encodeURIComponent(id)}&limit=1`))[0];
        if(!current)return json(404,{error:'Shipment not found for this delivery service.'});
        const location=clean(b.current_location,180),currentCountry=clean(b.current_country,100),currentState=clean(b.current_state,100);
        const status=clean(b.status,40),reason=clean(b.reason,500),expectedDate=clean(b.expected_date,10),expectedTime=clean(b.expected_time,5);
        const destinationCountry=clean(b.destination_country,100),destinationState=clean(b.destination_state,100);
        const vehicleType=clean(b.vehicle_type,16).toLowerCase();
        if(!location||!['Shipment Registered','At Warehouse','In Transit','Out for Delivery','Delivered','On Hold'].includes(status))return json(400,{error:'Enter a current location and a valid shipment status.'});
        if(!['car','airplane','ship'].includes(vehicleType))return json(400,{error:'Choose car, airplane or ship as the transport type.'});
        if(expectedDate&&!/^\\d{4}-\\d{2}-\\d{2}$/.test(expectedDate))return json(400,{error:'Expected delivery date is invalid.'});
        if(expectedTime&&!/^\\d{2}:\\d{2}$/.test(expectedTime))return json(400,{error:'Expected delivery time is invalid.'});
        let vehicleProgress=Math.max(6,Math.min(92,Number(b.vehicle_progress)||8));
        let progress=vehicleProgress;
        if(status==='Delivered'){progress=100;vehicleProgress=100;}
        else if(status==='At Warehouse'||status==='On Hold'||status==='Shipment Registered'){progress=0;vehicleProgress=0;}
        const destination=[destinationState,destinationCountry].filter(Boolean).join(', ');
        const history=Array.isArray(current.history)?current.history:[];
        history.push({status,location,current_country:currentCountry,current_state:currentState,reason,at:new Date().toISOString()});
        const patch={
          current_location:location,current_country:currentCountry,current_state:currentState,status,reason,
          expected_date:expectedDate||null,expected_time:expectedTime||null,
          destination_country:destinationCountry,destination_state:destinationState,
          destination:destination||destinationCountry,vehicle_type:vehicleType,
          progress,vehicle_progress:vehicleProgress,history,updated_at:new Date().toISOString()
        };
        const rows=await db(`shipping_shipments?id=eq.${encodeURIComponent(id)}&carrier=eq.${carrier}`,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify(patch)});
        return json(200,{ok:true,shipment:rows[0],tracking_number:current.tracking_code,public_token:current.public_token});
      }
      if(action==='manager_create'){
        const recipientEmail=clean(b.customer_email,254).toLowerCase();
        const matchingCustomer=recipientEmail?await db(`shipping_customers?select=id&email=eq.${encodeURIComponent(recipientEmail)}&limit=1`):[];
        const payload=shipmentPayload(b,matchingCustomer[0]?.id||null,carrier);
        const created=await createShipment(payload,carrier,safeOrigin(event.headers?.origin||'',process.env.URL||''));
        return json(200,{ok:true,...created,free_admin_creation:true});
      }
      const id=clean(b.id,64), status=clean(b.status,40), location=clean(b.current_location,180), country=clean(b.current_country,100), state=clean(b.current_state,100), reason=clean(b.reason,500);
      const progress=Math.max(0,Math.min(100,Number(b.progress)||0)), vehicle=Math.max(0,Math.min(100,Number(b.vehicle_progress)||0));
      if(!statuses.includes(status) || !id || !location)return json(400,{error:'Enter a valid status and current location.'});
      const found=await db(`shipping_shipments?select=id,history&carrier=eq.${carrier}&id=eq.${encodeURIComponent(id)}&limit=1`);
      if(!found.length)return json(404,{error:'Shipment not found.'});
      const history=Array.isArray(found[0].history)?found[0].history:[];
      history.push({status,location,reason,at:new Date().toISOString()});
      const rows=await db(`shipping_shipments?id=eq.${encodeURIComponent(id)}&carrier=eq.${carrier}`,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({status,current_location:location,current_country:country,current_state:state,reason,progress,vehicle_progress:vehicle,history,updated_at:new Date().toISOString()})});
      return json(200,{ok:true,shipment:rows[0]});
    }
    const session=await sessionFor(String(b.token||''));
    if(!session)return json(401,{error:'Your customer session has expired. Please sign in again.'});
    if(action==='payment_initialize'){
      const carrier=clean(b.carrier,12).toLowerCase();
      if(!carriers[carrier])return json(400,{error:'Choose a valid shipping service.'});
      const payload=shipmentPayload(b,session.customer_id,carrier);
      const secret=process.env.PAYSTACK_SECRET_KEY;
      if(!secret || !secret.startsWith('sk_live_'))return json(503,{error:'Live Paystack payments are not configured. No shipment has been created.'});
      const siteOrigin=safeOrigin(event.headers?.origin||'',process.env.URL||'');
      if(!siteOrigin)return json(400,{error:'Could not confirm the payment return address.'});
      const reference=`ship_${randomBytes(16).toString('hex')}`;
      const paymentRows=await db('shipping_payments',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify([{reference,customer_id:session.customer_id,carrier,amount_kobo:500000,status:'pending',shipment_payload:payload,site_origin:siteOrigin}])});
      if(!paymentRows.length)return json(500,{error:'Could not prepare your shipment payment.'});
      const response=await fetch('https://api.paystack.co/transaction/initialize',{method:'POST',signal:AbortSignal.timeout(15000),headers:{Authorization:`Bearer ${secret}`,'Content-Type':'application/json'},body:JSON.stringify({email:payload.customer_email,amount:500000,currency:'NGN',reference,callback_url:`${siteOrigin}/shipping-payment-return.html?carrier=${carrier}`,metadata:{product:'All Ads Manager shipping creation',shipping_payment_reference:reference,customer_id:session.customer_id,carrier,amount_kobo:500000}})});
      const initialized=await response.json().catch(()=>({}));
      if(!response.ok || !initialized.status || !initialized.data?.authorization_url){
        await db(`shipping_payments?reference=eq.${encodeURIComponent(reference)}`,{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({status:'failed'})});
        return json(502,{error:initialized.message||'Paystack could not start the payment. No shipment has been created.'});
      }
      await db(`shipping_payments?reference=eq.${encodeURIComponent(reference)}`,{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({access_code:initialized.data.access_code||null})});
      return json(200,{ok:true,authorization_url:initialized.data.authorization_url,reference,amount:5000});
    }
    if(action==='payment_verify'){
      const reference=clean(b.reference,80);
      if(!/^ship_[a-f0-9]{32}$/i.test(reference))return json(400,{error:'Invalid shipment payment reference.'});
      const rows=await db(`shipping_payments?select=*&reference=eq.${encodeURIComponent(reference)}&customer_id=eq.${session.customer_id}&limit=1`);
      if(!rows.length)return json(404,{error:'Shipment payment was not found for this account.'});
      const payment=rows[0];
      if(payment.status==='paid' && payment.shipment_id){
        const existing=await db(`shipping_shipments?select=*&id=eq.${encodeURIComponent(payment.shipment_id)}&limit=1`);
        if(existing.length)return json(200,{ok:true,already_created:true,shipment:existing[0],tracking_url:`${payment.site_origin}/shipment-track.html?carrier=${encodeURIComponent(payment.carrier)}&track=${existing[0].public_token}`});
      }
      const secret=process.env.PAYSTACK_SECRET_KEY;
      if(!secret || !secret.startsWith('sk_live_'))return json(503,{error:'Live Paystack verification is not configured.'});
      const response=await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,{signal:AbortSignal.timeout(15000),headers:{Authorization:`Bearer ${secret}`}});
      const verified=await response.json().catch(()=>({})),tx=verified.data;
      if(!response.ok || !verified.status || tx?.status!=='success')return json(402,{error:'Paystack has not confirmed the payment yet. Please do not pay again; refresh this page shortly.'});
      if(Number(tx.amount)!==500000 || String(tx.currency||'').toUpperCase()!=='NGN' || String(tx.reference||'')!==reference || String(tx.metadata?.shipping_payment_reference||'')!==reference || String(tx.metadata?.product||'')!=='All Ads Manager shipping creation' || String(tx.metadata?.customer_id||'')!==String(session.customer_id) || String(tx.metadata?.carrier||'')!==String(payment.carrier))return json(400,{error:'Payment details did not match the required ₦5,000 shipment fee. Contact support with your payment reference.'});
      const existingByPayment=await db(`shipping_shipments?select=*&payment_reference=eq.${encodeURIComponent(reference)}&limit=1`);
      let created;
      if(existingByPayment.length){const shipment=existingByPayment[0];created={shipment,tracking_url:`${payment.site_origin}/shipment-track.html?carrier=${encodeURIComponent(payment.carrier)}&track=${shipment.public_token}`};}
      else {const payload={...payment.shipment_payload,customer_id:session.customer_id,payment_reference:reference};created=await createShipment(payload,payment.carrier,payment.site_origin);}
      await db(`shipping_payments?reference=eq.${encodeURIComponent(reference)}`,{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({status:'paid',shipment_id:created.shipment.id,paystack_transaction_id:String(tx.id),paid_at:tx.paid_at||tx.paidAt||new Date().toISOString()})});
      return json(200,{ok:true,...created,message:'Payment successful. Your shipment and tracking code have been created.'});
    }
    if(action==='list'){
      const carrier=clean(b.carrier,12).toLowerCase();
      if(!carriers[carrier])return json(400,{error:'Choose a valid shipping service.'});
      const rows=await db(`shipping_shipments?select=*&customer_id=eq.${session.customer_id}&carrier=eq.${carrier}&order=created_at.desc`);
      return json(200,{shipments:rows});
    }
    if(action==='create')return json(402,{error:'Customer shipment creation requires the ₦5,000 verified Paystack payment.'});
    if(action==='update'){
      const id=clean(b.id,64);
      const current=await db(`shipping_shipments?select=id,customer_id,carrier,tracking_code,public_token&id=eq.${encodeURIComponent(id)}&customer_id=eq.${session.customer_id}&limit=1`);
      if(!current.length)return json(404,{error:'Shipment not found in your account.'});
      const carrier=current[0].carrier;
      const payload=shipmentPayload(b,session.customer_id,carrier);
      const rows=await db(`shipping_shipments?id=eq.${encodeURIComponent(id)}&customer_id=eq.${session.customer_id}`,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({
        sender_name:payload.sender_name,customer_name:payload.customer_name,customer_email:payload.customer_email,customer_phone:payload.customer_phone,
        description:payload.description,origin_country:payload.origin_country,origin_state:payload.origin_state,
        destination_country:payload.destination_country,destination:payload.destination,amount:payload.amount,currency:payload.currency,
        expected_date:payload.expected_date,expected_time:payload.expected_time,customer_language:payload.customer_language,photo_data:payload.photo_data
      })});
      return json(200,{ok:true,shipment:rows[0]});
    }
    return json(400,{error:'Unknown shipping action.'});
  } catch(e) {
    const status=e.status||500;
    return json(status,{error:e.message||'Shipping request failed.'});
  }
}
