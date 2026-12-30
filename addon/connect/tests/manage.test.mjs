import test from 'node:test';
import assert from 'node:assert/strict';
import {manage} from '../api/manage.mjs';
test('management secret stays server-side, cancellation requires the current service and explicit confirmation',async()=>{
 const id='A'.repeat(43),calls=[];
 let state={};
 const fetch=async(url,request)=>{
  assert.equal(url,'https://iseteenindus.oux.ee/@_account/connect/order');
  assert.equal(request.headers.authorization,'Bearer '+state.secret);
  assert.equal(request.redirect,'error');
  const body=JSON.parse(request.body);calls.push(body);
  return Response.json({test_mode:true,active:true,canCancel:body.operation==='status',serviceId:'sub_T',cancellation:body.operation==='cancel'?'requested':null});
 };
 async function run(body,installation_id=id){
  const output=await manage({payload:{operation:body?'write':'read',body,state,installation_id},fetch});
  if(output.state)state=output.state;
  if(state.secret)assert.equal(JSON.stringify(output.result).includes(state.secret),false);
  return output.result;
 }
 const start=await run({action:'prepare'});
 assert.equal(new URL(start.checkout).searchParams.get('installation_id'),id);
 assert.equal((await run()).reference,start.reference);
 assert.equal((await run(undefined,'B'.repeat(43))).mismatch,true);
 await run({action:'refresh'});
 await assert.rejects(run({action:'cancel',confirmed:false,serviceId:'sub_T'}));
 await assert.rejects(run({action:'cancel',confirmed:true,serviceId:'sub_previous'}));
 assert.equal((await run({action:'cancel',confirmed:true,serviceId:'sub_T'})).subscription.cancellation,'requested');
 await assert.rejects(run({action:'cancel',confirmed:true,serviceId:'sub_T'}));
 assert.deepEqual(calls.map(c=>c.operation),['status','cancel']);
});

test('only host operations can prepare an installation-specific archive request',async()=>{
 const id='A'.repeat(43),secret='S'.repeat(43);
 const run=(operation,body={},fetch=async()=>Response.json({test_mode:true,packages:['fixture']}))=>
  manage({payload:{operation,body,state:{installation:id,secret},installation_id:id},fetch});
 const body={action:'catalogue-archive',operation:'catalogue-archive',packageId:'fixture',endpoint:'https://example.invalid'};
 await assert.rejects(run('write',body));
 assert.ok(!JSON.stringify(await run('read',body)).includes(secret));
 assert.deepEqual((await run('catalogue-list')).result,{packages:['fixture']});
 assert.deepEqual((await run('catalogue-list',{},async()=>new Response(null,{status:403}))).result,{packages:[]});
 await assert.rejects(run('catalogue-list',{},async()=>Response.json({test_mode:true,packages:['../private']})));
 await assert.rejects(run('catalogue-archive',{packageId:'../private'}));
 const {result}=await run('catalogue-archive',body);
 assert.equal(result.endpoint,'https://iseteenindus.oux.ee/@_account/connect/order');
 assert.equal(result.headers.authorization,'Bearer '+secret);
 assert.deepEqual(JSON.parse(result.body),{installationId:id,operation:'archive',packageId:'fixture'});
});

test('renewal checks expiry and keeps the previous invoice grant until approval',async()=>{
 const id='A'.repeat(43),old='B'.repeat(43);
 let state={installation:id,secret:old},approved=false,active=false;
 const fetch=async(_,request)=>{
  const {operation}=JSON.parse(request.body);
  const original=request.headers.authorization==='Bearer '+old;
  if(operation==='invoices'){
   assert.ok(original);
   return Response.json({test_mode:true,invoices:[{id:'in_1',amount:300,paidAt:1700000000}]});
  }
  if(!original){
   assert.equal(request.headers.authorization,'Bearer '+state.pendingSecret);
   if(!approved)return new Response(null,{status:403});
  }
  const enabled=active||!original;
  return Response.json({test_mode:true,active:enabled,mode:enabled?'recurring':'inactive',canCancel:enabled,canReorder:!enabled});
 };
 async function run(action,confirmed){
  const out=await manage({payload:{operation:'write',state,installation_id:id,body:{action,confirmed}},fetch});
  if(out.state)state=out.state;
  for(const key of [old,state.pendingSecret,state.secret].filter(Boolean))assert.ok(!JSON.stringify(out.result).includes(key));
  return out.result;
 }
 const previous=await run('refresh');
 await assert.rejects(run('reorder'));
 active=true;
 await assert.rejects(run('reorder',true));
 active=false;
 const next=await run('reorder',true),fresh=state.pendingSecret;
 assert.notEqual(next.reference,previous.reference);
 assert.equal((await run('refresh')).pending,true);
 assert.equal((await run('invoices')).invoices[0].id,'in_1');
 await assert.rejects(run('reorder',true));
 approved=true;
 assert.equal((await run('refresh')).subscription.active,true);
 assert.equal(state.secret,fresh);
 assert.deepEqual(state.previousOrders,[old]);
 assert.equal(state.pendingSecret,undefined);
 assert.equal(state.invoiceHistory.needsRefresh,true);
 assert.equal(state.invoiceHistory.stale,true);
 assert.equal(state.invoiceHistory.balanceComplete,false);
 assert.equal(state.invoiceOwners.in_1,1);
});

