const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../ui/generator.js');
const {files,zip,importBrief}=global.AIPrompt;
const fixture={name:'Töölaud',id:'toolaud',description:'Ülevaade',kind:'module',version:'0.1.0',cards:[{id:'one',title:'Kuva vaade',description:'Säilita olemasolev',status:'done'}]};
test('creates a UTF-8 prompt brief and restores cards on import',async()=>{
  const data=files(fixture);
  assert.equal(Object.keys(data).length,5);
  assert.equal(JSON.parse(data['manifest.json']).kind,'module');
  const read=await importBrief(zip(data));
  assert.equal(read.previousManifest.name,'Töölaud');
  assert.deepEqual(read.cards,fixture.cards);
  const updated=files({...fixture,...read,mode:'existing',version:'0.2.0'});
  assert.equal((await importBrief(zip(updated))).history.length,2);
});
test('preserves declared permissions and runtime in an imported manifest',()=>{
  const old={...fixture,environment:[{key:'EXAMPLE'}],runtime:{type:'node'},ui:{document:'ui/index.html'}};
  const m=JSON.parse(files({...fixture,mode:'existing',previousManifest:old})['manifest.json']);
  assert.deepEqual(m.environment,old.environment);
  assert.deepEqual(m.ui,old.ui);
  assert.deepEqual(m.runtime,old.runtime);
});
test('bundle uses plural modules path and unique children',async()=>{
  const child={...fixture,id:'overview'};
  const data=files({...fixture,scope:'bundle',children:[child]});
  assert.equal(JSON.parse(data['manifest.json']).id,undefined);
  assert.equal(JSON.parse(data['modules/overview/manifest.json']).id,'overview');
  assert.equal((await importBrief(zip(data))).children[0].id,'overview');
  assert.throws(()=>files({...fixture,scope:'bundle',children:[child,child]}),/different/);
});
test('rejects invalid names, paths, unrelated files and changed identity',async()=>{
  assert.throws(()=>files({...fixture,id:'../../etc'}),/valid package ID/);
  assert.throws(()=>zip({'../escape':'bad'}),/Unsafe/);
  await assert.rejects(importBrief(zip({'unrelated.txt':'hello'})),/missing/);
  assert.throws(()=>files({...fixture,mode:'existing',previousManifest:{...fixture,kind:'service'}}),/keep/);
});
test('rejects corrupted ZIP contents',async()=>{
  const raw=new Uint8Array(await zip(files(fixture)).arrayBuffer());
  raw[50]^=0xff;
  await assert.rejects(importBrief(new Blob([raw])),/integrity/);
});
