import {createDecipheriv} from 'node:crypto';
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
async function readActiveGenfloKey(base,key){
 const encryptedUrl=base+'/rest/v1/aam_ai_studio_provider_secrets?select=ciphertext,iv,auth_tag,updated_at&provider=eq.genflo&limit=1';
 const encryptedResponse=await fetch(encryptedUrl,{headers:dbHeaders(key),signal:AbortSignal.timeout(9000)});
 const encryptedRows=await encryptedResponse.json().catch(()=>[]);
 if(!encryptedResponse.ok)throw new Error('Could not read encrypted Genflo provider settings.');
 if(encryptedRows[0]){
  const secret=String(process.env.AAM_STUDIO_SECRETS_ENCRYPTION_KEY||'');
  if(!/^[a-f0-9]{64}$/i.test(secret))throw new Error('The saved Genflo key is encrypted, but the Studio secrets encryption key is not configured correctly.');
  try{
   const row=encryptedRows[0],decipher=createDecipheriv('aes-256-gcm',Buffer.from(secret,'hex'),Buffer.from(row.iv,'base64'));
   decipher.setAuthTag(Buffer.from(row.auth_tag,'base64'));
   const api_key=Buffer.concat([decipher.update(Buffer.from(row.ciphertext,'base64')),decipher.final()]).toString('utf8').trim();
   if(api_key.length<8||api_key.length>4096)throw new Error('Invalid decrypted key length.');
   return {api_key,source:'encrypted_settings',updated_at:row.updated_at||null};
  }catch(error){throw new Error('The saved Genflo key could not be decrypted. Check the Studio secrets encryption configuration.');}
 }
 const legacy=await readSavedKey(base+'/rest/v1/aam_provider_api_keys',key);
 const envKey=String(process.env.GENFLO_API_KEY||'').trim();
 return {api_key:String(legacy?.api_key||envKey||''),source:legacy?.api_key?'legacy_admin_settings':(envKey?'server_environment':null),updated_at:legacy?.updated_at||null};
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
  const active=await readActiveGenfloKey(base,key);
  if(method==='GET'){
   const activeKey=String(active.api_key||'');
   return json(200,{connected:!!activeKey,source:active.source,updated_at:active.updated_at||null,key_hint:activeKey?'••••'+activeKey.slice(-4):null,can_replace:true});
  }
  if(body.action==='verify'){
   const activeKey=String(active.api_key||'');
   if(!activeKey)return json(404,{error:'No Genflo key is configured in encrypted Studio settings, legacy admin settings or the server environment.'});
   const checked=await verifyKey(activeKey);
   if(!checked.ok)return json(400,{error:checked.message});
   return json(200,{success:true,connected:true,message:'Genflo key verified. No generation task was created.',key_hint:'••••'+activeKey.slice(-4),source:active.source});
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