test('local PDF requires a matching installation, provider invoice ID and file content',async()=>{
 const id='A'.repeat(43),invoiceId='in_ABC',base64=Buffer.from('%PDF-1.7\n%%EOF').toString('base64');
 let state={secret:'B'.repeat(43),installation:id,subscription:{}};
 async function run(body,installation_id=id){
  const output=await manage({payload:{operation:'write',body,state,installation_id},fetch:async()=>Response.json({test_mode:true,id:invoiceId,base64})});
  if(output.state)state=output.state;
  return output.result;
 }
 const local={action:'verify-local',invoiceId,base64};
 assert.equal((await run(local)).verified,false);
 await run({action:'pdf',invoiceId});
 assert.equal((await run(local)).verified,true);
 assert.equal((await run({...local,invoiceId:'in_OTHER'})).verified,false);
 assert.equal((await run({...local,base64:'JVBERi0xLjU='})).verified,false);
 assert.deepEqual(await run(local,'C'.repeat(43)),{mismatch:true});
});

test('paid invoice history survives refresh and keeps a twelve hour server-side interval even after outages',async t=>{
 let now=1800000000000;
 t.mock.method(Date,'now',()=>now);
 const installation='I'.repeat(43),interval=12*3600*1000;
 let state={secret:'S'.repeat(43),installation,subscription:{}},calls=0;
 const fetch=async(_,req)=>{
  const {operation}=JSON.parse(req.body);
  if(operation==='status')return Response.json({test_mode:true,active:true,canCancel:false});
  assert.equal(operation,'invoices');
  calls++;
  if(calls===2)throw Error('offline');
  return Response.json({test_mode:true,invoices:[{id:'in_'+calls,number:'T',amount:300,paidAt:1700000000,pdf:true,private:'omit'}]});
 };
 async function run(action='invoices'){
  const output=await manage({payload:{installation_id:installation,operation:'write',state:structuredClone(state),body:{action}},fetch});
  if(output.state)state=output.state;
  return output.result;
 }
 const first=await run();
 assert.equal(first.retryAfterMs,interval);
 assert.equal(first.serverNow,now);
 assert.equal(state.invoiceHistory.serverNow,undefined);
 assert.equal(first.invoices[0].private,undefined);
 await run('refresh');
 now+=interval-1;
 const cached=await run();
 assert.equal(cached.retryAfterMs,1);
 assert.equal(cached.serverNow,now);
 assert.equal(cached.checkedAt,first.checkedAt);
 assert.equal(calls,1);
 now++;
 const stale=await run();
 assert.equal(stale.stale,true);
 assert.deepEqual(stale.invoices,first.invoices);
 assert.equal(stale.updatedAt,first.updatedAt);
 await run();assert.equal(calls,2);
 now+=interval;
 assert.equal((await run()).invoices[0].id,'in_3');
 assert.equal(calls,3);
});

