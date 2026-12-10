import test from 'node:test';
import assert from 'node:assert/strict';
import { handler } from '../media-edit-orders.mjs';

const customerToken='11111111-1111-4111-8111-111111111111';
const adminToken='22222222-2222-4222-8222-222222222222';
const reference='adssvc-genflo-customer-test';

async function withMock({customerId='customer-1',ownerId='customer-1',admin=false,details={genflo_task_id:44,genflo_generation_status:'processing'}}={},run){
 const originalFetch=globalThis.fetch;
 const oldUrl=process.env.SUPABASE_URL,oldKey=process.env.SUPABASE_SERVICE_ROLE_KEY;
 process.env.SUPABASE_URL='https://media-edit-test.supabase.co';
 process.env.SUPABASE_SERVICE_ROLE_KEY='test-service-role-key';
 let providerCalls=0;
 globalThis.fetch=async(url)=>{
  const target=String(url);
  if(target.includes('/rest/v1/admin_sessions'))return new Response(JSON.stringify(admin?[{token:adminToken}]:[]),{status:200});
  if(target.includes('/rest/v1/customer_sessions'))return new Response(JSON.stringify([{customer_id:customerId}]),{status:200});
  if(target.includes('/rest/v1/service_payments'))return new Response(JSON.stringify([{reference,customer_id:ownerId,service:'Face Swap',status:'paid',details}]),{status:200});
  if(target.includes('api.genflo.io')){providerCalls++;throw new Error('This test must not submit a paid Genflo task.');}
  throw new Error('Unexpected request: '+target);
 };
 try{return await run(()=>providerCalls);}
 finally{
  globalThis.fetch=originalFetch;
  if(oldUrl===undefined)delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=oldUrl;
  if(oldKey===undefined)delete process.env.SUPABASE_SERVICE_ROLE_KEY;else process.env.SUPABASE_SERVICE_ROLE_KEY=oldKey;
 }
}

test('customer can refresh their own paid Genflo order without creating a second task',async()=>{
 await withMock({},async providerCalls=>{
  const response=await handler({httpMethod:'POST',body:JSON.stringify({token:customerToken,reference,action:'genflo_create'})});
  const data=JSON.parse(response.body);
  assert.equal(response.statusCode,200);
  assert.equal(data.existing,true);
  assert.equal(data.task_id,44);
  assert.equal(data.status,'processing');
  assert.equal(providerCalls(),0);
 });
});

test('customer cannot start or inspect another customer Genflo order',async()=>{
 await withMock({ownerId:'customer-2'},async providerCalls=>{
  const response=await handler({httpMethod:'POST',body:JSON.stringify({token:customerToken,reference,action:'genflo_create'})});
  assert.equal(response.statusCode,404);
  assert.equal(providerCalls(),0);
 });
});

test('unauthenticated callers cannot access Genflo order actions',async()=>{
 await withMock({},async providerCalls=>{
  const response=await handler({httpMethod:'POST',body:JSON.stringify({token:'invalid',reference,action:'genflo_create'})});
  assert.equal(response.statusCode,401);
  assert.equal(providerCalls(),0);
 });
});

test('admin Genflo order access remains supported',async()=>{
 await withMock({admin:true},async providerCalls=>{
  const response=await handler({httpMethod:'POST',body:JSON.stringify({token:adminToken,reference,action:'genflo_create'})});
  const data=JSON.parse(response.body);
  assert.equal(response.statusCode,200);
  assert.equal(data.existing,true);
  assert.equal(data.task_id,44);
  assert.equal(providerCalls(),0);
 });
});

test('Genflo generation decrypts and uses the encrypted Studio provider key first',async()=>{
 const {createCipheriv,randomBytes}=await import('node:crypto');
 const originalFetch=globalThis.fetch;
 const old={url:process.env.SUPABASE_URL,key:process.env.SUPABASE_SERVICE_ROLE_KEY,secret:process.env.AAM_STUDIO_SECRETS_ENCRYPTION_KEY,legacy:process.env.GENFLO_API_KEY};
 const master=Buffer.alloc(32,7),plain='genflo-test-key-987654321',iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',master,iv);
 const ciphertext=Buffer.concat([cipher.update(plain,'utf8'),cipher.final()]);
 process.env.SUPABASE_URL='https://media-edit-test.supabase.co';
 process.env.SUPABASE_SERVICE_ROLE_KEY='test-service-role-key';
 process.env.AAM_STUDIO_SECRETS_ENCRYPTION_KEY=master.toString('hex');
 process.env.GENFLO_API_KEY='legacy-key-must-not-be-used';
 let legacyRead=false,providerKey='';
 globalThis.fetch=async(url,options={})=>{
  const target=String(url);
  if(target.includes('/rest/v1/admin_sessions'))return new Response(JSON.stringify([{token:adminToken}]),{status:200});
  if(target.includes('/rest/v1/service_payments')&&(!options.method||options.method==='GET'))return new Response(JSON.stringify([{reference,customer_id:'customer-1',service:'Face Swap',status:'paid',details:{photo_paths:['media-edit-orders/customer-1/source.jpg','media-edit-orders/customer-1/target.jpg'],consent_confirmed:true,edit_instruction:'Natural blend'}}]),{status:200});
  if(target.includes('/rest/v1/aam_ai_studio_provider_secrets'))return new Response(JSON.stringify([{ciphertext:ciphertext.toString('base64'),iv:iv.toString('base64'),auth_tag:cipher.getAuthTag().toString('base64')}]),{status:200});
  if(target.includes('/rest/v1/aam_provider_api_keys')){legacyRead=true;return new Response(JSON.stringify([{api_key:process.env.GENFLO_API_KEY}]),{status:200});}
  if(target.includes('/storage/v1/object/sign/ads-manager-private/'))return new Response(JSON.stringify({signedURL:'https://storage.example.test/signed-image'}),{status:200});
  if(target==='https://api.genflo.io/api/saas'){providerKey=options.headers['x-apikey'];return new Response(JSON.stringify({id:987,status:'pending',usage:{credits:1}}),{status:200});}
  if(target.includes('/rest/v1/service_payments')&&options.method==='PATCH')return new Response('[]',{status:200});
  throw new Error('Unexpected request: '+target);
 };
 try{
  const response=await handler({httpMethod:'POST',body:JSON.stringify({token:adminToken,reference,action:'genflo_create'})});
  const data=JSON.parse(response.body);
  assert.equal(response.statusCode,200);
  assert.equal(data.task_id,987);
  assert.equal(providerKey,plain);
  assert.equal(legacyRead,false);
 }finally{
  globalThis.fetch=originalFetch;
  for(const [name,value] of Object.entries({SUPABASE_URL:old.url,SUPABASE_SERVICE_ROLE_KEY:old.key,AAM_STUDIO_SECRETS_ENCRYPTION_KEY:old.secret,GENFLO_API_KEY:old.legacy})){if(value===undefined)delete process.env[name];else process.env[name]=value;}
 }
});
