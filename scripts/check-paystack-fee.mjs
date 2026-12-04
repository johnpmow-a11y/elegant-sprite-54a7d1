import assert from 'node:assert/strict';
import { handler as walletCreate } from '../netlify/functions/paystack-create.mjs';
import { handler as coinCreate } from '../netlify/functions/social-coin-create.mjs';
import { handler as adminWalletCreate } from '../netlify/functions/admin-wallet-create.mjs';
import { handler as adsUnlockCreate } from '../netlify/functions/ads-unlock-create.mjs';
process.env.PAYSTACK_SECRET_KEY='sk_live_mock_only';
process.env.SUPABASE_URL='https://example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY='mock-service-key';
process.env.DEPLOY_PRIME_URL='https://example.test';
const token='123e4567-e89b-42d3-a456-426614174000';
const calls=[];
globalThis.fetch=async (url,options={})=>{
 const u=String(url);
 if(u.includes('/rest/v1/customer_sessions'))return new Response(JSON.stringify([{customer_id:'cust-1'}]),{status:200});
 if(u.includes('/rest/v1/admin_sessions'))return new Response(JSON.stringify([{token}]),{status:200});
 if(u.includes('/rest/v1/aam_ad_unlocks')&&options.method!=='POST')return new Response('[]',{status:200});
 if(u.includes('/rest/v1/aam_social_profiles'))return new Response(JSON.stringify([{adult_confirmed_at:'2026-01-01T00:00:00Z'}]),{status:200});
 if(u.includes('/rest/v1/wallet_deposits')||u.includes('/rest/v1/aam_social_coin_payments')||u.includes('/rest/v1/service_payments')||u.includes('/rest/v1/admin_wallet_deposits')||u.includes('/rest/v1/aam_ad_unlocks')){calls.push({url:u,body:JSON.parse(options.body||'[]')});return new Response('',{status:201});}
 if(u.includes('/rest/v1/customers'))return new Response(JSON.stringify([{name:'Test Customer'}]),{status:200});
 if(u.includes('/rest/v1/ads_manager_push_subscriptions'))return new Response('[]',{status:200});
 if(u==='https://api.paystack.co/transaction/initialize'){const body=JSON.parse(options.body);calls.push({url:u,body});return new Response(JSON.stringify({status:true,data:{authorization_url:'https://paystack.test/checkout'}}),{status:200});}
 throw new Error('Unexpected mocked fetch: '+u);
};
const wallet=await walletCreate({httpMethod:'POST',headers:{host:'example.test'},body:JSON.stringify({token,email:'user@example.com',amount:100,method:'card'})});
assert.equal(wallet.statusCode,200);
const walletInit=calls.find(x=>x.url==='https://api.paystack.co/transaction/initialize');
assert.equal(walletInit.body.amount,'15000');
assert.equal(JSON.parse(wallet.body).total_payable_ngn,150);
const walletRow=calls.find(x=>x.url.includes('/wallet_deposits'));
assert.equal(walletRow.body[0].amount_kobo,10000);
assert.equal(walletRow.body[0].fee_kobo,5000);

calls.length=0;
const tooSmall=await coinCreate({httpMethod:'POST',headers:{host:'example.test'},body:JSON.stringify({token,email:'user@example.com',amount:99,method:'card'})});
assert.equal(tooSmall.statusCode,400);
assert.equal(calls.length,0);
const coins=await coinCreate({httpMethod:'POST',headers:{host:'example.test'},body:JSON.stringify({token,email:'user@example.com',amount:100,method:'bank_transfer'})});
assert.equal(coins.statusCode,200);
const coinInit=calls.find(x=>x.url==='https://api.paystack.co/transaction/initialize');
assert.equal(coinInit.body.amount,'15000');
const coinRow=calls.find(x=>x.url.includes('/aam_social_coin_payments'));
assert.equal(coinRow.body[0].amount_kobo,10000);
assert.equal(coinRow.body[0].fee_kobo,5000);
assert.equal(JSON.parse(coins.body).coins,100);
assert.equal(JSON.parse(coins.body).total_payable_ngn,150);