test('direct checkout keeps credentials on the server and only opens hosted Stripe payment',async()=>{
 const secret='S'.repeat(43),id='I'.repeat(43),body={action:'checkout',email:'client@example.test',confirmed:true,mode:'one_off',days:7};
 let target='https://checkout.stripe.com/test',calls=0;
 const run=data=>manage({payload:{operation:'write',installation_id:id,state:{secret,installation:id},body:data},fetch:async(url,request)=>{
  calls++;
  assert.equal(request.headers.authorization,'Bearer '+secret);
  assert.deepEqual(JSON.parse(request.body),{operation:'checkout',installationId:id,email:body.email,mode:'one_off',days:7,confirmed:true});
  return Response.json({status:'open',url:target,test_mode:true});
 }});
 await assert.rejects(run({...body,confirmed:false}));
 await assert.rejects(run({...body,days:0}));
 assert.equal(calls,0);
 const result=await run(body);
 assert.equal(result.result.payment,target);
 assert.ok(!JSON.stringify(result.result).includes(secret));
 assert.ok(!JSON.stringify(result.state).includes(target));
 target='https://checkout.stripe.com.example.invalid/test';
 await assert.rejects(run(body));
});

test('renewal combines five latest payments and outstanding invoices across grants without exposing order credentials',async()=>{
 const id='A'.repeat(43),old='O'.repeat(43),secret='S'.repeat(43);
 let state={secret,previousOrders:[old],installation:id,subscription:{}},calls=0,offline=false,incomplete=false;
 const run=async body=>{
  const out=await manage({payload:{operation:'write',installation_id:id,state,body},fetch:async(url,request)=>{
   calls++;
   const prior=request.headers.authorization==='Bearer '+old;
   if(prior&&offline)return new Response(null,{status:503});
   const {operation}=JSON.parse(request.body);
   if(operation==='pdf'){
    assert.ok(prior);
    return Response.json({test_mode:true,id:'in_due',base64:'JVBERi0='});
   }
   const invoices=Array.from({length:5},(_,i)=>({id:'in_'+(prior?'old':'new')+i,amount:300,paidAt:100-i*2-(prior?1:0)}));
   if(!prior&&offline)invoices.push({id:'in_recent',amount:900,status:'open',pdf:true});
   if(prior)invoices.push({id:'in_due',amount:500,status:'open',pdf:true});
   return Response.json({test_mode:true,invoices,balanceComplete:true,paymentsComplete:!(prior&&incomplete)});
  }});
  state=out.state??state;
  for(const key of [old,secret])assert.ok(!JSON.stringify(out.result).includes(key));
  return out.result;
 };
 const history=await run({action:'invoices'});
 assert.deepEqual(history.invoices.map(row=>row.id),['in_due','in_new0','in_old0','in_new1','in_old1','in_new2']);
 assert.ok(history.more&&history.balanceComplete&&history.paymentsComplete);
 assert.equal(history.lastCompleteAt,history.updatedAt);
 await run({action:'invoices'});
 assert.equal(calls,2);
 assert.equal((await run({action:'pdf',invoiceId:'in_due'})).base64,'JVBERi0=');
 offline=true;state.invoiceHistory.checkedAt=0;
 const stale=await run({action:'invoices'});
 assert.ok(stale.partial&&!stale.balanceComplete&&!stale.paymentsComplete);
 assert.equal(stale.lastCompleteAt,history.updatedAt);
 assert.deepEqual(stale.staleIds,['in_due','in_old0','in_old1']);
 assert.deepEqual(stale.invoices.map(row=>row.id),['in_recent',...history.invoices.map(row=>row.id)]);
 assert.equal(state.invoiceOwners.in_due,1);
 assert.equal(state.invoiceOwners.in_recent,0);
 const before=calls;
 assert.deepEqual((await run({action:'invoices'})).invoices,stale.invoices);
 assert.equal(calls,before);
 state.invoiceHistory.checkedAt=0;offline=false;
 const recovered=await run({action:'invoices'});
 assert.ok(!recovered.partial&&recovered.balanceComplete&&recovered.paymentsComplete);
 assert.equal(recovered.lastCompleteAt,recovered.updatedAt);
 assert.deepEqual(recovered.invoices,history.invoices);
 incomplete=true;state.invoiceHistory.checkedAt=0;
 const limited=await run({action:'invoices'});
 assert.equal(limited.balanceComplete,true);assert.equal(limited.paymentsComplete,false);
 assert.equal((await run({action:'invoices'})).paymentsComplete,false);
});

