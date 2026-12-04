import assert from 'node:assert/strict';
import { handler } from '../netlify/functions/social-video-interactions.mjs';
process.env.SUPABASE_URL='https://example.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY='mock-service-role';
const token='11111111-1111-4111-8111-111111111111',customer='22222222-2222-4222-8222-222222222222',video='pixabay:123456';
function response(data,status=200){return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});}
globalThis.fetch=async(url,options={})=>{
 const u=new URL(String(url));const path=u.pathname.replace('/rest/v1/','');
 if(path==='customer_sessions')return response([{customer_id:customer}]);
 if(path==='rpc/bt_social_external_video_interactions_get')return response({video_id:video,liked:false,like_count:5,comment_count:2,comments:[{id:'comment-0',customer_id:customer,body:'Nice',display_name:'Test Member'}]});
 if(path==='rpc/bt_social_external_video_toggle_like')return response({ok:true,liked:true,like_count:6});
 if(path==='rpc/bt_social_external_video_add_comment')return response({ok:true,comment:{id:'comment-1',customer_id:customer,video_id:video,body:'Great clip',display_name:'Test Member'},comment_count:3});
 throw new Error('Unexpected mock URL: '+u);
};
const get=await handler({httpMethod:'GET',queryStringParameters:{token,video_id:video}});
assert.equal(get.statusCode,200);let body=JSON.parse(get.body);assert.equal(body.liked,false);assert.equal(body.like_count,5);assert.equal(body.comment_count,2);assert.equal(body.comments[0].display_name,'Test Member');
const like=await handler({httpMethod:'POST',body:JSON.stringify({token,video_id:video,action:'toggle_like'})});assert.equal(like.statusCode,200);body=JSON.parse(like.body);assert.equal(body.liked,true);assert.equal(body.like_count,6);
const comment=await handler({httpMethod:'POST',body:JSON.stringify({token,video_id:video,action:'comment',body:'Great clip'})});assert.equal(comment.statusCode,200);body=JSON.parse(comment.body);assert.equal(body.comment.body,'Great clip');assert.equal(body.comment_count,3);
const bad=await handler({httpMethod:'POST',body:JSON.stringify({token,video_id:video,action:'comment',body:' '})});assert.equal(bad.statusCode,400);
console.log('Pixabay video interactions GET, atomic like toggle, comment create, exact counts and validation mock tests passed. No live Supabase calls were made.');
