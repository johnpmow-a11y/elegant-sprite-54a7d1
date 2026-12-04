import assert from 'node:assert/strict';
import { handler } from '../netlify/functions/dansms-order-status.mjs';
process.env.SUPABASE_URL='https://example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY='mock-service';
process.env.DANSMS_API_KEY='mock-only';
const token='123e4567-e89b-42d3-a456-426614174000';
let order,providerCalls=0,refundCalls=0,pollClaims=0;
globalThis.fetch=async(url,options={})=>{
 const u=String(url);
 if(u.includes('/rest/v1/customer_sessions'))return new Response(JSON.stringify([{customer_id:'cust-1'}]),{status:200});
 if(u.includes('/rest/v1/dansms_orders?select='))return new Response(JSON.stringify([order]),{status:200});
 if(u.includes('/rest/v1/rpc/bt_dansms_claim_status_poll')){pollClaims++;return new Response('true',{status:200});}
 if(u.includes('/rest/v1/rpc/bt_dansms_consume_api_rate_limit'))return new Response('true',{status:200});
 if(u.includes('/rest/v1/rpc/bt_dansms_refund_order')){refundCalls++;return new Response('{}',{status:200});}
 if(u.includes('api.dansms.com')){providerCalls++;return new Response('STATUS_WAIT_CODE',{status:200});}
 throw new Error('Unexpected mock request '+u);
};
const run=()=>handler({httpMethod:'GET',queryStringParameters:{token,reference:'dansms-terminal-test'}});
for(const status of ['cancelled','canceled','refunded','failed','expired']){
 order={wallet_reference:'dansms-terminal-test',customer_id:'cust-1',activation_id:'activation-1',phone_number:'+15550000000',otp_code:null,status,customer_charge_kobo:630000};
 const r=await run();assert.equal(r.statusCode,200);assert.equal(JSON.parse(r.body).terminal,true);assert.equal(JSON.parse(r.body).order.status,status);
}
assert.equal(providerCalls,0,'terminal orders must not contact DanSMS again');
assert.equal(pollClaims,0,'terminal orders must not consume a polling claim');
assert.equal(refundCalls,0,'status refresh must not issue another refund');
order={wallet_reference:'dansms-terminal-test',customer_id:'cust-1',activation_id:'activation-1',phone_number:'+15550000000',otp_code:null,status:'waiting',customer_charge_kobo:630000};
const pending=await run();assert.equal(pending.statusCode,200);assert.equal(providerCalls,1,'active waiting orders remain pollable');
console.log('DanSMS terminal-order guard passed: terminal states do not poll supplier, claim cooldown, or refund again; active waiting orders remain pollable.');
