import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const portal=readFileSync(new URL('../public/shipping-portal.html',import.meta.url),'utf8');
const tracking=readFileSync(new URL('../public/shipment-track.html',import.meta.url),'utf8');
const backend=readFileSync(new URL('../netlify/functions/shipping-portal.mjs',import.meta.url),'utf8');
const migration=readFileSync(new URL('../supabase/migrations/20261210101500_shipping_external_carrier_tracking.sql',import.meta.url),'utf8');
assert.ok(portal.includes('id="externalTrackingNumber"'),'Shipment form must accept a real carrier waybill number.');
assert.ok(portal.includes("external_tracking_number:$('externalTrackingNumber').value"),'Form must submit the waybill number.');
assert.ok(portal.includes("externalTrackingNumber:'external_tracking_number'"),'Existing shipments must load their saved waybill number.');
assert.ok(portal.includes('name="external_tracking_number"'),'Manager must be able to edit the carrier waybill number.');
assert.ok(portal.includes("external_tracking_number:String(data.get('external_tracking_number')||'').trim()"),'Manager updates must submit the waybill number.');
assert.ok(backend.includes('const external_tracking_number=clean(b.external_tracking_number,100)'),'Backend must sanitize external waybill numbers.');
assert.ok(backend.includes('description, external_tracking_number, origin_country'),'Backend must persist waybill numbers on creation.');
assert.ok(backend.includes('external_tracking_number:payload.external_tracking_number'),'Customer edit must persist waybill numbers.');
assert.ok(backend.includes('reason,external_tracking_number,progress'),'Manager update must persist waybill numbers.');
assert.ok(backend.includes('external_tracking_number,expected_date'),'Public tracking response must expose the external waybill number.');
assert.ok(tracking.includes('https://www.dhl.com/global-en/home/tracking.html?tracking-id='),'DHL link must use DHL official tracking.');
assert.ok(tracking.includes('https://www.fedex.com/fedextrack/?trknbr='),'FedEx link must use FedEx official tracking.');
assert.ok(tracking.includes('Open official '),'Tracking page must label external links clearly.');
assert.ok(migration.includes('add column if not exists external_tracking_number'),'Migration must be safe to re-run.');
assert.ok(backend.includes('process.env.SHIPPING_ALLOWED_ORIGINS'),'Payment return origins must be restricted to configured site origins.');
assert.ok(backend.includes('candidate.origin)) return safeFallback'),'Untrusted Origin headers must not control Paystack callback destinations.');
assert.ok(backend.includes("tx?.status!=='success'"),'A shipment must not be created until Paystack reports success.');
assert.ok(backend.includes('Number(tx.amount)!==500000'),'Payment verification must check the exact NGN 5,000 amount.');
assert.ok(backend.includes('existingByPayment'),'Payment verification must check for an already-created shipment before creating another.');
assert.ok(backend.includes('payment_reference:reference'),'Created shipments must retain the payment reference for retry-safe reconciliation.');
assert.ok(backend.includes('carrier=${encodeURIComponent(payment.carrier)}&track='),'Retry tracking links must preserve the selected carrier.');
for (const [label,html] of [['shipping portal',portal],['tracking page',tracking]]) {
  for (const match of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)) {
    if (match[1].trim()) new Function(match[1]);
  }
}
console.log('Shipping external carrier waybill storage, official tracking links, migration and inline JavaScript syntax passed.');
