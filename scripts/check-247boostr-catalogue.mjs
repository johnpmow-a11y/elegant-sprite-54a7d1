import assert from 'node:assert/strict';
import { handler } from '../netlify/functions/247boostr-catalogue.mjs';
process.env.BOOSTR247_API_KEY = 'test-only';
process.env.SUPABASE_URL = 'https://example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only';
const adminToken = '123e4567-e89b-42d3-a456-426614174000';
const fixtures = {
  services: { status: true, services: [
    { service: 'ig', name: 'Instagram Followers', platform: 'Instagram', rate: 50, min: 10, max: 1000 },
    { service: 'tk', name: 'TikTok Views', platform: 'TikTok', rate: 25, min: 10, max: 1000 },
    { service: 'fb', name: 'Facebook Likes', platform: 'Facebook', rate: 20, min: 10, max: 1000 }
  ] },
  mp_categories: { status: true, categories: [{ id: 'ig', name: 'Instagram Accounts' }] },
  mp_items: { status: true, items: [
    { id: 'a', title: 'Instagram 10K', platform: 'Instagram', price: 5000, available: 2 },
    { id: 'b', title: 'TikTok profile', platform: 'TikTok', price: 3000, available: 0 }
  ] },
  vn_countries: { status: true, countries: [{ id: 16, name: 'England' }] },
  vn_services: { status: true, services: [{ code: 'wa', name: 'WhatsApp' }] }
};
globalThis.fetch = async (url, options = {}) => {
  if (String(url).includes('/rest/v1/admin_sessions')) return new Response(JSON.stringify([{ token: adminToken }]), { status: 200, headers: { 'content-type': 'application/json' } });
  const body = JSON.parse(options.body);
  return new Response(JSON.stringify(fixtures[body.action]), { status: 200, headers: { 'content-type': 'application/json' } });
};
const denied = await handler({ httpMethod: 'GET', queryStringParameters: {} });
assert.equal(denied.statusCode, 401);
const result = await handler({ httpMethod: 'GET', queryStringParameters: { token: adminToken } });
assert.equal(result.statusCode, 200);
const data = JSON.parse(result.body);
assert.equal(data.account_items[0].customer_price_ngn, 7500);
assert.equal(data.account_items[1].customer_price_ngn, 6800);
assert.equal(data.account_items[1].in_stock, false);
assert.equal(data.account_items[0].in_stock, true);
assert.equal(data.growth_services[0].customer_price_ngn, 50);
assert.equal(data.growth_services[0].markup_ngn, 800);
assert.equal(data.growth_services[1].customer_price_ngn, 25);
assert.equal(data.growth_services[1].markup_ngn, 1000);
assert.equal(data.growth_services[2].customer_price_ngn, 20);
assert.equal(data.growth_services[2].markup_ngn, 2000);
console.log('247Boostr catalogue mapping and stock checks passed.');
