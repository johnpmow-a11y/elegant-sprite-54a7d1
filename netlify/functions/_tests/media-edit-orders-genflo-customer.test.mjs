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
