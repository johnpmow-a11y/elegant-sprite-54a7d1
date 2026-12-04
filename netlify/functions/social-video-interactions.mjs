const json=(statusCode,body)=>({statusCode,headers:{'Content-Type':'application/json','Cache-Control':'no-store'},body:JSON.stringify(body)});
const videoIdOk=v=>/^pixabay:[A-Za-z0-9_-]{1,100}$/.test(String(v||''));
function headers(key,extra={}){return {apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:`Bearer ${key}`}),...extra};}
async function db(path,options={}){const base=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!base||!key)throw new Error('Social video interactions are not configured.');const r=await fetch(`${base}/rest/v1/${path}`,{...options,headers:headers(key,{'Content-Type':'application/json',...(options.headers||{})})});const d=await r.json().catch(()=>null);if(!r.ok)throw new Error(d?.message||d?.error||'Social video request failed.');return d;}
async function session(token){if(!/^[0-9a-f-]{36}$/i.test(token))return null;const rows=await db(`customer_sessions?select=customer_id&token=eq.${encodeURIComponent(token)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&limit=1`);return rows[0]||null;}
export async function handler(event){try{
 if(event.httpMethod==='OPTIONS')return {statusCode:204,headers:{'Cache-Control':'no-store'},body:''};
 const q=event.queryStringParameters||{},body=event.httpMethod==='POST'?JSON.parse(event.body||'{}'):{};const token=String(q.token||body.token||''),s=await session(token);if(!s)return json(401,{error:'Please log in again.'});
 const videoId=String(q.video_id||body.video_id||'');if(!videoIdOk(videoId))return json(400,{error:'Invalid video reference.'});
 if(event.httpMethod==='GET'){
  const result=await db('rpc/bt_social_external_video_interactions_get',{method:'POST',body:JSON.stringify({p_customer_id:s.customer_id,p_video_id:videoId})});return json(200,result||{});
 }
 if(event.httpMethod!=='POST')return json(405,{error:'Method not allowed.'});
 if(body.action==='toggle_like'){
  const result=await db('rpc/bt_social_external_video_toggle_like',{method:'POST',body:JSON.stringify({p_customer_id:s.customer_id,p_video_id:videoId})});return json(200,result||{});
 }
 if(body.action==='comment'){
  const text=String(body.body||'').trim();if(!text||text.length>500)return json(400,{error:'Write a comment of up to 500 characters.'});
  const result=await db('rpc/bt_social_external_video_add_comment',{method:'POST',body:JSON.stringify({p_customer_id:s.customer_id,p_video_id:videoId,p_body:text})});return json(200,result||{});
 }
 return json(400,{error:'Unsupported video action.'});
 }catch(e){console.error('Social video interactions:',e.message);return json(500,{error:e.message||'Could not update this video.'});}}