test('only confirmed expiry replaces the pending order and preserves prior billing access',async()=>{
 const id='A'.repeat(43),secret='S'.repeat(43),pendingSecret='P'.repeat(43);
 const state={installation:id,secret,pendingSecret,subscription:{canReorder:true},order:{email:'a@example.test',mode:'one_off',days:1},archive:{in_old:'hash'}};
 const payload={installation_id:id,operation:'write',state,body:{action:'checkout',confirmed:true}};
 await assert.rejects(manage({payload,fetch:async()=>new Response(null,{status:503})}));
 await assert.rejects(manage({payload,fetch:async()=>Response.json({status:'expired',test_mode:false})}));
 assert.equal(state.pendingSecret,pendingSecret);
 const reset=await manage({payload,fetch:async()=>Response.json({status:'expired',test_mode:true})});
 assert.equal(reset.result.expired,true);
 assert.equal(reset.state.secret,secret);
 assert.notEqual(reset.state.pendingSecret,pendingSecret);
 assert.equal(reset.state.order,null);
 assert.deepEqual(reset.state.archive,state.archive);
 assert.ok(!JSON.stringify(reset.result).includes(reset.state.pendingSecret));
});

test('manual saves keep unpaid, paid and legacy invoice PDFs independently verifiable',async()=>{
 const id='A'.repeat(43),invoiceId='in_ABC';
 let state={secret:'B'.repeat(43),installation:id,subscription:{}};
 const copies=new Map();
 let base64;
 async function run(body){
  const out=await manage({payload:{operation:'write',installation_id:id,state,body},fetch:async()=>Response.json({test_mode:true,id:invoiceId,base64})});
  state=out.state??state;
  return out.result;
 }
 for(const status of [null,'open','paid']){
  if(status)state.invoiceHistory={invoices:[{id:invoiceId,status}]};
  base64=Buffer.from('%PDF-1.7\n'+status+'\n%%EOF').toString('base64');
  const {key}=await run({action:'pdf',invoiceId});
  assert.equal(key,invoiceId+(status==='open'?'.unpaid':status?'.paid':''));
  copies.set(key,base64);
 }
 base64=Buffer.from('%PDF-1.7\nchanged\n%%EOF').toString('base64');
 await assert.rejects(run({action:'pdf',invoiceId}),/Archived PDF differs/);
 for(const key of copies.keys()){
  for(const [other,pdf] of copies){
   assert.equal((await run({action:'verify-local',invoiceId:key,base64:pdf})).verified,key===other);
  }
 }
});

test('PDF refresh updates one invoice without extending cache life or exceeding five payments',async()=>{
 const id='A'.repeat(43),invoiceId='in_due',checkedAt=Date.now()-10000;
 const paid=Array.from({length:5},(_,i)=>({id:'in_'+i,status:'paid',paidAt:10-i,amount:300}));
 const state={installation:id,secret:'B'.repeat(43),subscription:{},invoiceHistory:{
  invoices:[{id:invoiceId,status:'open',amount:200},...paid],checkedAt,updatedAt:checkedAt,balanceComplete:true
 }};
 const run=invoice=>manage({payload:{operation:'write',installation_id:id,state,body:{action:'pdf',invoiceId}},
  fetch:async()=>Response.json({test_mode:true,id:invoiceId,base64:'JVBERi0=',invoice})});
 await assert.rejects(run(paid[0]),/Invalid invoice snapshot/);
 const out=await run({id:invoiceId,status:'paid',paidAt:11,amount:200,pdf:true});
 const history=out.state.invoiceHistory;
 assert.equal(out.result.key,'in_due.paid');
 assert.equal(history.checkedAt,checkedAt);
 assert.equal(history.updatedAt,checkedAt);
 assert.equal(history.more,true);
 assert.deepEqual(history.invoices.map(row=>row.id),[invoiceId,'in_0','in_1','in_2','in_3']);
});

