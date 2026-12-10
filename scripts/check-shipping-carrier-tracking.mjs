import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const portal=readFileSync(new URL('../public/shipping-portal.html',import.meta.url),'utf8');
const tracking=readFileSync(new URL('../public/shipment-track.html',import.meta.url),'utf8');
const backend=readFileSync(new URL('../netlify/functions/shipping-portal.mjs',import.meta.url),'utf8');
const email=readFileSync(new URL('../netlify/functions/send-shipping-email.mjs',import.meta.url),'utf8');
const copyPage=readFileSync(new URL('../public/copy-tracking.html',import.meta.url),'utf8');

// A shipment receives one generated tracking number. Customers and managers
// may update shipment details/status, but cannot type over or replace that number.
for (const [label,source] of [['customer portal',portal],['tracking page',tracking],['shipping API',backend]]) {
  assert.ok(!/external_tracking_number|externalTrackingNumber|waybill/i.test(source),`${label} must not expose a separate editable carrier number.`);
}
assert.ok(portal.includes('Tracking Number'),'Customer-facing portal must call it Tracking Number.');
assert.ok(portal.includes("const link='/shipment-track.html?carrier='+encodeURIComponent(carrier)+'&track='+encodeURIComponent(s.public_token)"),'Customer copy link must open the correct carrier-branded tracking page.');
assert.ok(portal.includes('Copy tracking link')&&!portal.includes('>Track</a>'),'Customer dashboard should provide the permanent link to share without embedding the recipient tracking page.');
assert.ok(portal.includes('data-manager-edit="${s.id}"')&&portal.includes("action:'manager_shipment_update'"),'Manager must be able to edit shipment details separately from tracking updates.');
assert.ok(backend.includes("action==='manager_shipment_update'")&&backend.includes('tracking_number:current.tracking_code'),'Manager detail edits must preserve the original generated tracking number and public token.');
assert.ok(backend.includes('vehicle_type:vehicleType')&&backend.includes('destination_state:destinationState'),'Manager editor must persist transport type and destination region.');
assert.ok(backend.includes('history.push')&&backend.includes('current_state:currentState'),'Manager editor must append a dated tracking-history event with current region.');
assert.ok(portal.includes('shippingVehicleBack')&&portal.includes('shippingVehicleForward')&&portal.includes('shippingVehicleProgress'),'Manager editor must provide vehicle movement controls and a position slider.');
assert.ok(portal.includes('SHIPPING_EDITOR_REGIONS')&&portal.includes('shippingCurrentState')&&portal.includes('shippingDestinationState'),'Manager editor must provide country-dependent state/province selectors.');
assert.ok(portal.includes('countries-browser@3.0.1')&&portal.includes('getCountries()')&&portal.includes('getStatesOfCountry'),'Manager editor must load the complete global country and region catalogue.');
assert.ok(portal.includes('ODbL-1.0'),'Global location dataset attribution must be visible in the editor.');
assert.ok(!portal.includes('data-edit=')&&!portal.includes('data-manage='),'Customer view must not expose editing or manager-only tracking controls.');
assert.ok(backend.includes("if(action==='update')return json(403"),'Customer sessions must not be allowed to edit shipments.');
assert.ok(tracking.includes('Tracking Number'),'Public tracking page must call it Tracking Number.');
assert.ok(tracking.includes("await new Promise(resolve=>setTimeout(resolve,5000))"),'Public tracking must hold the branded welcome screen for five seconds before showing shipment details.');
assert.ok(tracking.includes("s.customer_name")&&tracking.includes("s.created_at")&&tracking.includes("please wait while we prepare your tracking information"),'Welcome screen must greet the registered recipient and show the shipment registration date.');
assert.ok(tracking.includes('id="trackingCodeInput"')&&tracking.includes('TRACK MY SHIPMENT')&&tracking.includes('expectedCode=clean(s.tracking_code)'), 'After the welcome screen, customers must be able to enter their tracking number; the secure link must validate it before revealing shipment details.');
assert.ok(tracking.includes("color:'#13864d',weight:6")&&tracking.includes("tile.openstreetmap.org")&&tracking.includes("tile.openstreetmap.fr/hot")&&tracking.includes("Nearby map area:")&&tracking.includes("origin_country||s.originCountry"),'The shipment page must use real interactive world-map tiles with a green route and detailed map layer.');
assert.ok(!tracking.includes('fast-route-map.png')&&!tracking.includes('World map fallback'),'The tracking map must never replace the interactive map with a static demo image.');
assert.ok(tracking.includes('MPB WORLD MAP')&&tracking.includes('L.control.layers')&&tracking.includes('L.control.scale'),'The map must be labelled MPB and expose visible map layers and distance scale.');
assert.ok(tracking.includes('map.fitBounds(routePoints')&&tracking.includes('minZoom:2,maxZoom:18'),'The map must frame the shipment route while retaining zoomable surrounding geography.');
assert.ok(tracking.includes('Country borders, neighbouring countries, cities and mapped landmarks'),'The map must identify the real geographic context shown by its map tiles.');
assert.ok(tracking.includes("s.vehicle_type==='airplane'?'✈️':s.vehicle_type==='ship'?'🚢':'🚚'"),'Map vehicle marker must match airplane, ship or road transport type.');
assert.ok(backend.includes('function newTracking(carrier)'),'Tracking number must be generated by the server.');
assert.ok(backend.includes('tracking_code,public_token'),'Shipment creation must persist its generated tracking number.');
assert.ok(backend.includes('tracking_code,public_token'),'The generated tracking number must remain associated with the private tracking link.');
const managerUpdate=backend.slice(backend.indexOf("const id=clean(b.id,64)"),backend.indexOf("const session=await sessionFor"));
assert.ok(managerUpdate.includes('body:JSON.stringify(patch)')&&managerUpdate.includes('history,updated_at'),'Manager detail edits must persist the complete allowlisted editor fields and tracking history.');
assert.ok(!managerUpdate.includes('tracking_code:'),'Manager updates must never accept a replacement tracking number.');
const customerUpdate=backend.slice(backend.indexOf("if(action==='update')"),backend.indexOf("return json(400,{error:'Unknown shipping action.'})"));
assert.ok(!customerUpdate.includes('tracking_code:'),'Customer edits must never replace the generated tracking number.');

