import fs from 'node:fs';
import assert from 'node:assert/strict';
const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const helper = read('../netlify/functions/_site-origin.mjs');
assert.match(helper, /process\.env\.DEPLOY_PRIME_URL \|\| process\.env\.URL/);
assert.match(helper, /parsed\.protocol !== 'https:'/);
assert.match(helper, /parsed\.username \|\| parsed\.password/);
for (const file of [
  '../netlify/functions/paystack-create.mjs',
  '../netlify/functions/admin-wallet-create.mjs',
  '../netlify/functions/paystack-service-create.mjs',
  '../netlify/functions/social-coin-create.mjs',
  '../netlify/functions/admin-apple-create.mjs',
  '../netlify/functions/ads-unlock-create.mjs',
  '../netlify/functions/subscription-create.mjs'
]) {
  const source = read(file);
  assert.match(source, /siteOrigin\(\)/, `${file} must use trusted configured site origin`);
  assert.ok(!source.includes('event.headers.origin') && !source.includes('event.headers.host'), `${file} must not trust request Origin/Host`);
}
console.log('Paystack callback origin hardening contract passed.');
