import test from 'node:test';
import assert from 'node:assert/strict';
import {handle} from '../data/developments.mjs';

const key='19018f44-586f-4341-bda1-046c16f250b7';
const actor={source:'local',id:'local-owner'};
const request=(operation,body,state,who=actor)=>handle({payload:{operation,body,state},actor:who});
const sample={action:'save',revision:0,key,form:{name:'Customer portal',scope:'individual',kind:'module',id:'customer-portal',version:'0.1.0'},cards:[{id:'one',title:'Keep this',status:'done'}],catalog:[{id:'kanban',kind:'module',name:'Kanban',requires:['calendar']}],selected:['kanban']};

test('saves a named brief, lists it and restores finished tasks and dependencies',()=>{
 const saved=request('write',sample,{});
 assert.equal(saved.result.revision,1);
 assert.equal(request('read',null,saved.state).result.developments[0].name,'Customer portal');
 const d=request('write',{key,action:'open'},saved.state).result.development;
 assert.equal(d.cards[0].status,'done');
 assert.deepEqual(d.selected,['kanban']);
 assert.deepEqual(d.catalog[0].requires,['calendar']);
 assert.equal(request('write',{...sample,revision:1,exported:true},saved.state).result.exported,true);
});

test('rejects unauthorized users and stale writes, isolates owner data',()=>{
 const stored=request('write',sample,{}).state;
 assert.throws(()=>request('read',null,stored,{source:'ldap',id:'local-owner'}),/Local owner/);
 assert.equal(request('read',null,stored,{source:'local',id:'other'}).result.developments.length,0);
 assert.match(request('write',{key,action:'open'},stored,{source:'local',id:'other'}).result.error,/no longer exists/);
 assert.match(request('write',sample,stored).result.error,/updated elsewhere/);
});
