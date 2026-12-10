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
  const brands={nsl:{name:'National Way Delivery Logistics',main:'#596247',deep:'#252b23',accent:'#e9ecdf',footer:'Safe • Reliable • On Time'},dhl:{name:'DHL Delivery',main:'#d40511',deep:'#b9000b',accent:'#ffcc00',footer:'DHL Delivery • Shipment notification'},fedex:{name:'FedEx Delivery',main:'#4d148c',deep:'#2e0b59',accent:'#f1eafb',footer:'FedEx Delivery • Shipment notification'}};
  const brand=brands[carrier],origin=String(process.env.URL||'').replace(/\/$/,'');
  const trackUrl=`${origin}/shipment-track.html?carrier=${encodeURIComponent(carrier)}&track=${encodeURIComponent(shipment.public_token||'')}`;
  const htmlMessage=esc(message).replace(/\n/g,'<br>');
  const details=[['Tracking Number',shipment.tracking_code],['Package',shipment.description],['Sender',shipment.sender_name],['Phone',shipment.customer_phone],['Status',shipment.status],['Current location',[shipment.current_location,shipment.current_state,shipment.current_country].filter(Boolean).join(', ')],['Destination',[shipment.destination_state,shipment.destination,shipment.destination_country].filter(Boolean).join(', ')],['Expected delivery',[shipment.expected_date,shipment.expected_time].filter(Boolean).join(' ')||'To be confirmed'],['Reason / note',shipment.reason]].map(([k,v])=>v?`<tr><td style="padding:10px 12px;border-bottom:1px solid #e8edf3;color:#64748b;width:38%">${esc(k)}</td><td style="padding:10px 12px;border-bottom:1px solid #e8edf3;font-weight:700;color:#172b49">${esc(v)}</td></tr>`:'').join('');
  const brandMark=carrier==='nsl'?'<img src="cid:national-way-email-logo" width="72" height="72" alt="National Way Delivery Logistics" style="display:block;border:0;border-radius:14px">':carrier==='dhl'?'<div style="font-size:42px;font-weight:1000;font-style:italic;letter-spacing:-2px;color:#d40511">DHL</div>':'<div style="font-size:40px;font-weight:1000;font-style:italic;letter-spacing:-2px;color:#4d148c">Fed<span style="color:#ff6200">Ex</span></div>';
  const hasPhoto=typeof shipment.photo_data==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(shipment.photo_data);
  const photo=hasPhoto?'<div style="margin:20px 0;text-align:center"><img src="cid:shipment-parcel-photo" alt="Shipment parcel" style="max-width:100%;width:260px;max-height:190px;object-fit:contain;border-radius:12px;border:1px solid #e5eaf0"></div>':'';
  const html=`<!doctype html><html><body style="margin:0;padding:22px 10px;background:#f1f3f5;font-family:Arial,Helvetica,sans-serif;color:#172b49"><div style="max-width:640px;margin:auto;background:#fff;border:1px solid #e1e7ef;border-radius:18px;overflow:hidden"><div style="padding:20px 24px;background:${brand.accent};border-top:9px solid ${brand.main};display:flex;align-items:center;gap:16px">${brandMark}<div><div style="font-size:12px;font-weight:900;letter-spacing:2px;color:${brand.main}">${esc(brand.name.toUpperCase())}</div><div style="font-size:11px;margin-top:6px;color:#536174;font-weight:800;letter-spacing:1.4px">SHIPMENT DELIVERY NOTICE</div></div></div><img src="cid:shipping-route-banner" width="640" alt="Shipment journey" style="display:block;width:100%;max-width:640px;height:auto;border:0"><div style="padding:26px"><p style="font-size:14px;color:#475569;margin:0 0 8px">Hello ${esc(shipment.customer_name||'Customer')},</p><h1 style="font-size:25px;line-height:1.2;margin:0 0 12px;color:${brand.main}">Your shipment update</h1><p style="line-height:1.7;font-size:14px;color:#475569">${htmlMessage}</p><div style="margin:22px 0;padding:18px;border:2px dashed ${brand.main};border-radius:13px;background:${brand.accent}"><div style="font-size:10px;font-weight:900;letter-spacing:1.8px;color:${brand.main}">YOUR TRACKING NUMBER</div><div style="font-size:25px;font-weight:900;letter-spacing:.5px;margin:8px 0 12px;overflow-wrap:anywhere">${esc(shipment.tracking_code)}</div><a href="${esc(trackUrl)}" style="display:inline-block;color:${brand.main};font-weight:800;font-size:13px">Open secure tracking page ↗</a></div>${photo}<h2 style="font-size:17px;margin:24px 0 8px">Shipment details</h2><table role="presentation" style="width:100%;border-collapse:collapse;font-size:13px">${details}</table><div style="text-align:center;margin:26px 0 8px"><a href="${esc(trackUrl)}" style="display:inline-block;background:${brand.main};color:#fff;text-decoration:none;padding:14px 26px;border-radius:9px;font-weight:800">TRACK SHIPMENT</a></div><p style="font-size:13px;line-height:1.6;color:#64748b">Thank you for choosing ${esc(brand.name)}. We appreciate your trust and will keep you informed as your shipment progresses.</p></div><div style="padding:18px 24px;background:#f8fafc;border-top:1px solid #e8edf3;text-align:center;color:#64748b;font-size:11px"><strong style="color:${brand.deep}">${esc(brand.name)}</strong><br>${esc(brand.footer)}</div></div></body></html>`;
  const assetBase=new URL('../../public/',import.meta.url);
  const attachments=[
   {filename:'national-way-email-logo.jpg',content:await readFile(new URL('nw-email-logo.jpg',assetBase)),contentType:'image/jpeg',cid:'national-way-email-logo'},
   {filename:'national-way-cargo-aircraft.jpg',content:await readFile(new URL('nw-cargo-aircraft.jpg',assetBase)),contentType:'image/jpeg',cid:'shipping-route-banner'}
  ];
  if(hasPhoto)attachments.push({filename:'shipment-parcel.jpg',content:Buffer.from(shipment.photo_data.split(',')[1],'base64'),contentType:'image/jpeg',cid:'shipment-parcel-photo'});
  const transporter=nodemailer.createTransport({service:'gmail',auth:{user:gmailUser,pass:String(gmailPass).replace(/\s+/g,'')}});
  const sent=await transporter.sendMail({from:{name:brand.name,address:gmailUser},to,subject,text:message+'\n\nTracking: '+trackUrl,html,attachments});
  const threadRows=await db(`shipping_email_threads?select=id&shipment_id=eq.${encodeURIComponent(shipment.id)}&limit=1`);
  const thread=threadRows[0]||(await db('shipping_email_threads',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify([{shipment_id:shipment.id,carrier,customer_email:to,customer_name:shipment.customer_name,subject}])}))[0];
  if(thread)await db('shipping_email_messages',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify([{thread_id:thread.id,shipment_id:shipment.id,direction:'outbound',gmail_message_id:sent.messageId,from_email:gmailUser,to_email:to,subject,body_text:message,received_at:new Date().toISOString()}])});
  return json(200,{ok:true,message:`Email sent successfully to ${to}.`});
 }catch(error){console.error('Shipment email error:',error?.message||error);return json(502,{ok:false,error:error?.message==='Invalid login: 535-5.7.8 Username and Password not accepted'?'Gmail rejected the configured app password. Check GMAIL_USER and GMAIL_APP_PASSWORD in Netlify.':'The email could not be sent. Check the Netlify email and database settings, then try again.'});}
}
