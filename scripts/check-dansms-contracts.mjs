import assert from 'node:assert/strict';
import { dansms } from '../netlify/functions/_dansms.mjs';
import {
  DANSMS_WHATSAPP_PRICES_NGN,
  DANSMS_ACCOUNT_PRICE_RULES_NGN,
  DANSMS_SERVICE_PRICES_NGN,
  DANSMS_LEGACY_COUNTRY_IDS,
  dansmsWhatsAppPrice
} from '../netlify/functions/_dansms-pricing.mjs';

process.env.DANSMS_API_KEY = 'mock-only-not-a-real-key';
process.env.SUPABASE_URL='https://example.supabase.co';process.env.SUPABASE_SERVICE_ROLE_KEY='mock-service';
let seenUrl = '';
globalThis.fetch = async (url) => {
  if(String(url).includes('/rpc/bt_dansms_consume_api_rate_limit'))return new Response('true',{status:200});
  seenUrl = String(url);
  return new Response('ACCESS_NUMBER:12345:+15551234567', { status: 200 });
};
const success = await dansms('getNumber', { service: 'wa', country: 187 });
assert.equal(success, 'ACCESS_NUMBER:12345:+15551234567');
assert.ok(seenUrl.startsWith('https://api.dansms.com/api/v1/handler?'));
assert.ok(seenUrl.includes('action=getNumber'));
assert.ok(seenUrl.includes('api_key=mock-only-not-a-real-key'));

const errors = {
  BAD_KEY: 502, BAD_ACTION: 502, BAD_SERVICE: 409, BAD_STATUS: 502,
  NO_BALANCE: 503, NO_NUMBERS: 409, NO_ACTIVATION: 404,
  ACCESS_DISABLED: 409, TOO_MANY_REQUESTS: 429, ERROR_SQL: 502,
  ERROR_PROVIDER: 503
};
for (const [code, status] of Object.entries(errors)) {
  globalThis.fetch = async (url) => String(url).includes('/rpc/bt_dansms_consume_api_rate_limit')?new Response('true',{status:200}):new Response(code + ': simulated provider error', { status: 200 });
  await assert.rejects(() => dansms('getStatus', { id: 'mock' }), error => error.providerCode === code && error.status === status);
}
let providerCalled=false;globalThis.fetch=async(url)=>{if(String(url).includes('/rpc/bt_dansms_consume_api_rate_limit'))return new Response('false',{status:200});providerCalled=true;return new Response('STATUS_WAIT_CODE',{status:200});};await assert.rejects(()=>dansms('getStatus',{id:'mock'}),error=>error.status===429&&error.providerCode==='TOO_MANY_REQUESTS');assert.equal(providerCalled,false,'rate limit must block the provider call');

const expected = { US:6300, CA:7500, GB:6500, DE:17000, IT:10000, DK:16200 };
for (const [country, finalPrice] of Object.entries(expected)) {
  const row = DANSMS_WHATSAPP_PRICES_NGN[country];
  assert.equal(row.customer, finalPrice);
  assert.equal(row.markup, 500);
  assert.equal(row.supplier + row.markup, row.customer);
  assert.equal(dansmsWhatsAppPrice(country).customer, finalPrice);
}
for (const row of Object.values(DANSMS_ACCOUNT_PRICE_RULES_NGN)) {
  assert.equal(row.markup, 500);
  assert.equal(row.supplier + row.markup, row.customer);
}
assert.equal(dansmsWhatsAppPrice('FR').customer, null, 'unknown country price must not be guessed');
assert.equal(DANSMS_SERVICE_PRICES_NGN.US.wa.customer,6300);
assert.equal(DANSMS_SERVICE_PRICES_NGN.US.tg,undefined,'Telegram remains disabled until an approved NGN price exists');
assert.equal(DANSMS_LEGACY_COUNTRY_IDS.US,187);
assert.equal(DANSMS_LEGACY_COUNTRY_IDS.IN,22);
const orderSource=(await import('node:fs')).readFileSync(new URL('../netlify/functions/dansms-order-create.mjs',import.meta.url),'utf8');
assert.ok(orderSource.includes('DANSMS_SERVICE_PRICES_NGN[country]?.[code.toLowerCase()]'));
assert.ok(orderSource.includes("dansms('getNumber',{service:code,country:countryId})"));
const statusSource=(await import('node:fs')).readFileSync(new URL('../netlify/functions/dansms-order-status.mjs',import.meta.url),'utf8');
assert.ok(statusSource.includes("dansms('setStatus',{id:order.activation_id,status:6})"));
const rateSql=(await import('node:fs')).readFileSync(new URL('../supabase/migrations/20261128210000_dansms_global_rate_limit_and_poll_cooldown.sql',import.meta.url),'utf8');assert.ok(rateSql.includes('v_count,0)<=60'));assert.ok(rateSql.includes("interval '3 seconds'"));
console.log('DanSMS mock API, provider error mapping, global 60/min rate guard, 3-second polling cooldown, +₦500 price, and Telegram pricing gate contracts passed. No live supplier requests were made.');
