import { boostr, json, accountMarkup, growthMarkup, naira } from './_247boostr.mjs';
const list = value => Array.isArray(value) ? value : [];
async function validSession(token) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(token)) return false;
  const base=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!base||!key)throw new Error('Supabase server configuration is missing.');
  const headers={apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:`Bearer ${key}`})};
  const stamp=encodeURIComponent(new Date().toISOString());
  const [customers,admins]=await Promise.all([
    fetch(`${base}/rest/v1/customer_sessions?select=token&token=eq.${encodeURIComponent(token)}&expires_at=gt.${stamp}&limit=1`,{headers}),
    fetch(`${base}/rest/v1/admin_sessions?select=token&token=eq.${encodeURIComponent(token)}&expires_at=gt.${stamp}&limit=1`,{headers})
  ]);
  if(!customers.ok||!admins.ok)throw new Error('Could not validate the account session.');
  const [c,a]=await Promise.all([customers.json(),admins.json()]);
  return (Array.isArray(c)&&c.length>0)||(Array.isArray(a)&&a.length>0);
}
const stockOf=item=>{const raw=item.available??item.stock??item.quantity_in_stock??item.count;if(raw==null||raw==='')return null;const n=Number(raw);return Number.isFinite(n)?Math.max(0,n):null;};
const platformOf=(item,categoryMap)=>{const raw=String(item.platform||item.category_name||item.category?.name||item.category||categoryMap.get(String(item.category_id||''))||'').trim();if(raw)return raw;const text=String(item.title||item.name||'').toLowerCase();return ['Instagram','TikTok','YouTube','Facebook','Twitter/X','Gmail','Outlook','Telegram'].find(x=>text.includes(x.toLowerCase()))||'Social media account';};
export async function handler(event){
 if(event.httpMethod!=='GET')return json(405,{ok:false,error:'Method not allowed.'});
 try{
  if(!await validSession(String(event.queryStringParameters?.token||'')))return json(401,{ok:false,error:'Please sign in again.'});
  const section=String(event.queryStringParameters?.section||'all');
  if(section==='number-prices'){
   const country=Number(event.queryStringParameters?.country),service=String(event.queryStringParameters?.service||'');
   if(!Number.isSafeInteger(country)||country<1||!service)return json(400,{ok:false,error:'Choose a country and verification service.'});
   const d=await boostr('vn_prices',{country,service});
   return json(200,{ok:true,tiers:list(d.tiers).map(x=>({price_ngn:Number.isFinite(Number(x.price_ngn))&&Number(x.price_ngn)>0?naira(Number(x.price_ngn)+4200):null,available:stockOf(x),count:stockOf(x)})),currency:'NGN'});
  }
  if(section==='rent-prices'){
   const country=event.queryStringParameters?.country,time=event.queryStringParameters?.time;
   const fields={};if(country)fields.country=Number(country);if(time)fields.time=Number(time);
   const d=await boostr('vn_rent_info',fields);
   return json(200,{ok:true,countries:list(d.countries),available_times:list(d.available_times),real_hours:d.real_hours,
    services:list(d.services).map(x=>({code:x.code,name:x.name||x.code,price_ngn:Number.isFinite(Number(x.price_ngn))&&Number(x.price_ngn)>0?naira(Number(x.price_ngn)+4200):null,available:stockOf(x)})),currency:'NGN'});
  }
  const results=await Promise.allSettled([boostr('services'),boostr('mp_categories'),boostr('mp_items'),boostr('vn_countries'),boostr('vn_services')]);
  const [growthResult,categoriesResult,accountsResult,countriesResult,numberServicesResult]=results;
  const growth=growthResult.status==='fulfilled'?growthResult.value:{services:[]};
  const categories=categoriesResult.status==='fulfilled'?categoriesResult.value:{categories:[]};
  const accounts=accountsResult.status==='fulfilled'?accountsResult.value:{items:[]};
  const countries=countriesResult.status==='fulfilled'?countriesResult.value:{countries:[]};
  const numberServices=numberServicesResult.status==='fulfilled'?numberServicesResult.value:{services:[]};
  const errors={growth:growthResult.status==='rejected'?growthResult.reason?.message:null,account_categories:categoriesResult.status==='rejected'?categoriesResult.reason?.message:null,accounts:accountsResult.status==='rejected'?accountsResult.reason?.message:null,number_countries:countriesResult.status==='rejected'?countriesResult.reason?.message:null,number_services:numberServicesResult.status==='rejected'?numberServicesResult.reason?.message:null};
  if(results.every(x=>x.status==='rejected'))return json(502,{ok:false,error:'The account catalogue is temporarily unavailable. Please try again shortly.',errors:Object.fromEntries(Object.entries(errors).map(([key,value])=>[key,!!value]))});
  const categoryMap=new Map(list(categories.categories).map(x=>[String(x.id),String(x.name||'')]));
  const accountItems=list(accounts.items).map(item=>{
   const platform=platformOf(item,categoryMap);
   const rawSupplier=naira(item.price),supplier=rawSupplier!==null&&rawSupplier>0?rawSupplier:null,markup=accountMarkup(platform,item.title||item.name),available=stockOf(item);
   return {id:String(item.id||''),title:String(item.title||item.name||'Social media account'),platform,description:String(item.description||''),
    followers_count:item.followers_count??item.followers??null,country:String(item.country||item.country_name||''),niche:String(item.niche||item.category_niche||''),age:String(item.age||item.account_age||''),original_email_included:typeof item.original_email_included==='boolean'?item.original_email_included:/^(yes|true|included)$/i.test(String(item.original_email_included??item.email_included??''))?true:/^(no|false|not included)$/i.test(String(item.original_email_included??item.email_included??''))?false:null,two_factor:String(item.two_factor||item.two_factor_status||''),profile_url:/^https:\/\//i.test(String(item.profile_url||item.url||''))?String(item.profile_url||item.url):'',image_url:/^https:\/\//i.test(String(item.image_url||item.profile_image_url||''))?String(item.image_url||item.profile_image_url):'',tutorial_url:/^https:\/\//i.test(String(item.tutorial_url||item.video_url||''))?String(item.tutorial_url||item.video_url):'',replacement_policy:String(item.replacement_policy||item.warranty||''),price_ngn:supplier===null||markup===null?null:naira(supplier+markup),available,in_stock:supplier!==null&&markup!==null&&available!==null&&available>0,price_pending:markup===null};
  });
  const growthServices=list(growth.services).map(item=>{
   const rawRate=naira(item.rate),rate=rawRate!==null&&rawRate>0?rawRate:null,markup=growthMarkup(item.platform,item.name),available=stockOf(item);
   return {id:String(item.service||item.id||''),name:String(item.name||'Growth service'),platform:String(item.platform||''),rate_ngn:rate,
    min:Number(item.min||1),max:Number(item.max||0),order_fee_ngn:markup,type:String(item.type||''),in_stock:rate!==null&&(available===null?Number(item.max||0)>0:available>0)};
  });
  return json(200,{ok:true,account_items:accountItems,account_categories:list(categories.categories),growth_services:growthServices,
   virtual_number_countries:list(countries.countries).map(x=>({id:Number(x.id),name:String(x.name||''),rent:!!x.rent})),
   virtual_number_services:list(numberServices.services).map(x=>({code:String(x.code),name:String(x.name||x.code)})),
   virtual_number_markup_ngn:4200,errors:Object.fromEntries(Object.entries(errors).map(([key,value])=>[key,!!value])),currency:'NGN'});
 }catch(error){const status=Number(error.status)>=400&&Number(error.status)<600?Number(error.status):502;return json(status,{ok:false,error:'Could not load available account services. Please try again shortly.'});}
}
