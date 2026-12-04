import assert from 'node:assert/strict';
import { handler } from '../netlify/functions/247boostr-order.mjs';
process.env.BOOSTR247_API_KEY='mock-only';
process.env.SUPABASE_URL='https://example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY='mock-service';
const token='123e4567-e89b-42d3-a456-426614174000';
let fixtures={},calls=[];
globalThis.fetch=async(url,options={})=>{
 const u=String(url);
 if(u.includes('/rest/v1/customer_sessions'))return new Response(JSON.stringify([{customer_id:'customer-1'}]),{status:200});
 if(u.includes('/rest/v1/rpc/')){const action=u.split('/').pop(),body=JSON.parse(options.body||'{}');calls.push({rpc:action,body});return new Response(JSON.stringify({success:true}),{status:200});}
 if(u.includes('247boostr.com/api/functions/userApi')){const body=JSON.parse(options.body);calls.push({action:body.action,body});const f=fixtures[body.action];if(typeof f==='function')return await f();if(f instanceof Response)return f;return new Response(JSON.stringify(f||{status:true}),{status:200});}
 throw new Error('Unexpected mock request '+u);
};
const call=async body=>handler({httpMethod:'POST',body:JSON.stringify({token,...body})});

fixtures={mp_items:{status:true,items:[{id:'acc-1',title:'Instagram 10K Account',platform:'Instagram',price:5000,available:2}]},mp_buy:{status:true,purchase_id:'pur-1',title:'Instagram 10K Account',accounts:['demo_user:demo_password'],quantity:1}};
calls=[];let result=await call({product_type:'account',item_id:'acc-1',expected_customer_price_ngn:7500});assert.equal(result.statusCode,200);let data=JSON.parse(result.body);assert.equal(data.order.status,'completed');assert.deepEqual(data.order.delivery_data.accounts,['demo_user:demo_password']);let reserve=calls.find(x=>x.rpc==='bt_247boostr_reserve_order');assert.equal(reserve.body.p_supplier_price_kobo,500000);assert.equal(reserve.body.p_markup_kobo,250000);assert.equal(reserve.body.p_customer_price_kobo,750000);assert.ok(calls.some(x=>x.rpc==='bt_247boostr_complete_order'));

fixtures={mp_items:{status:true,items:[{id:'acc-2',title:'Instagram 5K',platform:'Instagram',price:3000,available:0}]}};calls=[];result=await call({product_type:'account',item_id:'acc-2'});assert.equal(result.statusCode,409);assert.equal(calls.filter(x=>x.rpc==='bt_247boostr_reserve_order').length,0);

fixtures={mp_items:{status:true,items:[{id:'acc-price',title:'Instagram 10K',platform:'Instagram',price:5000,available:2}]}};calls=[];result=await call({product_type:'account',item_id:'acc-price',expected_customer_price_ngn:7400});assert.equal(result.statusCode,409);assert.equal(calls.filter(x=>x.rpc==='bt_247boostr_reserve_order').length,0);

fixtures={services:{status:true,services:[{service:'svc-ig',name:'Instagram Followers',platform:'Instagram',rate:50,min:100,max:1000}]},order:{status:true,order_id:'ord-1',api_order_id:'11',quantity:500,charge:25000}};calls=[];result=await call({product_type:'growth',service_id:'svc-ig',link:'https://instagram.com/example',quantity:500,expected_customer_price_ngn:25800});assert.equal(result.statusCode,200);reserve=calls.find(x=>x.rpc==='bt_247boostr_reserve_order');assert.equal(reserve.body.p_supplier_price_kobo,2500000);assert.equal(reserve.body.p_markup_kobo,80000);assert.equal(reserve.body.p_customer_price_kobo,2580000);

fixtures={vn_countries:{status:true,countries:[{id:16,name:'England'}]},vn_services:{status:true,services:[{code:'wa',name:'WhatsApp'}]},vn_prices:{status:true,tiers:[{price_ngn:338,count:10}]},vn_buy:{status:true,order_id:'vno-1',activation_id:123,phone:'+447000000000',expires_at:'2026-11-28T20:00:00Z'}};calls=[];result=await call({product_type:'number_activation',country:16,service:'wa',tier_index:0,expected_customer_price_ngn:4538});assert.equal(result.statusCode,200);reserve=calls.find(x=>x.rpc==='bt_247boostr_reserve_order');assert.equal(reserve.body.p_supplier_price_kobo,33800);assert.equal(reserve.body.p_markup_kobo,420000);assert.equal(reserve.body.p_customer_price_kobo,453800);const buy=calls.find(x=>x.action==='vn_buy');assert.equal(buy.body.max_price,338);

fixtures={vn_countries:{status:true,countries:[{id:16,name:'England'}]},vn_services:{status:true,services:[{code:'wa',name:'WhatsApp'}]},vn_rent_info:{status:true,services:[{code:'wa',price_ngn:6750,count:5}]},vn_rent:{status:true,order_id:'rent-1',rental_id:99,phone:'+447000000001',rental_type:'rent_service',duration_hours:168,expires_at:'2026-12-05T00:00:00Z'}};calls=[];result=await call({product_type:'number_rental',country:16,time:168,rental_type:'rent_service',service:'wa',expected_customer_price_ngn:10950});assert.equal(result.statusCode,200);reserve=calls.find(x=>x.rpc==='bt_247boostr_reserve_order');assert.equal(reserve.body.p_supplier_price_kobo,675000);assert.equal(reserve.body.p_markup_kobo,420000);assert.equal(reserve.body.p_customer_price_kobo,1095000);const rent=calls.find(x=>x.action==='vn_rent');assert.equal(rent.body.expected_cost_ngn,6750);assert.equal(rent.body.rental_type,'rent_service');

fixtures={mp_items:{status:true,items:[{id:'acc-3',title:'Instagram 10K',platform:'Instagram',price:5000,available:1}]},mp_buy:new Response(JSON.stringify({status:false,message:'OUT_OF_STOCK'}),{status:400})};calls=[];result=await call({product_type:'account',item_id:'acc-3',expected_customer_price_ngn:7500});assert.equal(result.statusCode,502);assert.ok(calls.some(x=>x.rpc==='bt_247boostr_refund_order'));

fixtures={mp_items:{status:true,items:[{id:'acc-4',title:'Instagram 10K',platform:'Instagram',price:5000,available:1}]},mp_buy:async()=>{throw new Error('network timeout')}};calls=[];result=await call({product_type:'account',item_id:'acc-4',expected_customer_price_ngn:7500});assert.equal(result.statusCode,202);assert.ok(calls.some(x=>x.rpc==='bt_247boostr_complete_order'&&x.body.p_status==='pending'));assert.equal(calls.some(x=>x.rpc==='bt_247boostr_refund_order'),false);
console.log('247Boostr account, growth, number pricing, stock and refund mock tests passed. No live supplier calls or wallet charges were made.');
