import {randomUUID} from 'node:crypto';
import {sendPush} from './_push.mjs';
const json=(statusCode,body)=>({statusCode,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'},body:JSON.stringify(body)});
const uuid=/^[0-9a-f-]{36}$/i;
function headers(key,extra={}){return {apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:`Bearer ${key}`}),...extra};}
async function db(path,opt={}){const u=process.env.SUPABASE_URL,k=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!u||!k)throw Error('Text-to-Voice is not configured.');const r=await fetch(`${u}/rest/v1/${path}`,{...opt,headers:headers(k,{'Content-Type':'application/json',...(opt.headers||{})}),signal:AbortSignal.timeout(15000)});const d=await r.json().catch(()=>({}));if(!r.ok){const e=Error(d.message||d.error||'Text-to-Voice database request failed.');e.code=d.code;throw e;}return d;}
async function rpc(name,args){return db(`rpc/${name}`,{method:'POST',body:JSON.stringify(args)});}
async function getKey(){const rows=await db('aam_provider_api_keys?select=api_key&provider=eq.voicechange&limit=1');const key=String(rows[0]?.api_key||'').trim();if(!key)throw Error('Text-to-Voice is temporarily unavailable.');return key;}
async function provider(key,path,method='GET',body){const r=await fetch('https://voicechange.io/api/v1'+path,{method,headers:{Authorization:'Bearer '+key,Accept:'application/json','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(25000)});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.message||d.error||`Voice provider returned HTTP ${r.status}.`);return d;}
async function voices(key){const d=await provider(key,'/voices'),list=Array.isArray(d)?d:(d.voices||d.data||[]);const valid=list.map(v=>({id:String(v.id||v.voice_id||''),name:String(v.name||v.display_name||v.label||''),gender:String(v.gender||v.metadata?.gender||'').toLowerCase()})).filter(v=>v.id&&v.name&&['male','female'].includes(v.gender));if(valid.filter(v=>v.gender==='male').length<7||valid.filter(v=>v.gender==='female').length<7)throw Error('The connected voice account must provide at least 7 male and 7 female voices.');return valid;}
async function auth(token){if(!uuid.test(token))return null;const rows=await db(`customer_sessions?select=customer_id&token=eq.${encodeURIComponent(token)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&limit=1`);if(!rows.length)return null;const profiles=await db(`aam_social_profiles?select=adult_confirmed_at&customer_id=eq.${encodeURIComponent(rows[0].customer_id)}&limit=1`);if(!profiles[0]?.adult_confirmed_at)throw Error('Confirm that you are 18 or older to use Text-to-Voice in chat.');return rows[0].customer_id;}
async function signedOutput(path){const u=process.env.SUPABASE_URL,k=process.env.SUPABASE_SERVICE_ROLE_KEY;const r=await fetch(`${u}/storage/v1/object/sign/aam-social-voice/${path}`,{method:'POST',headers:headers(k,{'Content-Type':'application/json'}),body:JSON.stringify({expiresIn:1800})});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.message||'Could not prepare the audio preview.');const url=d.signedURL||d.signedUrl||'';return /^https?:\/\//i.test(url)?url:u+(url.startsWith('/storage/v1/')?url:'/storage/v1'+(url.startsWith('/')?url:'/'));}
async function deleteAudio(path){if(!path)return;const u=process.env.SUPABASE_URL,k=process.env.SUPABASE_SERVICE_ROLE_KEY;await fetch(`${u}/storage/v1/object/aam-social-voice/${path}`,{method:'DELETE',headers:headers(k),signal:AbortSignal.timeout(12000)}).catch(()=>{});}
async function jobFor(id,customer){const rows=await db(`aam_text_to_voice_jobs?select=id,customer_id,conversation_id,provider_job_id,voice_id,text_content,status,audio_path&id=eq.${encodeURIComponent(id)}&customer_id=eq.${encodeURIComponent(customer)}&limit=1`);return rows[0]||null;}
export async function handler(event){try{
 const b=event.httpMethod==='GET'?event.queryStringParameters||{}:JSON.parse(event.body||'{}'),customer=await auth(String(b.token||''));if(!customer)return json(401,{error:'Please log in again.'});
 if(event.httpMethod==='GET'){const key=await getKey();return json(200,{voices:await voices(key),free:true,max_characters:1200});}
 if(event.httpMethod!=='POST')return json(405,{error:'Method not allowed.'});
 const action=String(b.action||'');
 if(action==='create'){
  const conversation=String(b.conversation_id||''),text=String(b.text||'').trim(),voice=String(b.voice_id||'');
  if(!uuid.test(conversation))return json(400,{error:'Open a valid chat first.'});
  if(!text||text.length>1200)return json(400,{error:'Enter text between 1 and 1,200 characters.'});
  if(!voice||voice.length>120)return json(400,{error:'Choose a voice.'});
  const key=await getKey(),available=await voices(key);if(!available.some(v=>v.id===voice))return json(400,{error:'Choose one of the verified voices.'});
  const created=await provider(key,'/jobs','POST',{kind:'tts',voice_id:voice,text}),job=created.job||created.data||created;
  const providerId=String(job.id||job.job_id||'');if(!providerId)throw Error('The provider did not return a text-to-speech job ID.');
  const saved=await rpc('aam_text_to_voice_create_job',{p_token:b.token,p_conversation:conversation,p_provider_job_id:providerId,p_voice_id:voice,p_text:text});
  return json(200,{job_id:saved.job_id,status:'processing',free:true});
 }
 if(action==='status'){
  if(!uuid.test(String(b.job_id||'')))return json(400,{error:'Invalid text-to-voice preview.'});
  const row=await jobFor(b.job_id,customer);if(!row)return json(404,{error:'Text-to-Voice job not found.'});
  if(row.status==='ready')return json(200,{status:'ready',audio_url:await signedOutput(row.audio_path)});
  if(row.status!=='processing')return json(200,{status:row.status});
  const key=await getKey(),d=await provider(key,'/jobs/'+encodeURIComponent(row.provider_job_id)),job=d.job||d.data||d,status=String(job.status||'').toLowerCase();
  if(status==='failed'||status==='error'){await rpc('aam_text_to_voice_mark_failed',{p_token:b.token,p_job_id:row.id});return json(200,{status:'failed',message:job.error||'The text-to-speech preview failed.'});}
  if(!['finished','completed','success','succeeded'].includes(status))return json(200,{status:'processing'});
  const audioUrl=String(job.audio_url||job.output_url||job.result?.audio_url||'');if(!/^https:\/\//i.test(audioUrl))throw Error('The provider finished without a valid audio file.');
  const audio=await fetch(audioUrl,{signal:AbortSignal.timeout(30000)});if(!audio.ok)throw Error('The generated speech audio could not be downloaded.');
  const bytes=Buffer.from(await audio.arrayBuffer());if(!bytes.length||bytes.length>20*1024*1024)throw Error('Generated audio is empty or too large.');
  const mime=(audio.headers.get('content-type')||'audio/mpeg').split(';')[0],ext=mime.includes('wav')?'wav':mime.includes('ogg')?'ogg':mime.includes('webm')?'webm':mime.includes('mp4')?'m4a':'mp3',path=`voice/${customer}/text-to-voice/${randomUUID()}.${ext}`,u=process.env.SUPABASE_URL,k=process.env.SUPABASE_SERVICE_ROLE_KEY;
  const upload=await fetch(`${u}/storage/v1/object/aam-social-voice/${path}`,{method:'POST',headers:headers(k,{'Content-Type':mime,'x-upsert':'false'}),body:bytes,signal:AbortSignal.timeout(30000)});if(!upload.ok)throw Error('The generated speech could not be saved securely.');
  try{await rpc('aam_text_to_voice_save_audio',{p_token:b.token,p_job_id:row.id,p_audio_path:path});}catch(error){await deleteAudio(path);throw error;}
  return json(200,{status:'ready',audio_url:await signedOutput(path)});
 }
 if(action==='cancel'){
  if(!uuid.test(String(b.job_id||'')))return json(400,{error:'Invalid text-to-voice preview.'});
  const row=await jobFor(b.job_id,customer);if(!row)return json(404,{error:'Text-to-Voice job not found.'});if(!['processing','ready'].includes(row.status))return json(409,{error:'This preview can no longer be cancelled.'});
  const result=await rpc('aam_text_to_voice_cancel',{p_token:b.token,p_job_id:b.job_id});if(result?.status==='cancelled'&&row.audio_path)await deleteAudio(row.audio_path);return json(200,result);
 }
 if(action==='send'){
  if(!uuid.test(String(b.job_id||'')))return json(400,{error:'Invalid text-to-voice message.'});
  const row=await jobFor(b.job_id,customer);if(!row)return json(404,{error:'Text-to-Voice job not found.'});
  const recipients=await db(`aam_chat_participants?select=customer_id&conversation_id=eq.${encodeURIComponent(row.conversation_id)}&customer_id=neq.${encodeURIComponent(customer)}`);
  const result=await rpc('aam_text_to_voice_send',{p_token:b.token,p_job_id:row.id});
  await Promise.allSettled(recipients.map(r=>sendPush({role:'customer',customerId:r.customer_id,title:'New message',body:'You received a text-to-voice message.',eventType:'message',tag:`aam-chat-${String(result?.message_id||Date.now())}`})));
  return json(200,{...result,status:'sent',free:true});
 }
 return json(400,{error:'Unsupported Text-to-Voice action.'});
 }catch(e){const m=e.message||'Text-to-Voice request failed.';if(/CUSTOMER_SESSION_EXPIRED|session expired/i.test(m))return json(401,{error:'Please log in again.'});if(m==='TEXT_TO_VOICE_ALREADY_SENT')return json(409,{error:'This text-to-voice message has already been sent.'});console.error('Text-to-Voice:',m);return json(400,{error:m});}}
