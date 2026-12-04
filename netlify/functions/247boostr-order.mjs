import { randomUUID } from 'node:crypto';
import { boostr, json, accountMarkup, growthMarkup } from './_247boostr.mjs';

const env={base:()=>process.env.SUPABASE_URL,key:()=>process.env.SUPABASE_SERVICE_ROLE_KEY};
async function db(path,options={}){const {base,key}=env;if(!base()||!key())throw new Error('Supabase server configuration is missing.');const headers={apikey:key(),...(key().startsWith('sb_secret_')?{}:{Authorization:`Bearer ${key()}`}),'Content-Type':'application/json',...(options.headers||{})};const r=await fetch(`${base()}/rest/v1/${path}`,{...options,headers,signal:AbortSignal.timeout(15000)});const d=await r.json().catch(()=>[]);if(!r.ok)throw new Error(d.message||d.error||'Database request failed.');return d;}
async function rpc(name,args){return db(`rpc/${name}`,{method:'POST',body:JSON.stringify(args)});}
const list=x=>Array.isArray(x)?x:[];
const moneyKobo=value=>{const n=Number(value);return Number.isFinite(n)&&n>0?Math.round(n*100):null;};
const isHttps=value=>{try{return new URL(String(value)).protocol==='https:';}catch{return false;}};
function orderErrorStatus(error){return Number(error?.status)>=400&&Number(error?.status)<500?Number(error.status):502;}
// Only documented hard rejections are safe to refund immediately. Rate limits, conflicts, timeouts and gateway errors may hide a successful supplier-side order.
function isDefinitiveSupplierRejection(error){return [400,401,403,404,422].includes(Number(error?.status));}
async function reserve(token,orderRef,productType,itemId,name,supplierNgn,markupNgn,quantity=1,targetLink=null,expectedPrice=null){
 const supplierKobo=moneyKobo(supplierNgn),markupKobo=Math.round(Number(markupNgn)*100),customerKobo=supplierKobo===null?null:supplierKobo+markupKobo;
 if(supplierKobo===null||!Number.isSafeInteger(customerKobo)||customerKobo<=0)throw new Error('The supplier price is not available in naira. No money has been deducted.');
 if(expectedPrice===null||moneyKobo(expectedPrice)!==customerKobo){const error=new Error('The live price changed. Refresh the catalogue and review the new total before purchasing.');error.code='PRICE_CHANGED';throw error;}
 await rpc('bt_247boostr_reserve_order',{p_token:token,p_order_ref:orderRef,p_product_type:productType,p_supplier_item_id:itemId||null,p_service_name:name,p_supplier_price_kobo:supplierKobo,p_markup_kobo:markupKobo,p_customer_price_kobo:customerKobo,p_quantity:quantity,p_target_link:targetLink});
 return {supplierKobo,markupKobo,customerKobo};
}
async function complete(orderRef,supplierOrderId,status,delivery,supplierResponse){
 await rpc('bt_247boostr_complete_order',{p_order_ref:orderRef,p_supplier_order_id:supplierOrderId==null?null:String(supplierOrderId),p_status:status,p_delivery_data:delivery??null,p_supplier_response:supplierResponse??null});
}
async function refund(orderRef,reason){await rpc('bt_247boostr_refund_order',{p_order_ref:orderRef,p_reason:String(reason||'Supplier rejected order')});}
async function pending(orderRef,error){await complete(orderRef,null,'pending',{reconciliation:'pending'},{message:error?.message||'Supplier confirmation pending',http_status:error?.status||null});}

