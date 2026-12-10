import test from 'node:test';
import assert from 'node:assert/strict';
import { handler } from '../movie-studio-stane-chat.mjs';

const token='11111111-1111-4111-8111-111111111111';
test('STANE rejects requests without a valid administrator session',async()=>{
 const old=globalThis.fetch;let called=false;
 globalThis.fetch=async()=>{called=true;return new Response('[]',{status:200});};
 try{const r=await handler({httpMethod:'POST',body:JSON.stringify({token:'invalid',messages:[{role:'user',content:'Hello STANE'}]})});assert.equal(r.statusCode,401);assert.equal(called,false);}
 finally{globalThis.fetch=old;}
});
test('STANE uses the configured private OpenAI key and returns a chat reply',async()=>{
 const oldFetch=globalThis.fetch,oldEnv={url:process.env.SUPABASE_URL,key:process.env.SUPABASE_SERVICE_ROLE_KEY,openai:process.env.OPENAI_API_KEY};
 process.env.SUPABASE_URL='https://studio-test.supabase.co';process.env.SUPABASE_SERVICE_ROLE_KEY='server-only-test-service-role-key';process.env.OPENAI_API_KEY='test-openai-key';
 globalThis.fetch=async(url,options={})=>{
  const target=String(url);
  if(target.includes('/rest/v1/admin_sessions'))return new Response(JSON.stringify([{token}]),{status:200});
  if(target.includes('/rest/v1/aam_ai_studio_provider_secrets'))return new Response('[]',{status:200});
  if(target==='https://api.openai.com/v1/responses'){
   assert.equal(options.headers.Authorization,'Bearer test-openai-key');
   const body=JSON.parse(options.body);assert.match(body.instructions,/You are STANE/);assert.match(body.instructions,/EXISTING PROJECT CONTEXT/);assert.match(body.instructions,/Amara/);assert.equal(body.input.at(-1).role,'user');
   return new Response(JSON.stringify({output_text:'Hello. I am STANE, your Movie Studio assistant.'}),{status:200});
  }
  throw new Error('Unexpected request '+target);
 };
 try{
  const r=await handler({httpMethod:'POST',body:JSON.stringify({token,project_title:'Test project',project_context:JSON.stringify({characters:{Amara:{appearance:'Reference character'}}}),messages:[{role:'user',content:'Hello STANE'}]})});
  const data=JSON.parse(r.body);assert.equal(r.statusCode,200);assert.equal(data.ok,true);assert.match(data.reply,/I am STANE/);
 }finally{
  globalThis.fetch=oldFetch;
  for(const [name,value] of Object.entries({SUPABASE_URL:oldEnv.url,SUPABASE_SERVICE_ROLE_KEY:oldEnv.key,OPENAI_API_KEY:oldEnv.openai})){if(value===undefined)delete process.env[name];else process.env[name]=value;}
 }
});
