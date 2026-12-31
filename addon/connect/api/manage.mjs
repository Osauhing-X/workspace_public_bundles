import {createHash,randomBytes} from 'node:crypto';
const invoiceInterval=12*60*60*1000;
const origin='https://iseteenindus.oux.ee';
const valid=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value);
function invoiceRow(row){
 if(typeof row?.id!=='string'||!/^in_[a-zA-Z0-9]{1,100}$/.test(row.id)||!Number.isSafeInteger(row.amount)||row.amount<0||!['paid','open','uncollectible'].includes(row.status??'paid')||((row.status??'paid')==='paid'&&!Number.isSafeInteger(row.paidAt))||(row.dueAt!=null&&!Number.isSafeInteger(row.dueAt)))throw Error('Invalid invoice');
 return {id:row.id,status:row.status??'paid',dueAt:row.dueAt??null,number:typeof row.number==='string'?row.number.slice(0,128):row.id,amount:row.amount,paidAt:(row.status??'paid')==='paid'?row.paidAt:null,pdf:row.pdf===true};
}
export async function manage({payload,fetch}){
 const {operation,body,state,installation_id:id}=payload;
 if(!valid(id))return {result:{unavailable:true}};
 // Only Core's empty initial state may start without an installation binding.
 // Never adopt existing orders, cached invoices or credentials on first read.
 if(Object.keys(state).length && state.installation!==id)return {result:{mismatch:true}};
 const secret=state.secret;
 const previous=state.installation===id?state.previousOrders??[]:[];
 const archive=state.installation===id?state.archive??{}:{};
 const hash=value=>createHash('sha256').update(value,'base64').digest('hex');
 const next=value=>({state:value,result:view(value)});
 function view(value){
  const key=value.pendingSecret??value.secret;
  const challenge=valid(key)?createHash('sha256').update(key).digest('hex'):null;
  return {order:value.order??null,savedInvoices:Object.keys(archive),reordering:valid(value.pendingSecret),installation:id.slice(-8),subscription:value.subscription??null,updated:value.updated??null,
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
 if(body.action==='checkout'){
  if(!valid(secret)||state.installation!==id||state.subscription&&!valid(state.pendingSecret)||body.confirmed!==true)throw Error('Checkout unavailable');
  const key=state.pendingSecret??secret;
  const order=state.order??{email:body.email?.trim().toLowerCase(),mode:body.mode,...(body.mode==='one_off'?{days:body.days}:{})};
  if(typeof order.email!=='string'||order.email.length>254||!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(order.email)||
    !['one_off','recurring'].includes(order.mode)||order.mode==='one_off'&&(!Number.isSafeInteger(order.days)||order.days<1||order.days>3650))throw Error('Invalid order');
  const response=await fetch(origin+'/@_account/connect/order',{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
   headers:{authorization:'Bearer '+key,'content-type':'application/json'},
   body:JSON.stringify({...order,confirmed:true,installationId:id,operation:'checkout'})
  });
  if(!response.ok)throw Error('Order unavailable');
  const data=await response.json();
  if(data.test_mode!==true)throw Error('Invalid environment');
  if(data.status==='expired'){
   const replacement=randomBytes(32).toString('base64url');
   const reset=next({...state,order:null,[state.pendingSecret?'pendingSecret':'secret']:replacement});
   return {...reset,result:{...reset.result,expired:true}};
  }
  const output=next({...state,order});
  if(data.status==='complete')return {...output,result:{...output.result,checking:true}};
  const url=new URL(data.url);
  if(data.status!=='open'||url.origin!=='https://checkout.stripe.com'||url.username||url.password||url.href.length>2048)throw Error('Invalid destination');
  return {...output,result:{...output.result,payment:url.href}};
 }
 if(body.action==='verify-local'){
  const {invoiceId,base64}=body;
  return {result:{verified:typeof invoiceId==='string'&&/^in_[a-zA-Z0-9]{1,100}(?:[.](?:paid|unpaid))?$/.test(invoiceId)&&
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
 if(body.action==='invoices'){
  if(state.installation!==id)throw Error('Missing installation');
  const now=Date.now(),saved=state.invoiceHistory;
  let cache=null;
  if(saved){
   try{cache={...saved,invoices:saved.invoices.map(invoiceRow)}}
   catch{ /* Retrieve a fresh snapshot if the saved rows cannot be validated. */ }
  }
  const history=value=>{
   const serverNow=Date.now();
   return {...value,paymentsComplete:value.paymentsComplete===true&&!value.stale&&!value.partial,serverNow,retryAfterMs:Math.max(0,value.checkedAt+invoiceInterval-serverNow)};
  };
  if(cache&&!cache.needsRefresh&&now>=cache.checkedAt&&now-cache.checkedAt<invoiceInterval)return {result:history(cache)};
  let next;
  const owners={};
  try{
   async function load(secret){
    if(!valid(secret))throw Error('Invalid order');
    const response=await fetch(origin+'/@_account/connect/order',{
     method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
     headers:{authorization:'Bearer '+secret,'content-type':'application/json'},
     body:JSON.stringify({installationId:id,operation:'invoices'})
    });
    if(!response.ok)throw Error('History unavailable');
    const data=await response.json();
    if(data.test_mode!==true||!Array.isArray(data.invoices)||data.invoices.length>1005)throw Error('Invalid history');
    const invoices=data.invoices.map(invoiceRow);
    return {invoices,complete:data.balanceComplete===true,paymentsComplete:data.paymentsComplete===true,more:data.more===true};
   }
   const orders=[secret,...previous],results=[];
   for(let i=0;i<orders.length;i+=3){
    results.push(...await Promise.allSettled(orders.slice(i,i+3).map(load)));
   }
   if(results.every(r=>r.status==='rejected'))throw Error('History unavailable');
   const staleIds=new Set();
   const partial=results.some(r=>r.status==='rejected');
   const rows=results.flatMap((result,index)=>{
    const failed=result.status==='rejected';
    const invoices=failed?(cache?.invoices??[]).filter(row=>state.invoiceOwners?.[row.id]===index):result.value.invoices;
    for(const row of invoices){
     if(Object.hasOwn(owners,row.id))throw Error('Duplicate invoice');
     owners[row.id]=index;
     if(failed)staleIds.add(row.id);
    }
    return invoices;
   });
   const paid=rows.filter(row=>row.status==='paid').sort((a,b)=>b.paidAt-a.paidAt);
   const invoices=[...rows.filter(row=>row.status!=='paid'),...paid.slice(0,5)];
   next={invoices,balanceComplete:!partial&&results.every(r=>r.value.complete),paymentsComplete:!partial&&results.every(r=>r.value.paymentsComplete),more:paid.length>5||results.some(r=>r.value?.more)||Boolean(partial&&cache?.more),...(partial?{partial:true,staleIds:invoices.filter(row=>staleIds.has(row.id)).map(row=>row.id)}:{}),checkedAt:now,updatedAt:now};
  }catch{
   next={invoices:cache?.invoices??[],more:cache?.more??false,paymentsComplete:false,checkedAt:now,updatedAt:cache?.updatedAt??null,stale:true};
  }
  next.lastCompleteAt=next.balanceComplete?now:
   cache?.lastCompleteAt??(cache?.balanceComplete&&!cache.stale?cache.updatedAt:null);
  return {state:{...state,invoiceHistory:next,...(!next.stale?{invoiceOwners:Object.fromEntries(next.invoices.map(row=>[row.id,owners[row.id]]))}:{})},result:history(next)};
 }
 const owner=body.action==='pdf'?state.invoiceOwners?.[body.invoiceId]:0;
 const grant=owner?previous[owner-1]:secret;
 if(!valid(grant))throw Error('Unknown order');
 const response=await fetch(origin+'/@_account/connect/order',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
  headers:{authorization:'Bearer '+(checking?state.pendingSecret:grant),'content-type':'application/json'},
  body:JSON.stringify({installationId:id,operation:billing?body.action:cancel?'cancel':'status',...(body.action==='pdf'?{invoiceId:body.invoiceId}:{}),...(cancel?{confirmed:true,expectedServiceId:body.serviceId}:{})})
 });
 if(!response.ok){
  if(response.status===403&&(checking||!state.subscription)&&!cancel)return {result:{...view(state),pending:true}};
  throw Error('Could not verify the order');
 }
 if(body.action==='pdf'){
  const result=await response.json();
  if(result.test_mode!==true)throw Error('Invalid environment');
  if(result.id!==body.invoiceId||typeof result.base64!=='string'||result.base64.length>699052||!result.base64.startsWith('JVBERi0'))throw Error('Invalid PDF');
  let history=state.invoiceHistory;
  let bill=history?.invoices?.find(row=>row.id===result.id);
  if(result.invoice!==undefined){
   if(!bill||result.invoice?.id!==result.id||!result.invoice.status)throw Error('Invalid invoice snapshot');
   const previousBill=bill;
   bill=invoiceRow(result.invoice);
   const paymentRankChanged=previousBill.status!==bill.status||previousBill.paidAt!==bill.paidAt;
   const rows=history.invoices.map(row=>row.id===bill.id?bill:row);
   const paid=rows.filter(row=>row.status==='paid').sort((a,b)=>b.paidAt-a.paidAt);
   history={...history,...(paymentRankChanged?{paymentsComplete:false}:{}),...(history.partial?{staleIds:history.staleIds.filter(id=>id!==bill.id)}:{}),more:history.more||paid.length>5,invoices:[
    ...rows.filter(row=>row.status!=='paid'&&row.amount>0),...paid.slice(0,5)
   ]};
  }
  const key=bill?result.id+(bill.status==='paid'?'.paid':'.unpaid'):result.id;
  const digest=hash(result.base64);
  if(archive[key]&&archive[key]!==digest)throw Error('Archived PDF differs');
  return {state:{...state,...(history?{invoiceHistory:history}:{}),archive:{...archive,[key]:digest}},result:{base64:result.base64,key}};
 }
 const {test_mode,active,mode,meter,prepaidUntil,canCancel,serviceId,cancellation,canReorder}=await response.json();
 if(test_mode!==true||typeof active!=='boolean'||typeof canCancel!=='boolean')throw Error('Invalid order status');
 const ended=canReorder===true&&!active&&!canCancel&&mode==='inactive';
 if(reorder&&!ended)throw Error('Order has not ended');
 // Activating a new order shifts every existing grant one position.
 // Force a fresh check, keeping the previous snapshot for unavailable orders.
 let invoiceOwners=state.invoiceOwners??{},invoiceHistory=state.invoiceHistory;
 if(checking){
  invoiceOwners=Object.fromEntries(Object.entries(invoiceOwners)
   .filter(([,index])=>Number.isSafeInteger(index)&&index>=0&&index<=previous.length)
   .map(([key,index])=>[key,index+1]));
  if(invoiceHistory)invoiceHistory={...invoiceHistory,needsRefresh:true,stale:true,balanceComplete:false,paymentsComplete:false};
 }
 return next({installation:id,archive,previousOrders:checking?[secret,...previous]:previous,invoiceOwners,...(invoiceHistory?{invoiceHistory}:{}),secret:checking?state.pendingSecret:secret,
  ...(reorder?{pendingSecret:randomBytes(32).toString('base64url')}:{}),
  subscription:{active,mode,meter,prepaidUntil,canCancel,serviceId,cancellation,canReorder:ended},updated:Date.now()});
}