export async function handler(event){
 if(event.httpMethod==='GET'){
  try{const token=String(event.queryStringParameters?.token||'');if(!/^[0-9a-f-]{36}$/i.test(token))return json(401,{ok:false,error:'Please sign in again.'});const orders=await rpc('bt_customer_247boostr_orders_get',{p_token:token});return json(200,{ok:true,orders:list(orders)});}catch(e){return json(401,{ok:false,error:e.message?.includes('SESSION')?'Your login session has expired.':'Could not load your orders.'});}
 }
 if(event.httpMethod!=='POST')return json(405,{ok:false,error:'Method not allowed.'});
 let orderRef=null,token='',supplierAccepted=false,serviceName='247Boostr order',delivery=null,supplierOrderId=null,supplierResult=null;
 try{
  const body=JSON.parse(event.body||'{}');token=String(body.token||'');
  if(!/^[0-9a-f-]{36}$/i.test(token))return json(401,{ok:false,error:'Please sign in again.'});
  const sessions=await db(`customer_sessions?select=customer_id&token=eq.${encodeURIComponent(token)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&limit=1`);
  if(!sessions.length)return json(401,{ok:false,error:'Your login session has expired.'});
  const type=String(body.product_type||'');orderRef=`aam247-${Date.now()}-${randomUUID().replace(/-/g,'').slice(0,16)}`;
  let reservation, status='pending';

  if(type==='account'){
   const itemId=String(body.item_id||'');if(!itemId)return json(400,{ok:false,error:'Choose an account product.'});
   const catalogue=await boostr('mp_items',body.category_id?{category_id:String(body.category_id)}:{}),item=list(catalogue.items).find(x=>String(x.id)===itemId);
   if(!item)return json(409,{ok:false,error:'This account listing is no longer available. Refresh the catalogue.'});
   const available=Number(item.available??item.stock??0);if(!Number.isFinite(available)||available<1)return json(409,{ok:false,error:'This account is out of stock. It will appear again when the supplier restocks it.'});
   const supplierPrice=Number(item.price);if(!Number.isFinite(supplierPrice)||supplierPrice<=0)return json(409,{ok:false,error:'The supplier has not provided a valid Naira price.'});
   const platform=String(item.platform||item.category_name||'');serviceName=String(item.title||item.name||'Social media account');
   if(/\bvpn\b/i.test([platform,item.category_name,item.title,item.name].filter(Boolean).join(' ')))return json(409,{ok:false,error:'This VPN listing is held in the separate VPN category until its Supplier 2 retail markup is confirmed.'});
   const markup=accountMarkup(platform,serviceName);if(markup===null)return json(409,{ok:false,error:'This account category does not have an approved retail markup yet, so it is not available for customer purchase.'});reservation=await reserve(token,orderRef,'account',itemId,serviceName,supplierPrice,markup,1,null,body.expected_customer_price_ngn);
   try{supplierResult=await boostr('mp_buy',{item_id:itemId,quantity:1});}
   catch(error){if(!isDefinitiveSupplierRejection(error)){await pending(orderRef,error);return json(202,{ok:false,pending:true,order_ref:orderRef,message:'Supplier confirmation is pending. Your wallet debit is held safely; do not place the order again.'});}try{await refund(orderRef,error.message);return json(502,{ok:false,refunded:true,error:'The account supplier rejected the purchase. Your wallet has been refunded.'});}catch(refundError){try{await complete(orderRef,null,'refund_pending',null,{refund_error:refundError.message,supplier_error:error.message});}catch(_){}return json(202,{ok:false,pending:true,refund_pending:true,order_ref:orderRef,message:'The supplier rejected the order, but the wallet refund needs reconciliation. Do not retry this purchase.'});}}
   supplierAccepted=true;const accounts=list(supplierResult.accounts);supplierOrderId=supplierResult.purchase_id||null;
   if(accounts.length){delivery={accounts,title:supplierResult.title||serviceName,quantity:supplierResult.quantity||1};status='completed';}
   else{delivery={purchase_id:supplierOrderId||null};status='pending';}
  }else if(type==='growth'){
   const serviceId=String(body.service_id||''),link=String(body.link||'').trim(),quantity=Number(body.quantity);
   if(!serviceId||!isHttps(link)||!Number.isSafeInteger(quantity)||quantity<1)return json(400,{ok:false,error:'Enter a valid public HTTPS profile/post link and quantity.'});
   const catalogue=await boostr('services'),item=list(catalogue.services).find(x=>String(x.service||x.id)===serviceId);
   if(!item||Number(item.max||0)<1)return json(409,{ok:false,error:'This growth service is unavailable.'});
   const min=Number(item.min||1),max=Number(item.max||0);if(quantity<min||quantity>max)return json(400,{ok:false,error:`Choose a quantity from ${min.toLocaleString()} to ${max.toLocaleString()}.`});
   const rate=Number(item.rate),supplierTotal=rate*quantity;if(!Number.isFinite(supplierTotal)||supplierTotal<=0)return json(409,{ok:false,error:'The supplier has not provided a valid Naira rate.'});
   serviceName=String(item.name||'Social media growth');const markup=growthMarkup(item.platform,item.name);
   reservation=await reserve(token,orderRef,'growth',serviceId,serviceName,supplierTotal,markup,quantity,link,body.expected_customer_price_ngn);
   try{supplierResult=await boostr('order',{service:serviceId,link,quantity,...(body.instructions?{instructions:String(body.instructions).slice(0,500)}:{})});}
   catch(error){if(!isDefinitiveSupplierRejection(error)){await pending(orderRef,error);return json(202,{ok:false,pending:true,order_ref:orderRef,message:'Supplier confirmation is pending. Your wallet debit is held safely; do not place the order again.'});}try{await refund(orderRef,error.message);return json(502,{ok:false,refunded:true,error:'The growth supplier rejected the order. Your wallet has been refunded.'});}catch(refundError){try{await complete(orderRef,null,'refund_pending',null,{refund_error:refundError.message,supplier_error:error.message});}catch(_){}return json(202,{ok:false,pending:true,refund_pending:true,order_ref:orderRef,message:'The supplier rejected the order, but the wallet refund needs reconciliation. Do not retry this purchase.'});}}
   supplierAccepted=true;supplierOrderId=supplierResult.order_id||supplierResult.api_order_id||null;status='in_progress';
   delivery={order_id:supplierOrderId,api_order_id:supplierResult.api_order_id||null,quantity:supplierResult.quantity||quantity,current_count:supplierResult.current_count||0,remains:supplierResult.remains??quantity,charge:supplierResult.charge??supplierTotal};
  }else if(type==='number_activation'){
   const country=Number(body.country),service=String(body.service||''),tierIndex=Number(body.tier_index);
   if(!Number.isSafeInteger(country)||country<1||!service||!Number.isSafeInteger(tierIndex)||tierIndex<0)return json(400,{ok:false,error:'Choose a country, app and available number price.'});
   const [countryData,serviceData,prices]=await Promise.all([boostr('vn_countries'),boostr('vn_services'),boostr('vn_prices',{country,service})]);
   const countryRow=list(countryData.countries).find(x=>Number(x.id)===country),serviceRow=list(serviceData.services).find(x=>String(x.code)===service),tier=list(prices.tiers)[tierIndex];
   if(!countryRow||!serviceRow||!tier||Number(tier.count||0)<1)return json(409,{ok:false,error:'This number option is out of stock. Refresh to check again.'});
   const supplierPrice=Number(tier.price_ngn);if(!Number.isFinite(supplierPrice)||supplierPrice<=0)return json(409,{ok:false,error:'The supplier has not provided a valid Naira price.'});
   serviceName=`${serviceRow.name} verification number · ${countryRow.name}`;reservation=await reserve(token,orderRef,'number_activation',`${country}:${service}:${tierIndex}`,serviceName,supplierPrice,4200,1,null,body.expected_customer_price_ngn);
   try{supplierResult=await boostr('vn_buy',{country,service,max_price:supplierPrice,service_name:serviceRow.name,country_name:countryRow.name});}
   catch(error){if(!isDefinitiveSupplierRejection(error)){await pending(orderRef,error);return json(202,{ok:false,pending:true,order_ref:orderRef,message:'Number supplier confirmation is pending. Your wallet debit is held safely; do not place the order again.'});}try{await refund(orderRef,error.message);return json(502,{ok:false,refunded:true,error:'The number supplier rejected the order. Your wallet has been refunded.'});}catch(refundError){try{await complete(orderRef,null,'refund_pending',null,{refund_error:refundError.message,supplier_error:error.message});}catch(_){}return json(202,{ok:false,pending:true,refund_pending:true,order_ref:orderRef,message:'The supplier rejected the order, but the wallet refund needs reconciliation. Do not retry this purchase.'});}}
   supplierAccepted=true;supplierOrderId=supplierResult.order_id||null;delivery={order_id:supplierOrderId,activation_id:supplierResult.activation_id||null,phone:supplierResult.phone||null,expires_at:supplierResult.expires_at||null,service:serviceRow.name,country:countryRow.name,sms_code:null};status='pending';
  }else if(type==='number_rental'){
   const country=Number(body.country),time=Number(body.time),rentalType=String(body.rental_type||'rent_number'),service=String(body.service||'');
   if(!Number.isSafeInteger(country)||country<1||!Number.isSafeInteger(time)||time<4||!['rent_number','rent_service'].includes(rentalType)||(rentalType==='rent_service'&&!service))return json(400,{ok:false,error:'Choose a valid country, rental duration and number type.'});
   const [countryData,serviceData,rentInfo]=await Promise.all([boostr('vn_countries'),boostr('vn_services'),boostr('vn_rent_info',{country,time})]);
   const availableTimes=list(rentInfo.available_times).map(Number);if(availableTimes.length&&!availableTimes.includes(time))return json(409,{ok:false,error:'This rental duration is not available for the selected country.'});
   const countryRow=list(countryData.countries).find(x=>Number(x.id)===country),serviceRow=list(serviceData.services).find(x=>String(x.code)===service),code=rentalType==='rent_number'?'full':service;
   const tier=list(rentInfo.services).find(x=>String(x.code)===code);
   if(!countryRow||!tier||Number(tier.count||0)<1)return json(409,{ok:false,error:'This rental option is out of stock for the selected country and duration.'});
   const supplierPrice=Number(tier.price_ngn);if(!Number.isFinite(supplierPrice)||supplierPrice<=0)return json(409,{ok:false,error:'The supplier has not provided a valid Naira rental price.'});
   serviceName=`${rentalType==='rent_number'?'Full number rental':(serviceRow?.name||'Service number rental')} · ${countryRow.name} · ${time} hours`;
   reservation=await reserve(token,orderRef,'number_rental',`${country}:${time}:${rentalType}:${code}`,serviceName,supplierPrice,4200,1,null,body.expected_customer_price_ngn);
   try{supplierResult=await boostr('vn_rent',{country,time,rental_type:rentalType,...(rentalType==='rent_service'?{service}:{}),expected_cost_ngn:supplierPrice,...(serviceRow?{service_name:serviceRow.name}:{}),country_name:countryRow.name});}
   catch(error){if(!isDefinitiveSupplierRejection(error)){await pending(orderRef,error);return json(202,{ok:false,pending:true,order_ref:orderRef,message:'Rental supplier confirmation is pending. Your wallet debit is held safely; do not place the order again.'});}try{await refund(orderRef,error.message);return json(502,{ok:false,refunded:true,error:'The rental supplier rejected the order. Your wallet has been refunded.'});}catch(refundError){try{await complete(orderRef,null,'refund_pending',null,{refund_error:refundError.message,supplier_error:error.message});}catch(_){}return json(202,{ok:false,pending:true,refund_pending:true,order_ref:orderRef,message:'The supplier rejected the order, but the wallet refund needs reconciliation. Do not retry this purchase.'});}}
   supplierAccepted=true;supplierOrderId=supplierResult.order_id||null;delivery={order_id:supplierOrderId,rental_id:supplierResult.rental_id||null,phone:supplierResult.phone||null,rental_type:supplierResult.rental_type||rentalType,duration_hours:supplierResult.duration_hours||time,expires_at:supplierResult.expires_at||null,service:serviceRow?.name||null,country:countryRow.name};status='active';
  }else return json(400,{ok:false,error:'Choose a supported product type.'});

  await complete(orderRef,supplierOrderId,status,delivery,supplierResult);
  return json(200,{ok:true,order:{order_ref:orderRef,product_type:type,service_name:serviceName,status,customer_price_ngn:reservation.customerKobo/100,delivery_data:delivery}});
 }catch(error){
  const message=String(error.message||'');
  if(orderRef&&supplierAccepted){try{await complete(orderRef,supplierOrderId,'pending',delivery,supplierResult||{reconciliation:'pending'});}catch(_){}return json(202,{ok:false,pending:true,order_ref:orderRef,message:'The supplier accepted the order, but final confirmation is pending. Your wallet debit is held safely; do not place the order again.'});}
  if(error.code==='PRICE_CHANGED')return json(409,{ok:false,error:message});
  if(orderRef&&/INSUFFICIENT_WALLET_BALANCE/.test(message))return json(402,{ok:false,error:'Your wallet balance is too low for this purchase.'});
  if(orderRef&&/CUSTOMER_SESSION_EXPIRED/.test(message))return json(401,{ok:false,error:'Your login session has expired.'});
  return json(500,{ok:false,error:'Could not complete this purchase right now. Check your order history before trying again.'});
 }
}
