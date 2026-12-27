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
