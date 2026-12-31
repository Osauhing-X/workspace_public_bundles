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
  const path='applications/site/meta/manifest.json';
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
  assert.equal(JSON.parse(exported['applications/other/meta/manifest.json']).permissions,undefined);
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

test('imported identity follows its row through save and reload, never a renamed ID',async()=>{
  await import('../ui/generator.js');
  const {files,zip,importBrief}=globalThis.AIPrompt;
  const form={scope:'bundle',name:'Bundle'};
  const base={name:'Site',id:'site',kind:'application',version:'1.0.0'};
  const data=files({...form,cards:sample.cards,children:[base,{...base,id:'sync',kind:'service',integrationId:'ee.test.sync'}]});
  const path='applications/site/meta/manifest.json';
  const original={...JSON.parse(data[path]),runtime:{type:'node',port:4812},environment:[{key:'EXAMPLE'}],permissions:['test']};
  data[path]=JSON.stringify(original);
  const imported=await importBrief(zip(data));
  const sourceManifest=imported.previousManifest;
  const save=(children,state={},revision=0)=>request('write',{...sample,form,sourceManifest,children,revision},state);
  const open=state=>request('write',{key,action:'open'},state).result.development.children;
  const first=save(imported.children);
  const [site,sync]=open(first.state);
  assert.equal(site.originId,'site');
  assert.equal(sync.kind,'service');
  const generate=children=>files({...form,children,cards:sample.cards,previousManifest:sourceManifest,mode:'existing'});
  for(const edited of [{...site,id:'renamed'},{...site,id:'other',kind:'module'},{...site,kind:'module'},
      {...sync,kind:'integration'},{...sync,integrationId:'ee.test.other'}]){
    assert.throws(()=>generate([edited]),/must keep/);
    assert.match(save([edited],first.state,1).result.error,/must keep/);
  }
  assert.deepEqual(JSON.parse(generate([sync,site])[path]),original);
  const replacement={...base,id:'replacement',originId:''};
  const second=save([sync,replacement],first.state,1);
  const exported=generate(open(second.state));
  assert.equal(exported[path],undefined);
  assert.equal(JSON.parse(exported['applications/replacement/meta/manifest.json']).runtime.type,'static');
  assert.equal(JSON.parse(exported['services/sync/meta/manifest.json']).integration_id,'ee.test.sync');
  assert.throws(()=>generate([{...replacement,id:'site'}]),/imported package/);
  assert.equal(exported['manifest.json'].includes('originId'),false);
});

test('legacy saved imports pin matching rows and reject missing or replaced source data',async()=>{
  await import('../ui/generator.js');
  const {files,zip,importBrief}=globalThis.AIPrompt;
  const form={scope:'bundle',name:'Old brief'};
  const children=[{id:'portal',name:'Portal',kind:'application',version:'1.0.0'}];
  const data=files({...form,children,cards:sample.cards});
  const body={...sample,form,children,sourceManifest:JSON.parse(data['manifest.json'])};
  assert.match(request('write',body,{}).result.error,/Re-import the original ZIP/);
  body.sourceManifest=(await importBrief(zip(data))).previousManifest;
  const saved=request('write',body,{});
  assert.equal(saved.state.developments[0].children[0].originId,'portal');
  assert.match(request('write',{...body,revision:1,sourceManifest:null},saved.state).result.error,/Re-import/);
  assert.match(request('write',{...body,form:sample.form},{}).result.error,/keep its scope/);
});
