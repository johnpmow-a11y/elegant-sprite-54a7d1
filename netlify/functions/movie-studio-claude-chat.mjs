import { createDecipheriv } from 'node:crypto';

const json=(statusCode,body)=>({statusCode,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, no-cache, must-revalidate'},body:JSON.stringify(body)});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function dbHeaders(key){return {apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key})};}
async function db(path){const url=String(process.env.SUPABASE_URL||'').replace(/\/$/,''),key=String(process.env.SUPABASE_SERVICE_ROLE_KEY||'');if(!url||!key)throw Error('Movie Studio server configuration is missing.');const r=await fetch(url+'/rest/v1/'+path,{headers:dbHeaders(key),cache:'no-store',signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('Could not verify the Movie Studio administrator session.');return r.json();}
async function requireAdmin(token){if(!UUID.test(token))return false;const rows=await db('admin_sessions?select=token&token=eq.'+encodeURIComponent(token)+'&expires_at=gt.'+encodeURIComponent(new Date().toISOString())+'&limit=1');return Array.isArray(rows)&&rows.length===1;}
function decrypt(row){const hex=String(process.env.AAM_STUDIO_SECRETS_ENCRYPTION_KEY||'');if(!/^[a-f0-9]{64}$/i.test(hex))throw Error('Studio provider encryption is not configured.');const decipher=createDecipheriv('aes-256-gcm',Buffer.from(hex,'hex'),Buffer.from(row.iv,'base64'));decipher.setAuthTag(Buffer.from(row.auth_tag,'base64'));return Buffer.concat([decipher.update(Buffer.from(row.ciphertext,'base64')),decipher.final()]).toString('utf8').trim();}
async function configuredClaudeKey(){const env=String(process.env.ANTHROPIC_API_KEY||'').trim();try{const rows=await db('aam_ai_studio_provider_secrets?select=ciphertext,iv,auth_tag&provider=eq.anthropic&limit=1');if(rows?.length)return decrypt(rows[0]);}catch(error){if(!env)throw error;console.warn('Claude encrypted key lookup unavailable; using server environment key.');}return env;}
async function bridge(path){const base=String(process.env.URL||'').replace(/\/$/,''),secret=String(process.env.DRAMA_CHATGPT_API_KEY||process.env.DRAMA_SCHEDULER_SECRET||process.env.DRAMA_WORKER_SHARED_SECRET||'');if(!base.startsWith('https://')||secret.length<32)throw Error('Movie Studio private bridge is not configured.');const r=await fetch(base+'/.netlify/functions/drama-chatgpt-bridge'+path,{headers:{Authorization:'Bearer '+secret},cache:'no-store',signal:AbortSignal.timeout(20000)});const data=await r.json().catch(()=>({}));if(!r.ok)throw Error(data.error||'Movie Studio could not return that information.');return data;}
const toolDefs=[
{name:'list_movie_projects',description:'Read the list of existing Movie Studio projects.',input_schema:{type:'object',properties:{},additionalProperties:false}},
{name:'get_movie_project',description:'Read an existing project and its episode list. Use a project ID returned by list_movie_projects.',input_schema:{type:'object',properties:{project_id:{type:'string'}},required:['project_id'],additionalProperties:false}},
{name:'get_movie_episode_status',description:'Read production status of an existing episode. This never starts a job.',input_schema:{type:'object',properties:{episode_id:{type:'string'}},required:['episode_id'],additionalProperties:false}},
{name:'get_movie_episode_playback_link',description:'Return a temporary playback link only when the user explicitly asks to watch an already-finished episode.',input_schema:{type:'object',properties:{episode_id:{type:'string'}},required:['episode_id'],additionalProperties:false}}
];
async function runTool(name,input){if(name==='list_movie_projects')return bridge('?projects=1');if(name==='get_movie_project'){if(!UUID.test(String(input.project_id||'')))throw Error('Invalid project ID.');return bridge('?project_id='+encodeURIComponent(input.project_id));}if(name==='get_movie_episode_status'){if(!UUID.test(String(input.episode_id||'')))throw Error('Invalid episode ID.');const d=await bridge('?episode_id='+encodeURIComponent(input.episode_id));if(d.episode){const {video_url,...episode}=d.episode;return {...d,episode:{...episode,video_available:Boolean(video_url)}};}return d;}if(name==='get_movie_episode_playback_link'){if(!UUID.test(String(input.episode_id||'')))throw Error('Invalid episode ID.');const d=await bridge('?episode_id='+encodeURIComponent(input.episode_id));if(!d.episode?.video_url)throw Error('This episode is not ready for playback.');return {episode:{id:d.episode.id,title:d.episode.title,episode_number:d.episode.episode_number},playback_url:d.episode.video_url,expires_in_seconds:3600};}throw Error('Unsupported Studio chat tool.');}
const SYSTEM='You are Movie Studio AI Assistant, the built-in Claude assistant for the administrator of this existing Movie Studio. Speak naturally and clearly. Help inspect projects, episodes, production status and playback. Use the available read-only tools when current Studio facts are needed. Never invent projects, episodes, worker states or completed outputs. The user creates their own stories and episodes: do not author story content, invent episodes, or create projects unless they explicitly ask. This chat has read-only Studio tools only: it cannot start GPU work, spend credits, edit records, approve, or publish. If asked to do an action unavailable here, explain the limitation honestly. Do not claim a live integration or successful render without tool evidence. Respect the existing GPU worker and storage; do not ask the user to reverify them unless a specific tool result shows an issue.';
export async function handler(event){
 if(event.httpMethod==='OPTIONS')return json(204,{});
 if(event.httpMethod!=='POST')return json(405,{error:'Method not allowed.'});
 try{
  const body=JSON.parse(event.body||'{}'),token=String(body.token||'');
  if(!await requireAdmin(token))return json(401,{error:'Administrator session expired. Sign in to the Admin Dashboard again.'});
  const messages=Array.isArray(body.messages)?body.messages:[];
  if(!messages.length||messages.length>30)return json(400,{error:'Send a message to begin.'});
  const safe=messages.slice(-20).map(m=>({role:m.role==='assistant'?'assistant':'user',content:String(m.content||'').slice(0,12000)}));
  if(safe[safe.length-1].role!=='user')return json(400,{error:'The latest message must be from you.'});
  const apiKey=await configuredClaudeKey();
  if(!apiKey)return json(503,{error:'Claude is not configured yet. Add an Anthropic API key under Admin → AI Studio Provider Keys. The chat is built, but it cannot answer until a key is configured.'});
  const model=String(process.env.MOVIE_STUDIO_CLAUDE_MODEL||'claude-sonnet-4-5-20250929').trim();
  let apiMessages=safe.map(m=>({role:m.role,content:m.content})),answer='',toolCalls=[];
  for(let turn=0;turn<5;turn++){
   const response=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'x-api-key':apiKey,'anthropic-version':'2023-06-01','content-type':'application/json'},body:JSON.stringify({model,max_tokens:1800,system:SYSTEM,messages:apiMessages,tools:toolDefs}),signal:AbortSignal.timeout(45000)});
   const data=await response.json().catch(()=>({}));
   if(!response.ok)throw Error(String(data?.error?.message||'Claude could not answer this message.').slice(0,500));
   const content=Array.isArray(data.content)?data.content:[],textParts=content.filter(x=>x.type==='text').map(x=>x.text);
   answer=textParts.join('\n').trim()||answer;
   const calls=content.filter(x=>x.type==='tool_use');
   if(!calls.length)break;
   apiMessages.push({role:'assistant',content});
   const results=[];
   for(const call of calls){let result;try{result=await runTool(call.name,call.input||{});toolCalls.push(call.name);}catch(error){result={error:error.message||'Tool failed.'};}results.push({type:'tool_result',tool_use_id:call.id,content:JSON.stringify(result).slice(0,18000)});}
   apiMessages.push({role:'user',content:results});
  }
  if(!answer)answer='I could not produce a response. Please try again.';
  return json(200,{ok:true,reply:answer,tools_used:[...new Set(toolCalls)],model});
 }catch(error){console.error('Movie Studio Claude chat:',error.message);return json(502,{error:error.message||'Movie Studio AI Assistant is temporarily unavailable.'});}
}
