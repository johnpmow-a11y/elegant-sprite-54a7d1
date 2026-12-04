import { boostr, json } from './_247boostr.mjs';
const list=x=>Array.isArray(x)?x:[];
async function db(path,options={}){const u=process.env.SUPABASE_URL,k=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!u||!k)throw new Error('Supabase server configuration is missing.');const r=await fetch(`${u}/rest/v1/${path}`,{...options,headers:{apikey:k,...(k.startsWith('sb_secret_')?{}:{Authorization:`Bearer ${k}`}), 'Content-Type':'application/json',...(options.headers||{})},signal:AbortSignal.timeout(15000)});const d=await r.json().catch(()=>[]);if(!r.ok)throw new Error(d.message||d.error||'Database request failed.');return d;}
async function rpc(name,args){return db(`rpc/${name}`,{method:'POST',body:JSON.stringify(args)});}
async function complete(ref,id,status,delivery,response){return rpc('bt_247boostr_complete_order',{p_order_ref:ref,p_supplier_order_id:id==null?null:String(id),p_status:status,p_delivery_data:delivery??null,p_supplier_response:response??null});}
async function refund(ref,reason){return rpc('bt_247boostr_refund_order',{p_order_ref:ref,p_reason:reason});}
export async function handler(event){
 if(event.httpMethod!=='POST')return json(405,{ok:false,error:'Method not allowed.'});
 try{
  const body=JSON.parse(event.body||'{}'),token=String(body.token||''),ref=String(body.order_ref||'');
  if(!/^[0-9a-f-]{36}$/i.test(token)||!/^aam247-[a-z0-9-]{12,80}$/i.test(ref))return json(400,{ok:false,error:'Invalid order reference or session.'});
  const orders=list(await rpc('bt_customer_247boostr_orders_get',{p_token:token})),order=orders.find(x=>String(x.order_ref)===ref);
  if(!order)return json(404,{ok:false,error:'Order not found.'});
  if(['completed','refunded','failed','expired'].includes(String(order.status)))return json(200,{ok:true,order});
  const delivery=order.delivery_data&&typeof order.delivery_data==='object'?order.delivery_data:{};
  let data=null,status=String(order.status||'pending'),newDelivery={...delivery},supplierId=order.supplier_order_id||delivery.order_id||null;
  if(order.product_type==='account'){
   const purchaseId=delivery.purchase_id||supplierId;if(!purchaseId)return json(200,{ok:true,order});
   const purchases=await boostr('mp_purchases',{limit:50});
   const found=list(purchases.purchases).find(x=>String(x.purchase_id)===String(purchaseId));
   if(found){newDelivery={...delivery,credentials:found.credentials||found.accounts||delivery.credentials||null};status=newDelivery.credentials?'completed':'pending';data=found;}
  }else if(order.product_type==='growth'&&supplierId){
   data=await boostr('status',{order_id:supplierId});
   const raw=String(data.order_status||data.status||'in_progress').toLowerCase();
   status=['completed','partial','failed','cancelled','canceled'].includes(raw)?(raw==='cancelled'||raw==='canceled'?'failed':raw):'in_progress';
   newDelivery={...delivery,order_id:supplierId,current_count:data.current_count??delivery.current_count??0,remains:data.remains??delivery.remains??order.quantity,charge:data.charge??delivery.charge};
  }else if((order.product_type==='number_activation'||order.product_type==='number_rental')&&supplierId){
   data=await boostr('vn_status',{order_id:supplierId});
   const raw=String(data.order_status||data.status||'pending').toLowerCase();
   const sms=data.sms_code??null;
   newDelivery={...delivery,phone:data.phone||delivery.phone,sms_code:sms||delivery.sms_code||null,sms_from:data.sms_from||delivery.sms_from||null,sms_text:data.sms_text||delivery.sms_text||null,expires_at:data.expires_at||delivery.expires_at};
   if(order.product_type==='number_activation')status=sms?'completed':(['expired','failed','cancelled','canceled'].includes(raw)?'failed':'pending');
   else status=sms?'active':(['expired'].includes(raw)?'expired':'active');
  }
  await complete(ref,supplierId,status,newDelivery,data||{status:'pending'});
  if(order.product_type==='growth'&&status==='partial'&&Number.isFinite(Number(data.charge))&&Number(data.charge)>0){await rpc('bt_247boostr_adjust_partial_refund',{p_order_ref:ref,p_actual_supplier_cost_kobo:Math.round(Number(data.charge)*100)});}
  if(order.product_type==='growth'&&status==='failed')await refund(ref,'247Boostr growth order failed or was cancelled.');
  if(order.product_type==='number_activation'&&status==='failed')await refund(ref,'247Boostr activation expired or failed without an SMS.');
  const refreshed=list(await rpc('bt_customer_247boostr_orders_get',{p_token:token})).find(x=>String(x.order_ref)===ref);
  return json(200,{ok:true,order:refreshed||{...order,status,delivery_data:newDelivery}});
 }catch(error){const msg=String(error.message||'');return json(/SESSION_EXPIRED|session/i.test(msg)?401:502,{ok:false,error:/SESSION_EXPIRED|session/i.test(msg)?'Your login session has expired.':'Could not refresh this order yet. Please try again shortly.'});}
}
