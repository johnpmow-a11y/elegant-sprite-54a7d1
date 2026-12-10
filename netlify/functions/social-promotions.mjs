import {randomUUID} from 'node:crypto';
const json=(statusCode,body)=>({statusCode,headers:{'Content-Type':'application/json','Cache-Control':'no-store'},body:JSON.stringify(body)});
const uuid=/^[0-9a-f-]{36}$/i;
const imageExt={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
const audioExt={'audio/mpeg':'mp3','audio/mp4':'m4a','audio/x-m4a':'m4a','audio/aac':'aac','audio/wav':'wav','audio/x-wav':'wav','audio/ogg':'ogg','audio/webm':'webm'};
const h=(key,extra={})=>({apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:`Bearer ${key}`}),...extra});
async function db(path,options={}){const u=process.env.SUPABASE_URL,k=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!u||!k)throw new Error('Promotion service is not configured.');const r=await fetch(`${u}/rest/v1/${path}`,{...options,headers:h(k,{'Content-Type':'application/json',...(options.headers||{})})});const d=await r.json().catch(()=>[]);if(!r.ok)throw new Error(d.message||d.error||'Promotion request failed.');return d;}
async function customerSession(token){if(!uuid.test(token))return null;const rows=await db(`customer_sessions?select=customer_id&token=eq.${encodeURIComponent(token)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&limit=1`);return rows[0]||null;}
async function signedRead(path){const u=process.env.SUPABASE_URL,k=process.env.SUPABASE_SERVICE_ROLE_KEY,encoded=String(path).split('/').map(encodeURIComponent).join('/');const r=await fetch(`${u}/storage/v1/object/sign/aam-social-media/${encoded}`,{method:'POST',headers:h(k,{'Content-Type':'application/json'}),body:JSON.stringify({expiresIn:1800})});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.message||'Could not load promotion image.');const p=d.signedURL||d.signedUrl||'';return (p.startsWith('http://')||p.startsWith('https://'))?p:u+(p.startsWith('/storage/v1/')?p:'/storage/v1'+(p.startsWith('/')?p:'/'));}
async function adult(customerId){const rows=await db(`aam_social_profiles?select=adult_confirmed_at&customer_id=eq.${encodeURIComponent(customerId)}&limit=1`);return !!rows[0]?.adult_confirmed_at;}
async function rpc(name,args){return db(`rpc/${name}`,{method:'POST',body:JSON.stringify(args)});}
export async function handler(event){
 if(event.httpMethod==='OPTIONS')return json(204,{});
 try{
  const q=event.queryStringParameters||{},b=event.httpMethod==='POST'?JSON.parse(event.body||'{}'):{},token=String(event.httpMethod==='GET'?q.token||'':b.token||''),s=await customerSession(token);
  if(!s)return json(401,{error:'Please log in again.'});
  if(!await adult(s.customer_id))return json(403,{error:'Confirm that you are 18 or older to continue.'});
  if(event.httpMethod==='GET'){
   const [promotions,balances]=await Promise.all([
    db(`aam_social_promotions?select=id,promotion_type,title,description,media_path,media_type,destination_url,requested_days,price_coins,status,provider_status,admin_note,paid_at,created_at&customer_id=eq.${encodeURIComponent(s.customer_id)}&order=created_at.desc&limit=50`),
    db(`aam_coin_balances?select=balance_coins,free_coins,purchased_coins&customer_id=eq.${encodeURIComponent(s.customer_id)}&limit=1`)
   ]);
   const items=await Promise.all(promotions.map(async p=>({...p,media_type:p.media_type||'image',media_url:await signedRead(p.media_path)})));
   const v=balances[0]||{};
   return json(200,{promotions:items,coin_balance:Number(v.balance_coins||0),free_coin_balance:Number(v.free_coins||0),money_coin_balance:Number(v.purchased_coins||0),promotion_balance:Number(v.purchased_coins||0),provider_ready:false});
  }
  if(event.httpMethod!=='POST')return json(405,{error:'Method not allowed.'});
  const action=String(b.action||'');
  if(action==='sign_upload'){
   const mediaType=String(b.media_type||'image'),mime=String(b.mime_type||''),ext=mediaType==='audio'?audioExt[mime]:mediaType==='image'?imageExt[mime]:null;
   if(!ext)return json(400,{error:mediaType==='audio'?'Choose a supported music audio file.':'Choose a JPG, PNG or WebP advertisement picture.'});
   const path=`promotions/${s.customer_id}/${randomUUID()}.${ext}`,u=process.env.SUPABASE_URL,k=process.env.SUPABASE_SERVICE_ROLE_KEY;
   const r=await fetch(`${u}/storage/v1/object/upload/sign/aam-social-media/${path}`,{method:'POST',headers:h(k,{'Content-Type':'application/json'}),body:'{}'});
   const d=await r.json().catch(()=>({}));if(!r.ok)return json(502,{error:d.message||'Could not prepare promotion picture upload.'});
   return json(200,{path,token:d.token,media_type:mediaType});
  }
  if(action==='create'){
   const path=String(b.media_path||''),mediaType=String(b.media_type||'image'),isAudio=mediaType==='audio';
   if(!path.startsWith(`promotions/${s.customer_id}/`)||path.includes('..')||!(isAudio?/[.](mp3|m4a|aac|wav|ogg|webm)$/i.test(path):mediaType==='image'&&/[.](jpg|png|webp)$/i.test(path)))return json(400,{error:isAudio?'Upload your music track first.':'Upload your advert picture first.'});
   if(isAudio&&String(b.promotion_type||'')!=='music')return json(400,{error:'Audio uploads are only allowed for Music Promotion.'});
   if(!isAudio&&String(b.promotion_type||'')==='music')return json(400,{error:'Music Promotion requires an audio track.'});
   const encoded=path.split('/').map(encodeURIComponent).join('/');
   const storage=await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/aam-social-media/${encoded}`,{method:'HEAD',headers:h(process.env.SUPABASE_SERVICE_ROLE_KEY)});
   if(!storage.ok)return json(400,{error:'The advert media upload could not be verified. Please upload it again.'});
   const size=Number(storage.headers.get('content-length')||0),mime=String(storage.headers.get('content-type')||'').toLowerCase(),allowed=isAudio?['audio/mpeg','audio/mp4','audio/x-m4a','audio/aac','audio/wav','audio/x-wav','audio/ogg','audio/webm']:['image/jpeg','image/png','image/webp'];
   if(size>(isAudio?25:8)*1024*1024||!allowed.includes(mime))return json(400,{error:isAudio?'Use a supported audio track no larger than 25 MB.':'Use a JPG, PNG or WebP picture no larger than 8 MB.'});
   const result=await rpc('aam_social_promotion_create',{p_token:token,promotion_type:String(b.promotion_type||''),p_title:String(b.title||''),p_description:String(b.description||''),p_media_path:path,p_media_type:mediaType,p_destination_url:String(b.destination_url||''),p_requested_days:Number(b.requested_days||7)});
   return json(200,result);
  }
  if(action==='pay'){
   if(!uuid.test(String(b.promotion_id||'')))return json(400,{error:'Choose a valid promotion.'});
   return json(200,await rpc('aam_social_promotion_pay',{p_token:token,p_promotion_id:b.promotion_id}));
  }
  return json(400,{error:'Unsupported Manager Promotion action.'});
 }catch(e){const message=String(e.message||'Could not complete Manager Promotion.');const status=/insufficient money coins/i.test(message)?402:/session expired/i.test(message)?401:/not configured/i.test(message)?503:400;return json(status,{error:message});}
}
