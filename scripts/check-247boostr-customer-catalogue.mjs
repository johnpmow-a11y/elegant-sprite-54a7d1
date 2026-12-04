import assert from 'node:assert/strict';
import { handler } from '../netlify/functions/247boostr-customer-catalogue.mjs';
process.env.BOOSTR247_API_KEY='mock-only-secret';process.env.SUPABASE_URL='https://example.supabase.co';process.env.SUPABASE_SERVICE_ROLE_KEY='mock-service';
const token='123e4567-e89b-42d3-a456-426614174000';
const fixtures={
 services:{status:true,services:[{service:'ig',name:'Instagram Followers',platform:'Instagram',rate:50,min:100,max:10000},{service:'tk',name:'TikTok Views',platform:'TikTok',rate:20,min:50,max:5000}]},
 mp_categories:{status:true,categories:[{id:'ig',name:'Instagram Accounts'}]},
 mp_items:{status:true,items:[{id:'a',title:'Instagram 10K',platform:'Instagram',price:5000,available:2,original_email_included:true,niche:'fashion',profile_url:'https://instagram.com/example'},{id:'b',title:'TikTok account',platform:'TikTok',price:3000,available:0},{id:'c',title:'Unlisted account type',platform:'Other',price:2000,available:5}]},
 vn_countries:{status:true,countries:[{id:16,name:'England',rent:true}]},vn_services:{status:true,services:[{code:'wa',name:'WhatsApp'}]},
 vn_prices:{status:true,tiers:[{price_ngn:338,count:12}]},vn_rent_info:{status:true,countries:[16],available_times:[4,168],services:[{code:'full',price_ngn:6750,count:5}]}
};
globalThis.fetch=async(url,options={})=>{const u=String(url);if(u.includes('/rest/v1/customer_sessions'))return new Response(JSON.stringify([{token}]),{status:200});if(u.includes('/rest/v1/admin_sessions'))return new Response('[]',{status:200});if(u.includes('247boostr.com/api/functions/userApi')){const b=JSON.parse(options.body);return new Response(JSON.stringify(fixtures[b.action]),{status:200});}throw new Error('Unexpected mock request '+u);};
let result=await handler({httpMethod:'GET',queryStringParameters:{}});assert.equal(result.statusCode,401);
result=await handler({httpMethod:'GET',queryStringParameters:{token}});assert.equal(result.statusCode,200);let d=JSON.parse(result.body);assert.equal(d.account_items[0].price_ngn,7500);assert.equal(d.account_items[0].original_email_included,true);assert.equal(d.account_items[0].niche,'fashion');assert.equal(d.account_items[0].profile_url,'https://instagram.com/example');assert.equal(d.account_items[1].in_stock,false);assert.equal(d.account_items[2].price_ngn,null);assert.equal(d.account_items[2].in_stock,false);assert.equal(d.account_items[2].price_pending,true);assert.equal(d.growth_services[0].rate_ngn,50);assert.equal(d.growth_services[0].order_fee_ngn,800);assert.equal(d.virtual_number_markup_ngn,4200);assert.ok(!JSON.stringify(d).includes('mock-only-secret'));
result=await handler({httpMethod:'GET',queryStringParameters:{token,section:'number-prices',country:'16',service:'wa'}});assert.equal(result.statusCode,200);d=JSON.parse(result.body);assert.equal(d.tiers[0].price_ngn,4538);assert.equal(d.tiers[0].count,12);
result=await handler({httpMethod:'GET',queryStringParameters:{token,section:'rent-prices',country:'16',time:'168'}});assert.equal(result.statusCode,200);d=JSON.parse(result.body);assert.equal(d.services[0].price_ngn,10950);
console.log('247Boostr customer catalogue, markup, stock and virtual-number price tests passed.');
