import nodemailer from 'nodemailer';
import { createHash, timingSafeEqual } from 'node:crypto';

const json=(statusCode,payload)=>({statusCode,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Access-Control-Allow-Origin':process.env.URL?`https://${new URL(process.env.URL).host}`:'*','Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'POST, OPTIONS'},body:JSON.stringify(payload)});
const clean=(v,n=500)=>String(v??'').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').trim().slice(0,n);
const sha=v=>createHash('sha256').update(String(v)).digest('hex');
const safeEqual=(a,b)=>{const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));return x.length===y.length&&timingSafeEqual(x,y)};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const emailOk=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
async function db(path,init={}){
 const base=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!base||!key)throw new Error('Shipping database is not configured on the server. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Netlify environment variables, then redeploy.');
 const r=await fetch(`${base.replace(/\/$/,'')}/rest/v1/${path}`,{...init,headers:{apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:`Bearer ${key}`}),'Content-Type':'application/json',...(init.headers||{})},signal:AbortSignal.timeout(15000)});
 const t=await r.text();let data;try{data=t?JSON.parse(t):null}catch{data=null;}
 if(!r.ok)throw new Error(data?.message||data?.error||'Could not verify shipment access.');return data;
}
export async function handler(event){
 if(event.httpMethod==='OPTIONS')return json(204,{});
 if(event.httpMethod!=='POST')return json(405,{ok:false,error:'Use POST to send a shipment email.'});
 try{
  const b=JSON.parse(event.body||'{}'),carrier=clean(b.carrier,12).toLowerCase(),id=clean(b.shipment_id,64),to=clean(b.to,254).toLowerCase(),subject=clean(b.subject,180),message=clean(b.message,12000);
  if(!['nsl','dhl','fedex'].includes(carrier)||!id||!emailOk(to)||!subject||!message)return json(400,{ok:false,error:'A valid delivery service, shipment, recipient, subject and message are required.'});
  const adminToken=clean(b.admin_token,500),customerToken=clean(b.token,500);let customerId=null,isManager=false;
  if(adminToken){const a=await db(`admin_sessions?select=token&token=eq.${encodeURIComponent(adminToken)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&limit=1`);isManager=!!a.length;}
  if(!isManager&&customerToken){const sessions=await db(`shipping_sessions?select=customer_id&token_hash=eq.${sha(customerToken)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&limit=1`);customerId=sessions[0]?.customer_id||null;}
  if(!isManager&&!customerId)return json(401,{ok:false,error:'Your shipping session has expired. Sign in again before sending email.'});
  const filter=`shipping_shipments?select=id,carrier,customer_id,tracking_code,public_token,sender_name,customer_name,customer_email,customer_phone,description,origin_country,origin_state,destination_country,destination,current_location,status,reason,expected_date,expected_time&carrier=eq.${carrier}&id=eq.${encodeURIComponent(id)}&limit=1`;
  const rows=await db(filter),shipment=rows[0];
  if(!shipment)return json(404,{ok:false,error:'Shipment not found for this delivery service.'});
  if(!isManager&&shipment.customer_id!==customerId)return json(403,{ok:false,error:'You can only email your own shipment.'});
  const gmailUser=process.env.GMAIL_USER,gmailPass=process.env.GMAIL_APP_PASSWORD;
  if(!gmailUser||!gmailPass)return json(503,{ok:false,error:'Email sending is not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD in Netlify environment variables, then redeploy.'});
  const brands={nsl:{name:'National Way Delivery Logistics',main:'#0b5cff',accent:'#eaf2ff',word:'NATIONAL WAY',footer:'Safe • Reliable • On Time'},dhl:{name:'DHL Delivery',main:'#d40511',accent:'#ffcc00',word:'DHL',footer:'DHL Delivery • Shipment notification'},fedex:{name:'FedEx Delivery',main:'#4d148c',accent:'#f0eaff',word:'FedEx',footer:'FedEx Delivery • Shipment notification'}};
  const brand=brands[carrier],origin=String(process.env.URL||'').replace(/\/$/,''),trackUrl=`${origin}/shipment-track.html?carrier=${encodeURIComponent(carrier)}&track=${encodeURIComponent(shipment.public_token||'')}`;
  const htmlMessage=esc(message).replace(/\n/g,'<br>');
  const details=[['Tracking Number',shipment.tracking_code],['Package',shipment.description],['Sender',shipment.sender_name],['Phone',shipment.customer_phone],['Status',shipment.status],['Current location',shipment.current_location],['Destination',shipment.destination||shipment.destination_country],['Expected delivery',[shipment.expected_date,shipment.expected_time].filter(Boolean).join(' ')||'To be confirmed']].map(([k,v])=>`<tr><td style="padding:9px 11px;border-bottom:1px solid #e8edf3;color:#64748b">${esc(k)}</td><td style="padding:9px 11px;border-bottom:1px solid #e8edf3;font-weight:700;color:#172b49">${esc(v||'To be confirmed')}</td></tr>`).join('');
  const html=`<!doctype html><html><body style="margin:0;padding:22px 10px;background:#f2f5fa;font-family:Arial,Helvetica,sans-serif;color:#172b49"><div style="max-width:640px;margin:auto;background:#fff;border:1px solid #e1e7ef;border-radius:16px;overflow:hidden"><div style="padding:24px;background:${brand.accent};border-top:9px solid ${brand.main};text-align:center"><div style="font-size:32px;font-weight:1000;font-style:italic;letter-spacing:-1px;color:${brand.main}">${esc(brand.word)}</div><div style="margin-top:8px;font-size:12px;font-weight:800;letter-spacing:2px;color:#475569">SHIPMENT DELIVERY NOTICE</div></div><div style="padding:24px"><h1 style="font-size:23px;margin:0 0 14px;color:${brand.main}">Shipment update</h1><p style="line-height:1.65">${htmlMessage}</p><h2 style="font-size:16px;margin:24px 0 8px">Shipment details</h2><table role="presentation" style="width:100%;border-collapse:collapse;font-size:13px">${details}</table><div style="text-align:center;margin:24px 0"><a href="${esc(trackUrl)}" style="display:inline-block;background:${brand.main};color:#fff;text-decoration:none;padding:13px 22px;border-radius:8px;font-weight:800">Track shipment</a></div></div><div style="padding:16px 22px;background:#f8fafc;border-top:1px solid #e8edf3;text-align:center;color:#64748b;font-size:11px">${esc(brand.name)} · ${esc(brand.footer)}</div></div></body></html>`;
  const transporter=nodemailer.createTransport({service:'gmail',auth:{user:gmailUser,pass:String(gmailPass).replace(/\s+/g,'')}});
  const sent=await transporter.sendMail({from:{name:brand.name,address:gmailUser},to,subject,text:message+'\n\nTracking: '+trackUrl,html});
  const threadRows=await db(`shipping_email_threads?select=id&shipment_id=eq.${encodeURIComponent(shipment.id)}&limit=1`);
  const thread=threadRows[0]||(await db('shipping_email_threads',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify([{shipment_id:shipment.id,carrier,customer_email:to,customer_name:shipment.customer_name,subject}])}))[0];
  if(thread)await db('shipping_email_messages',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify([{thread_id:thread.id,shipment_id:shipment.id,direction:'outbound',gmail_message_id:sent.messageId,from_email:gmailUser,to_email:to,subject,body_text:message,received_at:new Date().toISOString()}])});
  return json(200,{ok:true,message:`Email sent successfully to ${to}.`});
 }catch(error){console.error('Shipment email error:',error?.message||error);return json(502,{ok:false,error:error?.message==='Invalid login: 535-5.7.8 Username and Password not accepted'?'Gmail rejected the configured app password. Check GMAIL_USER and GMAIL_APP_PASSWORD in Netlify.':'The email could not be sent. Check the Netlify email and database settings, then try again.'});}
}
