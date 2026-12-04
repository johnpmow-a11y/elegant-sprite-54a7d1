const json=(statusCode,body)=>({statusCode,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, max-age=0','Pragma':'no-cache'},body:JSON.stringify(body)});
const uuid=/^[0-9a-f-]{36}$/i;
const dbHeaders=key=>key.startsWith('sb_secret_')?{apikey:key,'Content-Type':'application/json'}:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'};
async function adminSession(base,key,token){
 if(!uuid.test(token))return false;
 const r=await fetch(base+'/rest/v1/admin_sessions?select=token&token=eq.'+encodeURIComponent(token)+'&expires_at=gt.'+encodeURIComponent(new Date().toISOString())+'&limit=1',{headers:dbHeaders(key),signal:AbortSignal.timeout(9000)});
 const rows=await r.json().catch(()=>[]);
 if(!r.ok)throw new Error('Could not verify administrator session.');
 return Array.isArray(rows)&&rows.length>0;
}
async function readSavedKey(table,key){
 const r=await fetch(table+'?select=updated_at,api_key&provider=eq.genflo&limit=1',{headers:dbHeaders(key),signal:AbortSignal.timeout(9000)});
 const rows=await r.json().catch(()=>[]);
 if(!r.ok)throw new Error('Could not read the saved media connection.');
 return rows[0]||null;
}
async function verifyKey(apiKey){
 // GET status for a deliberately nonexistent task is free; 404 means the API
 // reached task lookup. A 401 is the definitive invalid-key response.
 const check=await fetch('https://api.genflo.io/api/saas?task_id=0',{headers:{'x-apikey':apiKey},signal:AbortSignal.timeout(12000)});
 const result=await check.json().catch(()=>({}));
 if(check.status===401)return {ok:false,message:'The media service rejected this key. Check it and try again.'};
 if(check.status===404)return {ok:true};
 if(check.ok)return {ok:true};
 return {ok:false,message:result?.error?.message||result?.detail||'The media service could not verify this key right now (HTTP '+check.status+').'};
}
export async function handler(event){
 const base=String(process.env.SUPABASE_URL||'').replace(/\/$/,''),key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!base||!key)return json(503,{error:'Secure provider settings are not configured on the server.'});
 try{
  const method=event.httpMethod;
  let body={};
  if(method==='POST'){try{body=JSON.parse(event.body||'{}')}catch{return json(400,{error:'Invalid request.'})}}
  else if(method!=='GET')return json(405,{error:'Method not allowed.'});
  const token=String(method==='GET'?(event.queryStringParameters?.token||''):(body.token||''));
  if(!await adminSession(base,key,token))return json(401,{error:'Administrator session expired. Please sign in again.'});
  const table=base+'/rest/v1/aam_provider_api_keys';
  const saved=await readSavedKey(table,key);
  if(method==='GET'){
   // A dashboard-saved key must override the legacy Netlify environment key.
   const envKey=String(process.env.GENFLO_API_KEY||'').trim();
   const activeKey=String(saved?.api_key||envKey);
   return json(200,{connected:!!activeKey,source:saved?.api_key?'admin_settings':(envKey?'legacy_server_environment':null),updated_at:saved?.updated_at||null,key_hint:activeKey?'••••'+activeKey.slice(-4):null,can_replace:true});
  }
  const apiKey=String(body.api_key||'').trim();
  if(apiKey.length<12||apiKey.length>300)return json(400,{error:'Enter a valid media API key.'});
  const checked=await verifyKey(apiKey);
  if(!checked.ok)return json(400,{error:checked.message});
  const row={provider:'genflo',api_key:apiKey,updated_at:new Date().toISOString()};
  const savedResponse=await fetch(table+'?on_conflict=provider',{method:'POST',headers:{...dbHeaders(key),Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify(row),signal:AbortSignal.timeout(9000)});
  if(!savedResponse.ok){const err=await savedResponse.json().catch(()=>({}));throw new Error(err.message||'Could not save the new Genflo key.');}
  return json(200,{success:true,message:'New media API key verified and saved. Future server requests will use it without a Netlify redeployment.',updated_at:row.updated_at,key_hint:'••••'+apiKey.slice(-4)});
 }catch(error){console.error('Genflo settings error:',error.message);return json(503,{error:error.message==='Could not read the saved media connection.'?error.message:'Media settings could not be updated. Please try again.'});}
}
