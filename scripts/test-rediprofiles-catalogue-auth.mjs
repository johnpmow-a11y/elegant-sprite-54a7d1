import assert from 'node:assert/strict';
import { handler } from '../netlify/functions/rediprofiles-catalogue.mjs';
process.env.SUPABASE_URL='https://example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY='mock-service-role';
process.env.REDIPROFILES_API_KEY='mock-supplier-key';
const customerToken='123e4567-e89b-42d3-a456-426614174000';
const adminToken='123e4567-e89b-42d3-a456-426614174001';
let supplierCalls=0;
globalThis.fetch=async(input,options={})=>{
 const url=String(input);
 if(url.includes('/rest/v1/customer_sessions'))return new Response(JSON.stringify(url.includes(encodeURIComponent(customerToken))?[{token:customerToken}]:[]),{status:200});
 if(url.includes('/rest/v1/admin_sessions'))return new Response(JSON.stringify(url.includes(encodeURIComponent(adminToken))?[{token:adminToken}]:[]),{status:200});
 if(url.includes('rediprofiles.com/api/v1/services/')){supplierCalls++;assert.equal(options.headers['X-API-Key'],'mock-supplier-key');return new Response(JSON.stringify([{id:1,name:'Instagram account',price_ngn:1000,category_name:'Instagram'}]),{status:200});}
 if(url.includes('rediprofiles.com/api/v1/categories/')){supplierCalls++;return new Response(JSON.stringify([{id:1,name:'Instagram'}]),{status:200});}
 throw new Error('Unexpected fetch '+url);
};
let result=await handler({httpMethod:'GET',queryStringParameters:{}});assert.equal(result.statusCode,401);assert.equal(supplierCalls,0);
result=await handler({httpMethod:'GET',queryStringParameters:{token:'123e4567-e89b-42d3-a456-426614174002'}});assert.equal(result.statusCode,401);assert.equal(supplierCalls,0);
result=await handler({httpMethod:'GET',queryStringParameters:{token:customerToken}});assert.equal(result.statusCode,200);let data=JSON.parse(result.body);assert.equal(data.services[0].customer_price_ngn,1700);assert.equal(supplierCalls,2);
result=await handler({httpMethod:'GET',queryStringParameters:{token:adminToken}});assert.equal(result.statusCode,200);assert.equal(supplierCalls,4);
console.log('Account catalogue session-auth tests passed: unauthenticated requests are blocked; customer and admin sessions are accepted; supplier key remains server-side.');
