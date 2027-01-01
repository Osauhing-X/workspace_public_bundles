const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../ui/generator.js');
const {files,zip,importBrief}=global.AIPrompt;
const fixture={name:'Töölaud',id:'toolaud',description:'Ülevaade',kind:'module',version:'0.1.0',cards:[{id:'one',title:'Kuva vaade',description:'Säilita olemasolev',status:'done'}]};
test('creates a UTF-8 prompt brief and restores cards on import',async()=>{
  const data=files(fixture);
  assert.equal(Object.keys(data).length,5);
  assert.equal(JSON.parse(data['meta/manifest.json']).kind,'module');
  const read=await importBrief(zip(data));
  assert.equal(read.previousManifest.name,'Töölaud');
  assert.deepEqual(read.cards,fixture.cards);
  const updated=files({...fixture,...read,mode:'existing',version:'0.2.0'});
  assert.equal((await importBrief(zip(updated))).history.length,2);
});
test('preserves declared permissions and runtime in an imported manifest',()=>{
  const old={...fixture,environment:[{key:'EXAMPLE'}],runtime:{type:'node'},ui:{document:'ui/index.html'}};
  const m=JSON.parse(files({...fixture,mode:'existing',previousManifest:old})['meta/manifest.json']);
  assert.deepEqual(m.environment,old.environment);
  assert.deepEqual(m.ui,old.ui);
  assert.deepEqual(m.runtime,old.runtime);
});
test('bundle uses plural modules path and unique children',async()=>{
  const child={...fixture,id:'overview'};
  const data=files({...fixture,scope:'bundle',children:[child]});
  assert.equal(JSON.parse(data['manifest.json']).id,undefined);
  assert.equal(JSON.parse(data['modules/overview/meta/manifest.json']).id,'overview');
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

test('service identity survives brief and ZIP round trips without turning into an integration',async()=>{
  const service={...fixture,kind:'service',integrationId:'ee.example.sync'};
  const data=files(service);
  const read=await importBrief(zip(data));
  assert.equal(read.previousManifest.kind,'integration');
  assert.equal(read.previousManifest.service,true);
  assert.equal(global.AIPrompt.displayKind(read.previousManifest),'service');
  assert.throws(()=>files({...service,...read,mode:'existing',kind:'integration'}),/keep/);
  assert.throws(()=>files({...service,...read,mode:'existing',integrationId:'ee.example.changed'}),/integration ID/);
  const legacy={...fixture,kind:'service'};
  const migrated=files({...service,mode:'existing',previousManifest:legacy});
  assert.equal(JSON.parse(migrated['meta/manifest.json']).service,true);
  assert.throws(()=>files({...service,integrationId:''}),/integration ID/);
});
test('bundle preserves service path and separates application port suggestions',async()=>{
  const children=[{...fixture,kind:'service',integrationId:'ee.example.sync'},
    ...['alpha','beta'].map(id=>({...fixture,id,kind:'application',description:''}))];
  const bundle=files({...fixture,scope:'bundle',children});
  const restored=await importBrief(zip(bundle));
  assert.equal(restored.previousManifest.packages[0].path,'services/toolaud/meta/manifest.json');
  assert.equal(restored.children[0].service,true);
  assert.notEqual(restored.children[1].runtime.port,restored.children[2].runtime.port);
  assert.ok(!('description' in restored.children[1]));
  const again=files({...fixture,...restored,scope:'bundle'});
  assert.equal(again['services/toolaud/meta/manifest.json'],bundle['services/toolaud/meta/manifest.json']);
});

test('repairs obsolete empty Application runtime but preserves a configured runtime',()=>{
  const app={...fixture,kind:'application',mode:'existing'};
  const exportRuntime=runtime=>JSON.parse(files({...app,previousManifest:{...fixture,kind:'application',runtime}})['meta/manifest.json']).runtime;
  assert.equal(exportRuntime({type:'none'}).type,'static');
  const configured={type:'node',port:4100,command:['node','server.js']};
  assert.deepEqual(exportRuntime(configured),configured);
  for(const id of ['a','x'.repeat(64)])assert.throws(()=>files({...fixture,id}),/valid package ID/);
});

test('imported scope cannot switch and incomplete old bundle rows require the original ZIP',async()=>{
  const app={...fixture,kind:'application'};
  const bundle={...fixture,scope:'bundle',children:[app]};
  const legacy=JSON.parse(files(bundle)['manifest.json']);
  const individual=JSON.parse(files(app)['meta/manifest.json']);
  assert.throws(()=>files({...bundle,previousManifest:individual}),/keep its scope/);
  assert.throws(()=>files({...app,scope:'individual',previousManifest:legacy}),/keep its scope/);
  assert.throws(()=>files({...bundle,mode:'existing',previousManifest:legacy}),/Re-import the original ZIP/);
  const data=files({...bundle,children:[{...fixture,kind:'service',integrationId:'ee.example.sync'}]});
  const path='services/toolaud/meta/manifest.json';
  const old=JSON.parse(data[path]);
  delete old.integration_id;
  data[path]=JSON.stringify(old);
  const restored=await importBrief(zip(data));
  restored.children[0].integrationId='ee.example.repaired';
  const result=files({...bundle,...restored,mode:'existing'});
  assert.equal(JSON.parse(result[path]).integration_id,'ee.example.repaired');
});

test('legacy individual and child manifest imports upgrade to canonical meta, conflicting copies fail',async()=>{const individual=files(fixture);const oldIndividual={...individual,'manifest.json':individual['meta/manifest.json']};delete oldIndividual['meta/manifest.json'];assert.equal((await importBrief(zip(oldIndividual))).previousManifest.id,fixture.id);await assert.rejects(importBrief(zip({...individual,'manifest.json':individual['meta/manifest.json']})),/Conflicting/);const bundle=files({...fixture,scope:'bundle',children:[fixture]});const canonical='modules/toolaud/meta/manifest.json',legacy='modules/toolaud/manifest.json';const root=JSON.parse(bundle['manifest.json']);root.packages[0].path=legacy;const oldBundle={...bundle,'manifest.json':JSON.stringify(root),[legacy]:bundle[canonical]};delete oldBundle[canonical];const imported=await importBrief(zip(oldBundle));assert.equal(imported.children[0].id,fixture.id);assert.ok(files({...fixture,...imported,scope:'bundle'})[canonical]);await assert.rejects(importBrief(zip({...oldBundle,[canonical]:bundle[canonical]})),/conflicting/);});