// Carrier email output has distinct brand palettes and a real HTML layout.
for (const carrier of ['nsl','dhl','fedex']) assert.ok(email.includes(`${carrier}:{name:`),'Email sender must have a separate ${carrier} brand profile.');
assert.ok(email.includes('text-align:center') && email.includes('<table role="presentation"'),'Shipment emails must use a structured HTML email design.');
assert.ok(email.includes('cid:national-way-email-logo')&&email.includes('cid:shipping-route-banner')&&email.includes('attachments'),'National Way email must embed its logo and shipment artwork inline.');
assert.ok(email.includes("'nw-email-logo.jpg'")&&email.includes("'nw-cargo-aircraft.jpg'"),'National Way email must use the original logo and aircraft photo supplied in the ZIP.');
assert.ok(email.includes('copy-tracking.html?code=')&&email.includes('COPY TRACKING NUMBER'),'Shipment email must include the copy-number action from the reference design.');
assert.ok(copyPage.includes('navigator.clipboard.writeText(code)')&&copyPage.includes('shipment-track.html?carrier='),'Copy page must copy the number and open the correct carrier tracking page.');
assert.ok(copyPage.includes('DHL Delivery')&&copyPage.includes('FedEx Delivery')&&copyPage.includes('National Way Delivery Logistics'),'Copy page must use the selected carrier identity.');
assert.ok(email.includes('cid:shipment-parcel-photo')&&email.includes('DHL')&&email.includes('Fed'),'Email template must support parcel imagery and separate carrier identities.');
assert.ok(email.includes('Tracking Number'),'Emails must label the immutable value Tracking Number.');

// Payment safeguards: do not create until Paystack confirms the exact amount.
assert.ok(backend.includes('process.env.SHIPPING_ALLOWED_ORIGINS'),'Payment return origins must be restricted to configured site origins.');
assert.ok(backend.includes('candidate.origin)) return safeFallback'),'Untrusted Origin headers must not control Paystack callback destinations.');
assert.ok(backend.includes("tx?.status!=='success'"),'A shipment must not be created until Paystack reports success.');
assert.ok(backend.includes('Number(tx.amount)!==500000'),'Payment verification must check the exact NGN 5,000 amount.');
assert.ok(backend.includes('existingByPayment'),'Payment verification must check for an already-created shipment before creating another.');
assert.ok(backend.includes('payment_reference:reference'),'Created shipments must retain the payment reference for retry-safe reconciliation.');
assert.ok(backend.includes('carrier=${encodeURIComponent(payment.carrier)}&track='),'Retry tracking links must preserve the selected carrier.');

for (const [label,html] of [['shipping portal',portal],['tracking page',tracking],['copy tracking page',copyPage]]) {
  const scripts=html.split('<script').slice(1).map(block=>block.split('</script>')[0].replace(/^[^>]*>/,''));
  for (const script of scripts) if (script.trim()) new Function(script);
}
console.log('Immutable tracking number, carrier-branded email, payment safeguards and inline JavaScript syntax passed.');