test('renewal keeps unpaid snapshots and PDF ownership when older orders are offline',async()=>{
 const id='A'.repeat(43),pendingSecret='N'.repeat(43),secret='S'.repeat(43),older='O'.repeat(43);
 const invoices=['in_last','in_first'].map(id=>({id,amount:500,status:'open',pdf:true}));
 let state={installation:id,subscription:{},secret,pendingSecret,previousOrders:[older],
  invoiceHistory:{checkedAt:Date.now(),updatedAt:Date.now(),invoices,balanceComplete:true},
  invoiceOwners:{in_last:0,in_first:1}};
 const calls=[];
 async function run(body){
  const out=await manage({payload:{operation:'write',installation_id:id,state,body},fetch:async(url,request)=>{
   const key=request.headers.authorization.slice(7);
   calls.push(key);
   if(body.action==='refresh')return Response.json({test_mode:true,active:true,canCancel:true});
   if(body.action==='pdf')return Response.json({test_mode:true,id:body.invoiceId,base64:'JVBERi0='});
   if(key!==pendingSecret)return new Response(null,{status:503});
   return Response.json({test_mode:true,invoices:[{id:'in_new',amount:200,paidAt:10}],balanceComplete:true});
  }});
  state=out.state??state;
  return out.result;
 }
 await run({action:'refresh'});
 const list=await run({action:'invoices'});
 assert.deepEqual(calls,[pendingSecret,pendingSecret,secret,older]);
 assert.deepEqual(list.invoices.map(row=>row.id),['in_last','in_first','in_new']);
 assert.deepEqual(list.staleIds,['in_last','in_first']);
 assert.equal(list.balanceComplete,false);
 await run({action:'invoices'});
 assert.equal(calls.length,4);
 for(const row of invoices)await run({action:'pdf',invoiceId:row.id});
 assert.deepEqual(calls.slice(4),[secret,older]);
});

test('paid ranking coverage fails closed for legacy, partial or stale history without changing known balance',async()=>{
 const id='A'.repeat(43),secret='S'.repeat(43);
 let state={secret,installation:id,subscription:{}},mode='legacy';
 const run=async()=>{
  const out=await manage({payload:{operation:'write',installation_id:id,state,body:{action:'invoices'}},fetch:async()=>{
   if(mode==='offline')return new Response(null,{status:503});
   return Response.json({test_mode:true,invoices:[],balanceComplete:true,...(mode==='complete'?{paymentsComplete:true}:{})});
  }});
  state=out.state??state;
  return out.result;
 };
 let result=await run();assert.equal(result.balanceComplete,true);assert.equal(result.paymentsComplete,false);
 state.invoiceHistory.checkedAt=0;mode='complete';result=await run();assert.equal(result.paymentsComplete,true);
 mode='offline';state.invoiceHistory.checkedAt=0;result=await run();assert.equal(result.stale,true);assert.equal(result.paymentsComplete,false);
});

test('unbound or foreign billing state never discloses data, adopts an order or contacts the provider',async()=>{
 const id='A'.repeat(43),other='B'.repeat(43);
 for(const installation of [undefined,null,'',false,other]){
  const state={secret:'S'.repeat(43),subscription:{serviceId:'sub_X',canCancel:true},
   order:{email:'same@example.test'},archive:{in_X:'digest'},invoiceHistory:{invoices:[{id:'in_X'}]}};
  if(installation!==undefined)state.installation=installation;
  const before=structuredClone(state);
  let requests=0;
  for(const operation of ['read','catalogue-list','catalogue-archive','write']){
   for(const action of operation==='write'?['prepare','checkout','refresh','cancel','invoices','pdf','verify-local','reorder']:['read']){
    const body={action,confirmed:true,installation_id:id,serviceId:'sub_X',packageId:'example',invoiceId:'in_X'};
    const output=await manage({payload:{operation,installation_id:id,state,body},fetch:async()=>{requests++;throw Error('Unexpected request')}});
    assert.deepEqual(output,{result:{mismatch:true}});
   }
  }
  assert.equal(requests,0);
  assert.deepEqual(state,before);
 }
});

