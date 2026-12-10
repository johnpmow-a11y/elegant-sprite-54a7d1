import nodemailer from 'nodemailer';
import { readFile } from 'node:fs/promises';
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
  const filter=`shipping_shipments?select=id,carrier,customer_id,tracking_code,public_token,sender_name,customer_name,customer_email,customer_phone,description,origin_country,origin_state,destination_country,destination,current_location,status,reason,expected_date,expected_time,photo_data,current_country,current_state,destination_state&carrier=eq.${carrier}&id=eq.${encodeURIComponent(id)}&limit=1`;
  const rows=await db(filter),shipment=rows[0];
  if(!shipment)return json(404,{ok:false,error:'Shipment not found for this delivery service.'});
  if(!isManager&&shipment.customer_id!==customerId)return json(403,{ok:false,error:'You can only email your own shipment.'});
  const gmailUser=process.env.GMAIL_USER,gmailPass=process.env.GMAIL_APP_PASSWORD;
  if(!gmailUser||!gmailPass)return json(503,{ok:false,error:'Email sending is not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD in Netlify environment variables, then redeploy.'});
  const brands={nsl:{name:'National Way Delivery Logistics',main:'#126b40',deep:'#071d39',accent:'#f0f7f1',footer:'Safe • Reliable • On Time'},dhl:{name:'DHL Delivery',main:'#d40511',deep:'#b9000b',accent:'#ffcc00',footer:'DHL Delivery • Shipment notification'},fedex:{name:'FedEx Delivery',main:'#4d148c',deep:'#2e0b59',accent:'#f1eafb',footer:'FedEx Delivery • Shipment notification'}};
  const brand=brands[carrier],origin=String(process.env.URL||'').replace(/\/$/,'');
  const trackUrl=`${origin}/shipment-track.html?carrier=${encodeURIComponent(carrier)}&track=${encodeURIComponent(shipment.public_token||'')}`;
  const htmlMessage=esc(message).replace(/\n/g,'<br>');
  const details=[['Tracking Number',shipment.tracking_code],['Package',shipment.description],['Sender',shipment.sender_name],['Phone',shipment.customer_phone],['Status',shipment.status],['Current location',[shipment.current_location,shipment.current_state,shipment.current_country].filter(Boolean).join(', ')],['Destination',[shipment.destination_state,shipment.destination,shipment.destination_country].filter(Boolean).join(', ')],['Expected delivery',[shipment.expected_date,shipment.expected_time].filter(Boolean).join(' ')||'To be confirmed'],['Reason / note',shipment.reason]].map(([k,v])=>v?`<tr><td style="padding:10px 12px;border-bottom:1px solid #e8edf3;color:#64748b;width:38%">${esc(k)}</td><td style="padding:10px 12px;border-bottom:1px solid #e8edf3;font-weight:700;color:#172b49">${esc(v)}</td></tr>`:'').join('');
  const brandMark=carrier==='nsl'?'<img src="cid:national-way-email-logo" alt="National Way Delivery Logistics" style="display:block;width:100%;max-width:340px;height:auto;border:0;margin:auto">':carrier==='dhl'?'<div style="font-size:44px;font-weight:1000;font-style:italic;letter-spacing:-2px;color:#d40511">DHL</div>':'<div style="font-size:42px;font-weight:1000;font-style:italic;letter-spacing:-2px;color:#4d148c">Fed<span style="color:#ff6200">Ex</span></div>';
  const photoMatch=typeof shipment.photo_data==='string'?shipment.photo_data.match(/^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=\r\n]+)$/i):null;
  const photo=photoMatch?'<div style="text-align:center;margin:16px 0 22px;padding:10px;background:#f8fafc;border:1px solid #e5ebf3;border-radius:12px"><img src="cid:shipment-parcel-photo" alt="Luggage / parcel picture" style="width:220px;max-width:100%;height:140px;object-fit:contain;border-radius:10px;border:1px solid #dce5f0;background:#fff"><div style="font-size:12px;color:#50627b;margin-top:6px">Luggage / parcel picture</div></div>':'';
  const assetBase=new URL('../../public/',import.meta.url);
  const attachments=[];
  if(carrier==='nsl'){
   attachments.push({filename:'national-way-email-logo.jpg',content:await readFile(new URL('nw-email-logo.jpg',assetBase)),contentType:'image/jpeg',cid:'national-way-email-logo'});
   attachments.push({filename:'national-way-cargo-aircraft.jpg',content:await readFile(new URL('nw-cargo-aircraft.jpg',assetBase)),contentType:'image/jpeg',cid:'shipping-route-banner'});
  }
  if(photoMatch){
   const ext=photoMatch[1].toLowerCase().replace('jpeg','jpg');
   attachments.push({filename:'shipment-parcel.'+ext,content:Buffer.from(photoMatch[2].replace(/\s+/g,''),'base64'),contentType:'image/'+(ext==='jpg'?'jpeg':ext),cid:'shipment-parcel-photo'});
  }
  const htmlMessage=esc(message).replace(/\n/g,'<br>');
  const details=[
   [carrier==='nsl'?'Sender name':'Sender',shipment.sender_name],
   ['Customer phone number',shipment.customer_phone],
   ['Current status',shipment.status],
   ['Current location',[shipment.current_location,shipment.current_state,shipment.current_country].filter(Boolean).join(', ')],
   ['Destination',[shipment.destination_state,shipment.destination,shipment.destination_country].filter(Boolean).join(', ')],
   ['Expected delivery',[shipment.expected_date,shipment.expected_time].filter(Boolean).join(' ')||'To be confirmed'],
   ['Reason / note',shipment.reason]
  ].map(([label,value])=>value?`<tr><td style="padding:10px 12px;color:#50627b;border-bottom:1px solid #e5ebf3;width:42%">${esc(label)}</td><td style="padding:10px 12px;color:#122642;font-weight:600;border-bottom:1px solid #e5ebf3">${esc(value)}</td></tr>`:'').join('');
  const origin=String(process.env.URL||'').replace(/\/$/,'');
  const copyUrl=`${origin}/copy-tracking.html?code=${encodeURIComponent(shipment.tracking_code)}&carrier=${encodeURIComponent(carrier)}&track=${encodeURIComponent(shipment.public_token||'')}`;
  const header=carrier==='nsl'
   ?`<div style="padding:26px 24px;background:#071d39;color:#fff;text-align:center"><div style="display:flex;align-items:center;justify-content:center;gap:14px;flex-wrap:wrap">${brandMark}</div><img src="cid:shipping-route-banner" alt="National Way aircraft and transport banner" style="display:block;width:100%;max-width:560px;height:auto;max-height:170px;object-fit:cover;border-radius:12px;margin:16px auto 0;border:1px solid rgba(255,255,255,.3)"><h1 style="font-size:23px;line-height:1.3;margin:18px 0 6px;color:#fff">Shipment Delivery Update</h1><p style="margin:0;color:#d8e6fb">National Way Delivery Logistics • Customer Delivery Notice</p></div>`
   :`<div style="padding:24px;background:${brand.accent};border-top:9px solid ${brand.main};text-align:center"><div style="display:flex;justify-content:center;align-items:center">${brandMark}</div><h1 style="font-size:23px;line-height:1.3;margin:14px 0 6px;color:${brand.deep}">Shipment Delivery Update</h1><p style="margin:0;color:#475569">${esc(brand.name)} • Customer Delivery Notice</p></div>`;
  const trackingPanel=`<div style="margin:22px 0;padding:20px 12px;text-align:center;border:2px dashed ${brand.main};border-radius:14px;background:${brand.accent}"><div style="font-size:12px;letter-spacing:2px;color:#50627b;font-weight:700">YOUR TRACKING NUMBER</div><div style="font-size:clamp(25px,6vw,34px);font-weight:800;letter-spacing:1px;color:${brand.deep};margin:12px 0;overflow-wrap:anywhere">${esc(shipment.tracking_code)}</div><p style="font-size:12px;color:#50627b;margin:0 0 14px">Use the button below to copy your tracking number.</p><a href="${esc(copyUrl)}" style="display:inline-block;background:${carrier==='nsl'?'#ffd43b':brand.accent};color:${brand.deep};text-decoration:none;font-weight:800;padding:10px 18px;border-radius:8px;font-size:14px;margin-bottom:14px;border:1px solid ${brand.main}">▢ COPY TRACKING NUMBER</a><br><a href="${esc(trackUrl)}" style="display:inline-block;background:${brand.main};color:#fff;text-decoration:none;font-weight:800;padding:12px 22px;border-radius:9px;font-size:14px">OPEN TRACKING PAGE</a></div>`;
  const html=`<!doctype html><html lang="en"><body style="margin:0;padding:24px 10px;background:#f2f5fa;font-family:Arial,Helvetica,sans-serif;color:#172b49"><div style="max-width:640px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:18px;overflow:hidden">${header}<div style="padding:24px;text-align:left"><p style="font-size:16px">Hello ${esc(shipment.customer_name||'Customer')},</p><p>Here is the latest information for your shipment.</p>${photo}${trackingPanel}<h2 style="font-size:18px;margin:24px 0 10px">Shipment details</h2><table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px">${details}</table><div style="text-align:center;margin:28px 0"><a href="${esc(trackUrl)}" style="display:inline-block;background:${brand.main};color:#fff;text-decoration:none;font-weight:800;padding:16px 28px;border-radius:10px;font-size:16px">TRACK SHIPMENT</a></div><h2 style="font-size:17px;margin:24px 0 8px">Message from ${esc(brand.name)}</h2><div style="white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.65;font-size:14px;color:#30435e">${htmlMessage}</div><p style="margin-top:26px;line-height:1.6">Kind regards,<br><strong>${esc(brand.name)}</strong><br>Shipment service</p></div><div style="padding:16px 24px;background:#f7f9fc;color:#64748b;text-align:center;font-size:12px"><strong>${esc(brand.name)}</strong> — ${esc(brand.footer)}</div></div></body></html>`;
  const transporter=nodemailer.createTransport({service:'gmail',auth:{user:gmailUser,pass:String(gmailPass).replace(/\s+/g,'')}});
  const sent=await transporter.sendMail({from:{name:brand.name,address:gmailUser},to,subject,text:message+'\n\nTracking: '+trackUrl,html,attachments});
  const threadRows=await db(`shipping_email_threads?select=id&shipment_id=eq.${encodeURIComponent(shipment.id)}&limit=1`);
  const thread=threadRows[0]||(await db('shipping_email_threads',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify([{shipment_id:shipment.id,carrier,customer_email:to,customer_name:shipment.customer_name,subject}])}))[0];
  if(thread)await db('shipping_email_messages',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify([{thread_id:thread.id,shipment_id:shipment.id,direction:'outbound',gmail_message_id:sent.messageId,from_email:gmailUser,to_email:to,subject,body_text:message,received_at:new Date().toISOString()}])});
  return json(200,{ok:true,message:`Email sent successfully to ${to}.`});
 }catch(error){console.error('Shipment email error:',error?.message||error);return json(502,{ok:false,error:error?.message==='Invalid login: 535-5.7.8 Username and Password not accepted'?'Gmail rejected the configured app password. Check GMAIL_USER and GMAIL_APP_PASSWORD in Netlify.':'The email could not be sent. Check the Netlify email and database settings, then try again.'});}
}
