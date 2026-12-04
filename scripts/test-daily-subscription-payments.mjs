import assert from 'node:assert/strict';
import { handler as create } from '../netlify/functions/subscription-create.mjs';
import { handler as verify } from '../netlify/functions/subscription-verify.mjs';
process.env.SUPABASE_URL='https://example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY='mock-service-role';
process.env.PAYSTACK_SECRET_KEY='sk_live_mock';
process.env.URL='https://ads.example.test';
delete process.env.DEPLOY_PRIME_URL;
const customer='22222222-2222-4222-8222-222222222222',token='11111111-1111-4111-8111-111111111111';
let initialized=null,activated=null;
globalThis.fetch=async(url,options={})=>{
 const u=new URL(String(url));
 if(u.hostname==='example.supabase.co'&&u.pathname.endsWith('/rpc/aam_subscription_payment_create'))return new Response(JSON.stringify({reference:'aamsub1234567890123abcdef0123456789ab',customer_id:customer,days:3,amount_kobo:30000,fee_kobo:5000,total_kobo:35000,status:'pending'}),{status:200});
 if(u.hostname==='api.paystack.co'&&u.pathname.endsWith('/transaction/initialize')){initialized=JSON.parse(options.body);return new Response(JSON.stringify({status:true,data:{authorization_url:'https://checkout.paystack.com/test'}}),{status:200});}
 if(u.hostname==='example.supabase.co'&&u.pathname.endsWith('/aam_subscription_payments'))return new Response(JSON.stringify([{customer_id:customer,days:3,amount_kobo:30000,fee_kobo:5000,status:'pending'}]),{status:200});
 if(u.hostname==='example.supabase.co'&&u.pathname.endsWith('/bt_subscription_sessions'))return new Response(JSON.stringify([{customer_id:customer}]),{status:200});
 if(u.hostname==='api.paystack.co'&&u.pathname.includes('/transaction/verify/'))return new Response(JSON.stringify({status:true,data:{id:555,reference:'aamsub1234567890123abcdef0123456789ab',status:'success',amount:35000,currency:'NGN',metadata:{customer_id:customer,product:'All Ads Manager Daily Subscription',subscription_reference:'aamsub1234567890123abcdef0123456789ab',days:3,subscription_amount_kobo:30000,transaction_fee_kobo:5000}}}),{status:200});
 if(u.hostname==='example.supabase.co'&&u.pathname.endsWith('/rpc/aam_subscription_payment_activate')){activated=JSON.parse(options.body);return new Response(JSON.stringify({success:true,already_paid:false,days:3,expires_at:'2026-12-07T00:00:00Z'}),{status:200});}
 throw new Error('Unexpected mocked request '+u);
};
const created=await create({httpMethod:'POST',headers:{origin:'https://attacker.invalid'},body:JSON.stringify({token,days:3,email:'member@example.com'})});
assert.equal(created.statusCode,200);
const c=JSON.parse(created.body);assert.equal(c.total_payable_ngn,350);assert.equal(initialized.amount,'35000');
assert.equal(initialized.callback_url,'https://ads.example.test/subscription-payment-return.html?reference='+c.reference);
assert.equal(initialized.metadata.customer_id,customer);assert.equal(initialized.metadata.transaction_fee_kobo,5000);
const verified=await verify({httpMethod:'GET',queryStringParameters:{reference:'aamsub1234567890123abcdef0123456789ab',token}});
assert.equal(verified.statusCode,200);assert.equal(JSON.parse(verified.body).status,'success');assert.equal(activated.p_amount_kobo,35000);assert.equal(activated.p_metadata_days,3);
console.log('Daily subscription Paystack initialization, trusted callback URL, ₦100/day + ₦50 fee and server-side activation mock test passed.');
