import fs from 'node:fs';
import assert from 'node:assert/strict';
const webhook = fs.readFileSync(new URL('../netlify/functions/paystack-webhook.mjs', import.meta.url), 'utf8');
const apple = fs.readFileSync(new URL('../netlify/functions/admin-apple-verify.mjs', import.meta.url), 'utf8');
for (const marker of [
  'All Ads Manager Social Coins',
  'ADS Manager service purchase',
  'All Ads Manager admin-only apple fruit',
  'All Ads Manager Admin Wallet',
  'ADS Manager wallet deposit'
]) assert.ok(webhook.includes(marker), `Webhook must validate ${marker} metadata`);
assert.match(webhook, /service_payment_reference/);
assert.match(webhook, /credited_amount_kobo/);
assert.match(webhook, /transaction_fee_kobo/);
assert.match(webhook, /wallet_deposits\?select=customer_id,amount_kobo,fee_kobo/);
assert.match(webhook, /aam_ad_unlocks\?select=customer_id,attempt_id,status,amount_kobo,fee_kobo,platform,payment_method/);
assert.match(webhook, /expiresAt=new Date\(paidAt.getTime\(\)\+20\*60\*1000\)/);
assert.match(apple, /All Ads Manager admin-only apple fruit/);
assert.match(apple, /credited_amount_kobo/);
console.log('Paystack webhook and Apple return metadata validation contract passed.');
