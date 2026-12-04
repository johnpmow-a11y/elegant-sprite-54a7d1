const json=(statusCode,body,cache='public, max-age=0, s-maxage=86400, stale-while-revalidate=86400')=>({statusCode,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':cache,'X-Content-Type-Options':'nosniff'},body:JSON.stringify(body)});
const clean=(v,n=160)=>String(v??'').replace(/[\u0000-\u001f]/g,' ').trim().slice(0,n);
const CATEGORY_TERMS={
 nigerian_comedy:'Nigerian comedy skit',
 african_comedy:'African comedy skit',
 world_comedy:'funny comedy short film',
 ai_videos:'AI generated video',
 addictive_drama:'short drama film'
};
const CATEGORY_LABELS={nigerian_comedy:'Nigerian Comedy',african_comedy:'African Comedy',world_comedy:'World Comedy',ai_videos:'AI Videos',addictive_drama:'Addictive Drama'};
function https(value){try{const u=new URL(String(value||''));return u.protocol==='https:'&&(u.hostname==='pixabay.com'||u.hostname.endsWith('.pixabay.com'))?u.toString():null;}catch{return null;}}
async function pixabay(term,page,perPage,key){
 const params=new URLSearchParams({key,q:term,per_page:String(perPage),page:String(page),order:'latest',safesearch:'true',video_type:'all'});
 const response=await fetch('https://pixabay.com/api/videos/?'+params.toString(),{headers:{Accept:'application/json'},signal:AbortSignal.timeout(12000)});
 const data=await response.json().catch(()=>({}));
 if(!response.ok||data?.total===undefined)throw new Error('Pixabay video discovery failed.');
 const items=(Array.isArray(data.hits)?data.hits:[]).map(hit=>{
  const videos=hit.videos||{},rendition=videos.small||videos.medium||videos.tiny||videos.large||{};
  const videoUrl=https(rendition.url);
  if(!hit.id||!videoUrl||!videoUrl.toLowerCase().includes('.mp4')||Number(hit.duration||0)>1200)return null;
  const creator=clean(hit.user||'Pixabay creator',100),tags=clean(hit.tags||'Entertainment video',220);
  return {id:'pixabay:'+String(hit.id),source:'Pixabay',title:tags.split(',').slice(0,3).join(' · ')||'Entertainment video',creator,description:tags,thumbnail:https(rendition.thumbnail)||https(videos.tiny?.thumbnail)||https(hit.userImageURL),videoUrl,duration:Number(hit.duration||0),format:'video',publishedAt:null,credit:'Pixabay · '+creator,category:null};
 }).filter(Boolean);
 return {items,hasMore:Number(data.total||0)>page*perPage};
}
export async function handler(event){
 if(event.httpMethod==='OPTIONS')return json(204,{},'no-store');
 if(event.httpMethod!=='GET')return json(405,{error:'Method not allowed.'},'no-store');
 const q=event.queryStringParameters||{},term=clean(q.q,100),category=Object.hasOwn(CATEGORY_TERMS,String(q.category||''))?String(q.category):'',mode=q.mode==='search'?'search':'feed',forceRefresh=q.refresh==='1',limit=Math.max(4,Math.min(12,Number.parseInt(q.limit||'8',10)||8)),page=Math.max(1,Math.min(100,Number.parseInt(q.page||'1',10)||1)),key=process.env.PIXABAY_API_KEY;
 const cache=forceRefresh?'no-store':'public, max-age=0, s-maxage=86400, stale-while-revalidate=86400';
 if(!key)return json(200,{mode,query:term,category,items:[],providers:[{name:'Pixabay',available:false,count:0,hasMore:false}],hasMore:false,partial:true,message:'Pixabay video source is not configured.'},'no-store');
 try{
  const selected=term?[{key:'search',term}]:category?[{key:category,term:CATEGORY_TERMS[category]}]:Object.entries(CATEGORY_TERMS).map(([key,term])=>({key,term}));
  const perPage=term||category?Math.max(limit,8):Math.max(3,Math.ceil(limit/selected.length));
  const results=await Promise.all(selected.map(async item=>({key:item.key,...await pixabay(item.term,page,perPage,key)})));
  const unique=[...new Map(results.flatMap(result=>result.items.map(item=>({...item,category:result.key==='search'?category:result.key}))).map(item=>[item.id,item])).values()];
  const items=unique.slice(0,limit),hasMore=results.some(result=>result.hasMore);
  const providers=[{name:'Pixabay',available:items.length>0,count:items.length,hasMore}];
  return json(200,{mode,query:term,category,category_label:CATEGORY_LABELS[category]||'All Videos',items,providers,hasMore,partial:items.length===0},cache);
 }catch(e){return json(200,{mode,query:term,category,items:[],providers:[{name:'Pixabay',available:false,count:0,hasMore:false}],hasMore:false,partial:true,message:'Pixabay videos are temporarily unavailable.'},'no-store');}
}
