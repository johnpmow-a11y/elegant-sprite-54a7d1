import test from 'node:test';
import assert from 'node:assert/strict';
import { handler } from './movie-studio-claude-chat.mjs';

const token='11111111-1111-4111-8111-111111111111';

test('Movie Studio Claude chat requires a valid administrator session',async()=>{
 const response=await handler({httpMethod:'POST',body:JSON.stringify({token:'not-a-session',messages:[{role:'user',content:'Hello'}]})});
 assert.equal(response.statusCode,401);
 assert.match(JSON.parse(response.body).error,/administrator session/i);
});

test('Movie Studio Claude chat does not call Anthropic until a key is configured',async()=>{
 const originalFetch=globalThis.fetch;
 const old={url:process.env.SUPABASE_URL,key:process.env.SUPABASE_SERVICE_ROLE_KEY,anthropic:process.env.ANTHROPIC_API_KEY};
 process.env.SUPABASE_URL='https://example.supabase.co';
 process.env.SUPABASE_SERVICE_ROLE_KEY='test-service-role-key';
 delete process.env.ANTHROPIC_API_KEY;
 let anthropicCalled=false;
 globalThis.fetch=async(url)=>{
  const target=String(url);
  if(target.includes('/rest/v1/admin_sessions'))return new Response(JSON.stringify([{token}]),{status:200});
  if(target.includes('/rest/v1/aam_ai_studio_provider_secrets'))return new Response('[]',{status:200});
  if(target.startsWith('https://api.anthropic.com/')){anthropicCalled=true;return new Response('{}',{status:500});}
  throw new Error('Unexpected fetch: '+target);
 };
 try{
  const response=await handler({httpMethod:'POST',body:JSON.stringify({token,messages:[{role:'user',content:'Show my projects'}]})});
  assert.equal(response.statusCode,503);
  assert.match(JSON.parse(response.body).error,/Anthropic API key/i);
  assert.equal(anthropicCalled,false);
 }finally{
  globalThis.fetch=originalFetch;
  if(old.url===undefined)delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=old.url;
  if(old.key===undefined)delete process.env.SUPABASE_SERVICE_ROLE_KEY;else process.env.SUPABASE_SERVICE_ROLE_KEY=old.key;
  if(old.anthropic===undefined)delete process.env.ANTHROPIC_API_KEY;else process.env.ANTHROPIC_API_KEY=old.anthropic;
 }
});


test('Movie Studio Claude chat uses the current Sonnet default and returns a real API response', async () => {
 const originalFetch=globalThis.fetch;
 const old={url:process.env.SUPABASE_URL,key:process.env.SUPABASE_SERVICE_ROLE_KEY,anthropic:process.env.ANTHROPIC_API_KEY,model:process.env.MOVIE_STUDIO_CLAUDE_MODEL};
 process.env.SUPABASE_URL='https://example.supabase.co';
 process.env.SUPABASE_SERVICE_ROLE_KEY='test-service-role-key';
 process.env.ANTHROPIC_API_KEY='sk-ant-test-key';
 delete process.env.MOVIE_STUDIO_CLAUDE_MODEL;
 let apiCalled=false;
 globalThis.fetch=async(url,options={})=>{
  const target=String(url);
  if(target.includes('/rest/v1/admin_sessions'))return new Response(JSON.stringify([{token}]),{status:200});
  if(target.includes('/rest/v1/aam_ai_studio_provider_secrets'))return new Response('[]',{status:200});
  if(target==='https://api.anthropic.com/v1/messages'){
   apiCalled=true;
   assert.equal(options.headers['x-api-key'],'sk-ant-test-key');
   const payload=JSON.parse(options.body);
   assert.equal(payload.model,'claude-sonnet-5-5');
   assert.equal(payload.max_tokens,1800);
   assert.equal(payload.messages.at(-1).content,'Check my Studio.');
   return new Response(JSON.stringify({content:[{type:'text',text:'Claude chat is responding.'}]}),{status:200});
  }
  throw new Error('Unexpected fetch: '+target);
 };
 try{
  const response=await handler({httpMethod:'POST',body:JSON.stringify({token,messages:[{role:'user',content:'Check my Studio.'}]})});
  const result=JSON.parse(response.body);
  assert.equal(response.statusCode,200);
  assert.equal(result.reply,'Claude chat is responding.');
  assert.equal(result.model,'claude-sonnet-5-5');
  assert.equal(apiCalled,true);
 }finally{
  globalThis.fetch=originalFetch;
  if(old.url===undefined)delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=old.url;
  if(old.key===undefined)delete process.env.SUPABASE_SERVICE_ROLE_KEY;else process.env.SUPABASE_SERVICE_ROLE_KEY=old.key;
  if(old.anthropic===undefined)delete process.env.ANTHROPIC_API_KEY;else process.env.ANTHROPIC_API_KEY=old.anthropic;
  if(old.model===undefined)delete process.env.MOVIE_STUDIO_CLAUDE_MODEL;else process.env.MOVIE_STUDIO_CLAUDE_MODEL=old.model;
 }
});
