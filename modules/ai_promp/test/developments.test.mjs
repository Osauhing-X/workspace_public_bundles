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

test('import, save, reopen and reorder keep configuration with the original child',async()=>{
  await import('../ui/generator.js');
  const {files,zip,importBrief}=globalThis.AIPrompt;
  const form={scope:'bundle',name:'Portal bundle'};
  const children=['site','other'].map(id=>({id,name:id,kind:'application',version:'1.0.0'}));
  const data=files({...form,children,cards:sample.cards});
  const path='applications/site/manifest.json';
  const original={...JSON.parse(data[path]),schema_version:2,description:'Keep me',
    runtime:{type:'node',port:4812,command:['node','server.js']},permissions:['fixture']};
  data[path]=JSON.stringify(original);
  const read=await importBrief(zip(data));
  const saved=request('write',{...sample,form,sourceManifest:read.previousManifest,children:read.children},{});
  const d=request('write',{key,action:'open'},saved.state).result.development;
  d.children.reverse();
  d.children[1].name='Updated';
  const exported=files({...d.form,children:d.children,cards:d.cards,previousManifest:d.sourceManifest,mode:'existing'});
  assert.deepEqual(JSON.parse(exported[path]),{...original,name:'Updated'});
  assert.equal(JSON.parse(exported['applications/other/manifest.json']).permissions,undefined);
  assert.ok(!exported['manifest.json'].includes('original'));
  assert.equal((await importBrief(zip(exported))).children[1].runtime.port,4812);
  d.children[1].kind='module';
  assert.throws(()=>files({...form,children:d.children,cards:d.cards,previousManifest:d.sourceManifest,mode:'existing'}),/keep/);
  data[path]=JSON.stringify({...original,id:'different'});
  await assert.rejects(importBrief(zip(data)),/identity mismatch/);
});

test('rejects oversized source metadata instead of dropping declarations',()=>{
  const result=request('write',{...sample,sourceManifest:{name:'x'.repeat(32000)}},{});
  assert.match(result.result.error,/save limit/);
  assert.equal(result.state,undefined);
});
