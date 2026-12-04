import assert from 'node:assert/strict';
import { handler } from '../netlify/functions/webrtc-ice-servers.mjs';
process.env.SUPABASE_URL='https://example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY='mock-only';
process.env.METERED_APP_NAME='aam-test';
process.env.METERED_TURN_API_KEY='credential-scoped-mock';
const token='123e4567-e89b-42d3-a456-426614174000';
const ice=[
 {urls:'stun:stun.relay.metered.ca:80'},
 {urls:'turn:global.relay.metered.ca:80',username:'mock-user',credential:'mock-pass'},
 {urls:'javascript:alert(1)'}
];
let relayCalls=0;
globalThis.fetch=async (url)=>{
 const u=String(url);
 if(u.includes('/rest/v1/customer_sessions'))return new Response('[]',{status:200});
 if(u.includes('/rest/v1/admin_sessions'))return new Response(JSON.stringify([{token}]),{status:200});
 if(u.includes('.metered.live/api/v1/turn/credentials')){relayCalls++;return new Response(JSON.stringify(ice),{status:200});}
 throw new Error('Unexpected mock request: '+u);
};
const denied=await handler({httpMethod:'POST',body:JSON.stringify({token:'not-a-token'})});
assert.equal(denied.statusCode,401);
const result=await handler({httpMethod:'POST',body:JSON.stringify({token})});
assert.equal(result.statusCode,200);
const data=JSON.parse(result.body);
assert.equal(data.provider,'free_open_relay');
assert.equal(data.iceServers.length,2);
assert.equal(relayCalls,1);
console.log('WebRTC free TURN authentication and ICE filtering checks passed. No live TURN request was made.');