test('same billing email keeps checkout, invoice cache and cancellation scoped to one Core',async()=>{
 const email='same@example.test',owners=new Map(),calls=[];
 async function setup(label){
  const id=label.repeat(43),serviceId='sub_'+label,invoiceId='in_'+label;
  let state={};
  const fetch=async(url,request)=>{
   const body=JSON.parse(request.body);
   assert.equal(body.installationId,id);
   assert.equal(owners.get(request.headers.authorization),id);
   calls.push([label,body.operation]);
   const respond=value=>Response.json({test_mode:true,...value});
   if(body.operation==='checkout'){
    assert.equal(body.email,email);
    return respond({status:'complete'});
   }
   if(body.operation==='invoices')return respond({invoices:[{id:invoiceId,status:'paid',paidAt:123,amount:300}],paymentsComplete:true,balanceComplete:true});
   if(body.operation==='cancel')assert.equal(body.expectedServiceId,serviceId);
   return respond({active:true,canCancel:body.operation==='status',serviceId,cancellation:body.operation==='cancel'?'requested':null});
  };
  const write=async(action,fields={})=>{
   const output=await manage({payload:{operation:'write',state,installation_id:id,body:{action,...fields}},fetch});
   state=output.state??state;
   assert.ok(!JSON.stringify(output.result).includes(state.secret));
   return output.result;
  };
  await write('prepare');
  const bearer='Bearer '+state.secret;
  assert.equal(owners.has(bearer),false);
  owners.set(bearer,id);
  await write('checkout',{email,mode:'recurring',confirmed:true,installationId:'ignored'});
  await write('refresh');
  return write;
 }
 const a=await setup('A'),b=await setup('B');
 for(const [request,id] of [[a,'in_A'],[b,'in_B'],[a,'in_A'],[b,'in_B']]){
  assert.deepEqual((await request('invoices')).invoices.map(row=>row.id),[id]);
 }
 assert.deepEqual(calls.filter(([,op])=>op==='invoices'),[['A','invoices'],['B','invoices']]);
 await assert.rejects(a('cancel',{serviceId:'sub_B',confirmed:true}));
 await a('cancel',{serviceId:'sub_A',confirmed:true});
 await assert.rejects(a('cancel',{serviceId:'sub_A',confirmed:true}));
 assert.deepEqual(calls.filter(([,op])=>op==='cancel'),[['A','cancel']]);
});

test('unpaid invoices cannot carry arbitrary payment metadata into the cache or UI',async()=>{
 const installation='I'.repeat(43);
 const state={installation,secret:'S'.repeat(43),subscription:{}};
 const invoice={id:'in_open',status:'open',amount:1250,paidAt:{internal:'private-field'}};
 const output=await manage({payload:{installation_id:installation,operation:'write',state,body:{action:'invoices'}},
  fetch:async()=>Response.json({test_mode:true,invoices:[invoice],balanceComplete:true,paymentsComplete:true})});
 for(const view of [output.result,output.state.invoiceHistory]){
  assert.equal(view.invoices[0].status,'open');
  assert.equal(view.invoices[0].paidAt,null);
  assert.equal(JSON.stringify(view).includes('private-field'),false);
 }
 output.state.invoiceHistory.invoices[0]=invoice;
 const cached=await manage({payload:{installation_id:installation,operation:'write',state:output.state,body:{action:'invoices'}},
  fetch:async()=>assert.fail('cache hit must stay local')});
 assert.equal(cached.result.invoices[0].paidAt,null);
 assert.equal(cached.result.stale,undefined);
 assert.equal(cached.state,undefined);
});

for(const test_mode of [false,undefined]){
 for(const action of ['checkout','refresh','cancel','invoices','pdf','catalogue-list']){
  test(action+' rejects '+(test_mode===false?'live':'unmarked')+' responses in sandbox',async()=>{
   const installation='I'.repeat(43),secret='S'.repeat(43);
   const state={installation,secret,...(action==='checkout'?{}:{subscription:{canCancel:true,serviceId:'example'}})};
   const original=structuredClone(state);
   const body={action,confirmed:true,mode:'recurring',email:'billing@example.invalid',serviceId:'example',invoiceId:'in_test'};
   const payload={operation:action==='catalogue-list'?action:'write',installation_id:installation,body,state};
   let calls=0;
   const attempt=manage({payload,fetch:async()=>{
    calls++;
    return Response.json({
     test_mode,active:true,canCancel:true,status:'open',url:'https://checkout.stripe.com/c/pay/example',
     packages:['demo'],invoices:[{id:'in_test',status:'paid',amount:100,paidAt:1700000000}],
     balanceComplete:true,paymentsComplete:true,id:'in_test',base64:'JVBERi0='
    });
   }});
   if(action==='invoices'){
    const {result,state:saved}=await attempt;
    assert.equal(result.stale,true);
    assert.notEqual(result.balanceComplete,true);
    assert.deepEqual(result.invoices,[]);
    assert.deepEqual(saved.invoiceHistory.invoices,[]);
   }else{
    await assert.rejects(attempt,/Invalid environment|Invalid catalogue|Invalid order status/);
   }
   assert.equal(calls,1);
   assert.deepEqual(state,original);
  });
 }
}
