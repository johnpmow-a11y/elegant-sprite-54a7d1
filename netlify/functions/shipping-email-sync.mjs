import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';

export const config = { schedule: '*/1 * * * *' };
const db = async (path, init={}) => {
  const u=process.env.SUPABASE_URL,k=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!u||!k) throw new Error('Shipping database is not configured on the server. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Netlify environment variables, then redeploy.');
  const r=await fetch(`${u.replace(/\/$/,'')}/rest/v1/${path}`,{...init,headers:{apikey:k,...(k.startsWith('sb_secret_')?{}:{Authorization:`Bearer ${k}`}),'Content-Type':'application/json',...(init.headers||{})}});
  const raw=await r.text();let d=[];try{d=raw?JSON.parse(raw):[]}catch{}
  if(!r.ok) throw new Error(d.message||'Shipping email database request failed.');return d;
};
const safe=(v,n=20000)=>String(v||'').replace(/\u0000/g,'').slice(0,n);
export default async () => {
 const user=process.env.GMAIL_USER,pass=String(process.env.GMAIL_APP_PASSWORD||'').replace(/\s+/g,'');
 if(!user||!pass) throw new Error('Gmail IMAP credentials are not configured.');
 const client=new ImapFlow({host:'imap.gmail.com',port:993,secure:true,auth:{user,pass},logger:false, connectionTimeout:15000, greetingTimeout:15000, socketTimeout:30000});
 let lock;
 try {
  await client.connect(); lock=await client.getMailboxLock('INBOX');
  const state=(await db(`shipping_email_sync_state?select=last_uid&mailbox=eq.${encodeURIComponent(user)}&limit=1`))[0];
  const last=Number(state?.last_uid)||0; let max=last, count=0;
  for await (const item of client.fetch(`${last+1}:*`,{source:true,internalDate:true,envelope:true},{uid:true})) {
   max=Math.max(max,Number(item.uid)||0); const parsed=await simpleParser(item.source);
   const from=String(parsed.from?.value?.[0]?.address||'').toLowerCase();
   const subject=safe(parsed.subject,180)||'(no subject)';
   if(!from||from===user.toLowerCase()) continue;
   const textBody=safe(parsed.text||parsed.html?.replace(/<[^>]*>/g,' ')||'',20000).trim();
   const blob=`${subject}\n${textBody}`;
   const code=(blob.match(/\b(?:NSL|DHL|FDX)-\d{4}-[A-F0-9]{8}\b/i)||[])[0]?.toUpperCase();
   let shipments=[];
   const refs=[parsed.inReplyTo,...(parsed.references||[])].filter(Boolean).map(x=>String(x).replace(/[<>]/g,''));
   if(refs.length){const prior=await db(`shipping_email_messages?select=shipment_id&direction=eq.outbound&gmail_message_id=in.(${refs.map(x=>encodeURIComponent('<'+x+'>')).join(',')})&limit=2`);if(prior.length===1)shipments=await db(`shipping_shipments?select=id,carrier,tracking_code,customer_email,customer_name&id=eq.${encodeURIComponent(prior[0].shipment_id)}&limit=1`);}
   if(!shipments.length&&code) shipments=await db(`shipping_shipments?select=id,carrier,tracking_code,customer_email,customer_name&tracking_code=eq.${encodeURIComponent(code)}&limit=2`);
   if(!shipments.length) shipments=await db(`shipping_shipments?select=id,carrier,tracking_code,customer_email,customer_name&customer_email=eq.${encodeURIComponent(from)}&order=created_at.desc&limit=2`);
   if(shipments.length!==1 || String(shipments[0].customer_email||'').toLowerCase()!==from) continue;
   const shipment=shipments[0];
   let threads=await db(`shipping_email_threads?select=id&shipment_id=eq.${encodeURIComponent(shipment.id)}&limit=1`);
   let thread=threads[0];
   if(!thread){const created=await db('shipping_email_threads',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify([{shipment_id:shipment.id,carrier:shipment.carrier,customer_email:from,customer_name:shipment.customer_name,subject}])});thread=created[0];}
   const messageId=String(parsed.messageId||`imap-${user}-${item.uid}`);
   await db('shipping_email_messages',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify([{thread_id:thread.id,shipment_id:shipment.id,direction:'inbound',gmail_message_id:messageId,in_reply_to:safe(parsed.inReplyTo,500),from_email:from,to_email:user,subject,body_text:textBody,received_at:(item.internalDate||new Date()).toISOString()}])});
   await db(`shipping_email_threads?id=eq.${encodeURIComponent(thread.id)}`,{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({last_message_at:(item.internalDate||new Date()).toISOString(),subject})});
   count++;
   if(count>=20) break;
  }
  if(max>last) await db('shipping_email_sync_state',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify([{mailbox:user,last_uid:max,updated_at:new Date().toISOString()}])});
  return new Response(JSON.stringify({ok:true,processed:count,last_uid:max}),{status:200,headers:{'Content-Type':'application/json'}});
 } finally { if(lock) lock.release(); if(client.usable) await client.logout().catch(()=>{}); }
};
