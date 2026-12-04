import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { handler } from '../netlify/functions/dansms-my-orders.mjs';
process.env.SUPABASE_URL='https://example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY='mock-service';
const token='123e4567-e89b-42d3-a456-426614174000';
let rows=[];
globalThis.fetch=async(url)=>{
 const u=String(url);
 if(u.includes('/rest/v1/customer_sessions'))return new Response(JSON.stringify([{customer_id:'cust-1'}]),{status:200});
 if(u.includes('/rest/v1/dansms_orders?select='))return new Response(JSON.stringify(rows),{status:200});
 throw new Error('Unexpected mock request '+u);
};
rows=[
 {wallet_reference:'active-1',service_name:'WhatsApp',status:'waiting',customer_charge_kobo:630000,activation_id:'act-1'},
 {wallet_reference:'done-1',service_name:'WhatsApp',status:'received',customer_charge_kobo:630000,activation_id:'act-2'},
 {wallet_reference:'refund-1',service_name:'WhatsApp',status:'refunded',customer_charge_kobo:630000,activation_id:'act-3'}
];
const r=await handler({httpMethod:'GET',queryStringParameters:{token}});assert.equal(r.statusCode,200);
const orders=JSON.parse(r.body).orders;assert.equal(orders[0].customer_price_ngn,6300);assert.equal(orders[0].terminal,false);assert.equal(orders[1].terminal,true);assert.equal(orders[2].terminal,true);
const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
assert.ok(html.includes("Boolean(d.terminal)||['cancelled','canceled','refunded','failed','expired','received']"),'active polling stops for terminal outcomes');
assert.ok(html.includes("o.activation_id&&!o.terminal"),'history does not offer refresh for terminal orders');
console.log('DanSMS order-history pricing and terminal UI contract checks passed.');
