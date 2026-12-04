import fs from 'node:fs';
import assert from 'node:assert/strict';
const source=fs.readFileSync(new URL('../netlify/functions/nexotp-order-create.mjs',import.meta.url),'utf8');
assert.match(source,/supplierRequestStarted=true;placed=await supplier\('\/orders'/,'Supplier request must be marked started before the order call');
assert.match(source,/if\(!o\.id\)[\s\S]*?status:'supplier_pending'[\s\S]*?return json\(202/,'A successful but incomplete supplier response must remain pending');
assert.doesNotMatch(source,/if\(!o\.id\)\{await db\('rpc\/bt_nexotp_refund_order'/,'Missing supplier order IDs must not trigger an automatic refund');
assert.match(source,/reference&&\(providerOrderId\|\|supplierRequestStarted\)/,'Unexpected errors after the supplier request starts must be reconciled, not refunded');
console.log('NexOTP uncertain supplier outcome checks passed.');
