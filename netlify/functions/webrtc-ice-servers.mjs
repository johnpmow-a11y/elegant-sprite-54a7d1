const json=(statusCode,body)=>({statusCode,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'},body:JSON.stringify(body)});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
let iceCache={value:null,expiresAt:0};
async function db(path){
 const base=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!base||!key)throw new Error('Supabase server configuration is missing.');
 const r=await fetch(`${base}/rest/v1/${path}`,{headers:{apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:`Bearer ${key}`})}});
 const data=await r.json().catch(()=>[]);
 if(!r.ok)throw new Error(data.message||'Could not validate the call session.');
 return data;
}
function validIceServers(value){
 if(!Array.isArray(value))return [];
 return value.filter(item=>item&&(
  (typeof item.urls==='string'&&/^(stun|turn|turns):/i.test(item.urls))||
  (Array.isArray(item.urls)&&item.urls.length>0&&item.urls.every(url=>typeof url==='string'&&/^(stun|turn|turns):/i.test(url)))
 )&&(!item.username||typeof item.username==='string')&&(!item.credential||typeof item.credential==='string')).slice(0,12);
}
export async function handler(event){
 if(event.httpMethod==='OPTIONS')return json(204,{});
 if(event.httpMethod!=='POST')return json(405,{error:'Method not allowed.'});
 try{
  const body=JSON.parse(event.body||'{}'),token=String(body.token||'');
  if(!uuid.test(token))return json(401,{error:'Please log in again.'});
  const now=encodeURIComponent(new Date().toISOString());
  const [customers,admins]=await Promise.all([
   db(`customer_sessions?select=token&token=eq.${encodeURIComponent(token)}&expires_at=gt.${now}&limit=1`),
   db(`admin_sessions?select=token&token=eq.${encodeURIComponent(token)}&expires_at=gt.${now}&limit=1`)
  ]);
  if(!customers.length&&!admins.length)return json(401,{error:'Your call session has expired.'});

  // Metered Open Relay currently advertises a no-cost 20 GB/month TURN tier.
  // The account name and credential-scoped API key stay server-side.
  const app=String(process.env.METERED_APP_NAME||'').trim();
  const apiKey=String(process.env.METERED_TURN_API_KEY||'').trim();
  if(!/^[a-z0-9-]{2,80}$/i.test(app)||!apiKey){
   return json(503,{configured:false,iceServers:[],error:'Free WebRTC relay is not configured yet.'});
  }
  if(iceCache.value&&iceCache.expiresAt>Date.now())return json(200,{configured:true,iceServers:iceCache.value,provider:'free_open_relay'});

  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{
   const url=`https://${app}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}`;
   const response=await fetch(url,{headers:{Accept:'application/json'},signal:controller.signal});
   const data=await response.json().catch(()=>null);
   const iceServers=validIceServers(Array.isArray(data)?data:data?.iceServers);
   if(!response.ok||!iceServers.length){
    console.warn('Free Open Relay credential request failed:',response.status);
    return json(502,{configured:false,iceServers:[],error:'Free WebRTC relay credentials are temporarily unavailable.'});
   }
   iceCache={value:iceServers,expiresAt:Date.now()+5*60*1000};
   return json(200,{configured:true,iceServers,provider:'free_open_relay'});
  }finally{clearTimeout(timer);}
 }catch(error){
  console.warn('WebRTC ICE configuration unavailable:',error.name==='AbortError'?'Open Relay request timed out.':error.message);
  return json(502,{configured:false,iceServers:[],error:'Could not load free WebRTC relay settings.'});
 }
}