const serviceCreateSource=(await import('node:fs')).readFileSync(new URL('../netlify/functions/paystack-service-create.mjs',import.meta.url),'utf8');
assert.match(serviceCreateSource,/feeKobo=5000,paystackAmountKobo=amount\*100\+feeKobo/);
assert.match(serviceCreateSource,/fee_kobo:feeKobo/);
assert.match(serviceCreateSource,/amount:String\(paystackAmountKobo\)/);
const serviceVerifySource=(await import('node:fs')).readFileSync(new URL('../netlify/functions/paystack-service-verify.mjs',import.meta.url),'utf8');
assert.match(serviceVerifySource,/amount_kobo\)\+Number\(rows\[0\]\.fee_kobo\|\|0\)/);

calls.length=0;
const adminWallet=await adminWalletCreate({httpMethod:'POST',headers:{host:'example.test'},body:JSON.stringify({token,email:'admin@example.com',amount:100})});
assert.equal(adminWallet.statusCode,200);
const adminWalletInit=calls.find(x=>x.url==='https://api.paystack.co/transaction/initialize');
assert.equal(adminWalletInit.body.amount,'15000');
const adminWalletRow=calls.find(x=>x.url.includes('/admin_wallet_deposits'));
assert.equal(adminWalletRow.body[0].fee_kobo,5000);

calls.length=0;
const unlock=await adsUnlockCreate({httpMethod:'POST',headers:{host:'example.test'},body:JSON.stringify({token,email:'user@example.com',method:'card',platform:'facebook'})});
assert.equal(unlock.statusCode,200);
const unlockInit=calls.find(x=>x.url==='https://api.paystack.co/transaction/initialize');
assert.equal(unlockInit.body.amount,'305000');
const unlockRow=calls.find(x=>x.url.includes('/aam_ad_unlocks')&&x.body);
assert.equal(unlockRow.body.fee_kobo,5000);

const adminAppleSource=(await import('node:fs')).readFileSync(new URL('../netlify/functions/admin-apple-create.mjs',import.meta.url),'utf8');
assert.match(adminAppleSource,/feeKobo=5000,paystackAmountKobo=15000/);
const webhookSource=(await import('node:fs')).readFileSync(new URL('../netlify/functions/paystack-webhook.mjs',import.meta.url),'utf8');
assert.match(webhookSource,/coinOrder\.amount_kobo\)\+Number\(coinOrder\.fee_kobo\|\|0\)/);
assert.match(webhookSource,/order\.amount_kobo\)\+Number\(order\.fee_kobo\|\|0\)/);
for (const file of ['paystack-verify.mjs','social-coin-verify.mjs','paystack-service-verify.mjs','admin-wallet-verify.mjs','admin-apple-verify.mjs','ads-unlock-create.mjs']) {
 const source=(await import('node:fs')).readFileSync(new URL('../netlify/functions/'+file,import.meta.url),'utf8');
 assert.match(source,/fee_kobo|feeKobo|transaction_fee/);
}
assert.match(webhookSource,/purchase\.amount_kobo\)\+Number\(purchase\.fee_kobo\|\|0\)/);

const signupSql=(await import('node:fs')).readFileSync(new URL('../supabase/migrations/20261128130000_social_signup_free_coins_ten.sql',import.meta.url),'utf8');
assert.match(signupSql,/values\(new\.id,10,10,0\)/);
const feeSql=(await import('node:fs')).readFileSync(new URL('../supabase/migrations/20261128140000_paystack_fee_and_coin_minimum.sql',import.meta.url),'utf8');
assert.match(feeSql,/amount_kobo \+ coalesce\(d\.fee_kobo,0\)/);
assert.match(feeSql,/amount_kobo\+coalesce\(v_payment\.fee_kobo,0\)/);
console.log('Paystack wallet, Money Coin, Admin Wallet, ad-unlock fee/minimum mock and verification contract checks passed. No live Paystack calls were made.');
