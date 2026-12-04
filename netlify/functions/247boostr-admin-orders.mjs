import { json } from './_247boostr.mjs';
export async function handler(event){
 if(event.httpMethod!=='GET')return json(405,{ok:false,error:'Method not allowed.'});
 try{
  const token=String(event.queryStringParameters?.token||'');
  if(!/^[0-9a-f-]{36}$/i.test(token))return json(401,{ok:false,error:'Administrator session expired.'});
  const base=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!base||!key)return json(503,{ok:false,error:'Supabase is not configured.'});
  const r=await fetch(`${base}/rest/v1/rpc/bt_admin_247boostr_orders_get`,{method:'POST',headers:{apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:`Bearer ${key}`}), 'Content-Type':'application/json'},body:JSON.stringify({p_token:token})});
  const d=await r.json().catch(()=>[]);if(!r.ok)return json(r.status,{ok:false,error:d.message||'Could not load Supplier 2 customer orders.'});
  return json(200,{ok:true,orders:Array.isArray(d)?d:[]});
 }catch(e){return json(500,{ok:false,error:'Could not load Supplier 2 customer orders.'});}
}
