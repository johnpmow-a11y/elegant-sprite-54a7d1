import {json,dansms} from './_dansms.mjs';
import {customerSession} from './_nexotp.mjs';
import {DANSMS_WHATSAPP_PRICES_NGN,DANSMS_SERVICE_PRICES_NGN,DANSMS_LEGACY_COUNTRY_IDS} from './_dansms-pricing.mjs';

const COUNTRY_NAMES={US:'United States',CA:'Canada',GB:'United Kingdom',DE:'Germany',IT:'Italy',DK:'Denmark',IN:'India'};
const COUNTRIES=Object.entries(COUNTRY_NAMES).map(([code,name])=>({code,name,id:DANSMS_LEGACY_COUNTRY_IDS[code]??null,customer_price_ngn:DANSMS_WHATSAPP_PRICES_NGN[code]?.customer??null}));
export async function handler(event){
 if(event.httpMethod!=='GET')return json(405,{error:'Method not allowed.'});
 try{
  const token=String(event.queryStringParameters?.token||'');
  if(!await customerSession(token))return json(401,{error:'Please log in again.'});
  const countryRaw=String(event.queryStringParameters?.country||'US').toUpperCase();
  const country=COUNTRIES.find(x=>x.code===countryRaw);
  if(!country)return json(400,{error:'Choose a supported country.'});
  if(!country.id){return json(200,{country:country.code,countries:COUNTRIES,services:[{service_code:'wa',name:'WhatsApp',available:null,customer_price_ngn:country.customer_price_ngn,orderable:false,availability_note:'Supplier country ID is not yet verified; purchasing is disabled.'}]});}
  const data=await dansms('getServicesAndCost',{country:country.id});
  const catalogue=data&&typeof data==='object'?data:{};
  const services=Object.entries(catalogue).map(([code,item])=>{
   const name=String(item?.name||item?.service||(code==='wa'?'WhatsApp':code));
   const fixed=DANSMS_SERVICE_PRICES_NGN[country.code]?.[code.toLowerCase()]||null;
   return {service_code:String(code),name,country:country.code,available:Number(item?.count||0),
    customer_price_ngn:fixed?.customer??null,orderable:Boolean(fixed&&Number(item?.count||0)>0),availability_note:fixed?(Number(item?.count||0)>0?'':'Out of stock'):'Naira customer price is not configured for this service'};
  });
  return json(200,{country:country.code,countries:COUNTRIES,services});
 }catch(e){return json(e.status||502,{error:e.message||'Could not load DanSMS services.',provider_code:e.providerCode||null});}
}
