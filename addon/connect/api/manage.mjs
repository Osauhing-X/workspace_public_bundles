import {createHash,randomBytes} from 'node:crypto';
const origin='https://iseteenindus.oux.ee';
const valid=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value);
export async function manage({payload,fetch}){
 const {operation,body,state,installation_id:id}=payload;
 if(!valid(id))return {result:{unavailable:true}};
 if(state.installation&&state.installation!==id)return {result:{mismatch:true}};
 const secret=state.secret;
 const archive=state.installation===id?state.archive??{}:{};
 const hash=value=>createHash('sha256').update(value,'base64').digest('hex');
 const next=value=>({state:value,result:view(value)});
 function view(value){
  const key=value.pendingSecret??value.secret;
  const challenge=valid(key)?createHash('sha256').update(key).digest('hex'):null;
  return {savedInvoices:Object.keys(archive),reordering:valid(value.pendingSecret),installation:id.slice(-8),subscription:value.subscription??null,updated:value.updated??null,
   reference:challenge?.slice(0,12),checkout:challenge?origin+'/et/premium?installation_id='+id+'&request='+challenge:null};
 }
 // These operations are selected by the host, never by the iframe's body.action.
 if(operation==='catalogue-list'||operation==='catalogue-archive'){
  if(!valid(secret)||state.installation!==id)return {result:{packages:[]}};
  const endpoint=origin+'/@_account/connect/order';
  const headers={authorization:'Bearer '+secret,'content-type':'application/json'};
  const packageId=body?.packageId;
  const validId=value=>typeof value==='string'&&/^[a-z0-9][a-z0-9._-]{0,79}$/.test(value);
  if(operation==='catalogue-archive'){
   if(!validId(packageId))throw Error('Invalid package');
   return {result:{endpoint,headers,body:JSON.stringify({installationId:id,operation:'archive',packageId}),mode:'test'}};
  }
  const response=await fetch(endpoint,{method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(12000),
   body:JSON.stringify({installationId:id,operation:'packages'})});
  if(response.status===403)return {result:{packages:[]}};
  if(!response.ok)throw Error('Catalogue unavailable');
  const data=await response.json();
  if(data.test_mode!==true||!Array.isArray(data.packages)||data.packages.length>100||!data.packages.every(validId))throw Error('Invalid catalogue');
  return {result:{packages:[...new Set(data.packages)]}};
 }
 if(operation==='read')return {result:view(state)};
 if(operation!=='write')throw Error('Unsupported request');
 if(body.action==='prepare'&&!secret)return next({installation:id,secret:randomBytes(32).toString('base64url')});
 if(body.action==='verify-local'){
  const {invoiceId,base64}=body;
  return {result:{verified:typeof invoiceId==='string'&&/^in_[a-zA-Z0-9]{1,100}$/.test(invoiceId)&&
   typeof base64==='string'&&base64.length<=699052&&archive[invoiceId]===hash(base64)}};
 }
 if(!valid(secret)||!['refresh','cancel','invoices','pdf','reorder'].includes(body.action))throw Error('Unsupported action');
 const reorder=body.action==='reorder';
 if(reorder&&(!state.subscription?.canReorder||state.pendingSecret||body.confirmed!==true))throw Error('Refresh before subscribing again');
 const checking=body.action==='refresh'&&valid(state.pendingSecret);
 const cancel=body.action==='cancel';
 if(cancel&&(state.subscription?.canCancel!==true||body.confirmed!==true||!state.subscription.serviceId||state.subscription.serviceId!==body.serviceId))throw Error('Refresh before cancelling');
 const billing=['invoices','pdf'].includes(body.action);
 if(billing&&!state.subscription)throw Error('Refresh first');
 if(body.action==='pdf'&&!/^in_[a-zA-Z0-9]{1,100}$/.test(body.invoiceId))throw Error('Invalid invoice');
 const response=await fetch(origin+'/@_account/connect/order',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
  headers:{authorization:'Bearer '+(checking?state.pendingSecret:secret),'content-type':'application/json'},
  body:JSON.stringify({installationId:id,operation:billing?body.action:cancel?'cancel':'status',...(body.action==='pdf'?{invoiceId:body.invoiceId}:{}),...(cancel?{confirmed:true,expectedServiceId:body.serviceId}:{})})
 });
 if(!response.ok){
  if(response.status===403&&(checking||!state.subscription)&&!cancel)return {result:{...view(state),pending:true}};
  throw Error('Could not verify the order');
 }
 if(billing){
  const result=await response.json();
  if(result.test_mode!==true)throw Error('Invalid environment');
  if(body.action==='pdf'){
   if(result.id!==body.invoiceId||typeof result.base64!=='string'||result.base64.length>699052||!result.base64.startsWith('JVBERi0'))throw Error('Invalid PDF');
   return {state:{...state,archive:{...archive,[result.id]:hash(result.base64)}},result:{base64:result.base64}};
  }
  if(!Array.isArray(result.invoices)||result.invoices.length>100)throw Error('Invalid history');
  return {result:{invoices:result.invoices,more:result.more===true}};
 }
 const {test_mode,active,mode,meter,prepaidUntil,canCancel,serviceId,cancellation,canReorder}=await response.json();
 if(test_mode!==true||typeof active!=='boolean'||typeof canCancel!=='boolean')throw Error('Invalid order status');
 const ended=canReorder===true&&!active&&!canCancel&&mode==='inactive';
 if(reorder&&!ended)throw Error('Order has not ended');
 return next({installation:id,archive,secret:checking?state.pendingSecret:secret,
  ...(reorder?{pendingSecret:randomBytes(32).toString('base64url')}:{}),
  subscription:{active,mode,meter,prepaidUntil,canCancel,serviceId,cancellation,canReorder:ended},updated:Date.now()});
}
