import assert from 'node:assert/strict';
import {handler} from '../netlify/functions/voicechange-customer.mjs';
process.env.SUPABASE_URL='https://example.supabase.co';process.env.SUPABASE_SERVICE_ROLE_KEY='sb_secret_test';
const token='11111111-1111-4111-8111-111111111111',voice='female-0';let previewRow=null,providerJobs=0,uploaded=false;
const old=globalThis.fetch;
globalThis.fetch=async(input,options={})=>{
 const u=String(input),method=options.method||'GET';
 if(u.includes('/rest/v1/customer_sessions'))return new Response(JSON.stringify([{customer_id:'22222222-2222-4222-8222-222222222222'}]));
 if(u.includes('/rest/v1/aam_social_profiles'))return new Response(JSON.stringify([{adult_confirmed_at:'2026-01-01T00:00:00Z'}]));
 if(u.includes('/rest/v1/aam_provider_api_keys'))return new Response(JSON.stringify([{api_key:'private-provider-key'}]));
 if(u.includes('/rest/v1/aam_voicechange_voice_previews')&&method==='GET')return new Response(JSON.stringify(previewRow?[previewRow]:[]));
 if(u.includes('/rest/v1/aam_voicechange_voice_previews')&&method==='POST'){const b=JSON.parse(options.body);previewRow={...b};return new Response('[]');}
 if(u.includes('/rest/v1/aam_voicechange_voice_previews')&&method==='PATCH'){previewRow={...previewRow,...JSON.parse(options.body)};return new Response('[]');}
 if(u.endsWith('/api/v1/voices'))return new Response(JSON.stringify({voices:[...Array.from({length:7},(_,i)=>({id:'male-'+i,name:'Male '+i,gender:'male'})),...Array.from({length:7},(_,i)=>({id:'female-'+i,name:'Female '+i,gender:'female'}))]}));
 if(u.endsWith('/api/v1/jobs')&&method==='POST'){providerJobs++;assert.equal(JSON.parse(options.body).kind,'tts');assert.equal(JSON.parse(options.body).text,'Hello, how are you? I hope you are having a wonderful day.');return new Response(JSON.stringify({id:'33333333-3333-4333-8333-333333333333',status:'queued'}));}
 if(u.endsWith('/api/v1/jobs/33333333-3333-4333-8333-333333333333'))return new Response(JSON.stringify({id:'33333333-3333-4333-8333-333333333333',status:'finished',audio_url:'https://provider.example/sample.wav'}));
 if(u==='https://provider.example/sample.wav')return new Response(Buffer.from('sample-audio'),{headers:{'content-type':'audio/wav'}});
 if(u.includes('/storage/v1/object/aam-social-voice/voice-previews/')){uploaded=true;return new Response('{}');}
 if(u.includes('/storage/v1/object/sign/aam-social-voice/'))return new Response(JSON.stringify({signedURL:'https://signed.example/sample.wav'}));
 throw Error('Unexpected fetch '+method+' '+u);
};
try{
 let invalid=await handler({httpMethod:'POST',body:JSON.stringify({token,action:'preview',voice_id:'unlisted-voice'})});assert.equal(invalid.statusCode,400);assert.equal(providerJobs,0);
 let r=await handler({httpMethod:'POST',body:JSON.stringify({token,action:'preview',voice_id:voice})}),d=JSON.parse(r.body);assert.equal(r.statusCode,200);assert.equal(d.status,'processing');
 r=await handler({httpMethod:'POST',body:JSON.stringify({token,action:'preview_status',voice_id:voice})});d=JSON.parse(r.body);assert.equal(r.statusCode,200);assert.equal(d.status,'ready');assert.equal(d.audio_url,'https://signed.example/sample.wav');assert.equal(uploaded,true);assert.equal(providerJobs,1);
 r=await handler({httpMethod:'POST',body:JSON.stringify({token,action:'preview',voice_id:voice})});d=JSON.parse(r.body);assert.equal(d.status,'ready');assert.equal(d.audio_url,'https://signed.example/sample.wav');assert.equal(providerJobs,1);
 assert.equal(JSON.stringify(d).includes('private-provider-key'),false);
 console.log('Voice sample preview tests passed: authenticated TTS preview, private storage, cached replay, and provider key secrecy.');
}finally{globalThis.fetch=old;}
