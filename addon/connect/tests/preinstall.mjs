import {mkdtempSync,cpSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

// The preinstall fixture can target a migrated or an earlier starter checkout.
function readFixtureManifest(packageRoot){
  const paths=[join(packageRoot,'meta','manifest.json'),join(packageRoot,'manifest.json')];
  const descriptors=paths.filter(path=>existsSync(path));
  assert.equal(descriptors.length,1,`Expected exactly one fixture manifest at ${packageRoot}`);
  return JSON.parse(readFileSync(descriptors[0],'utf8'));
}

const checkout=process.env.CORE_CHECKOUT;
if(!checkout)throw Error('Set CORE_CHECKOUT to the Workspace Core checkout');
const root=mkdtempSync(join(tmpdir(),'starter-preinstall-'));
try{
 process.chdir(checkout);
 process.env.CORE_DATA_PATH=root;
 process.env.EXTENSIONS_DB_PATH=join(root,'extensions.json');
 const server=file=>import(pathToFileURL(join(checkout,'src/lib/server',file)));
 const {bootstrapPackages}=await server('package_bootstrap.js');
 const {readExtensionRegistry,removeExtension}=await server('extension_registry.js');
 const repository='https://github.com/Osauhing-X/workspace_public_bundles';
 const branch=process.env.STARTER_CHECKOUT?'starter':'dev/connect-management';
 const source={repository,branch,id:'github-starter',public_access:true,status:'ready'};
 const base=repository+'/tree/'+source.branch+'/';
 const compose=readFileSync(join(checkout,'docker-compose.yml'),'utf8');
 const targets=compose.match(/https:\/\/github\.com\/[^\s}]+\/tree\/starter\/[^\s}]+/g);
 const paths=['addon/connect','modules/ai_promp'];
 assert.deepEqual(targets,paths.map(path=>repository+'/tree/starter/'+path));
 // Simulate the downloaded repository with this candidate's unmodified packages.
 writeFileSync(join(root,'repositories.json'),JSON.stringify({repositories:[source]}));
 const bundle=process.env.STARTER_CHECKOUT||fileURLToPath(new URL('../../../',import.meta.url));
 for(const path of paths)cpSync(join(bundle,path),join(root,'repositories',source.id,path),{recursive:true});
 const installed=()=>readExtensionRegistry().installed;
 const initial=installed().map(x=>x.instance_id);
 assert.ok(!installed().some(x=>['extaas-connect-account','ai-promp'].includes(x.manifest.id)));
 const config=process.env.STARTER_CHECKOUT?{WORKSPACE_PREINSTALL:targets.join(' ')}:{
  WORKSPACE_SOURCES:repository+'/tree/'+branch,
  WORKSPACE_PREINSTALL:paths.map(path=>base+path).join(' ')
 };
 await bootstrapPackages(config);
 await bootstrapPackages(config);
 const entries=installed().filter(x=>!initial.includes(x.instance_id));
 assert.equal(entries.length,2);
 for(const path of paths){
  const entry=entries.find(x=>x.source.path===path);
  assert.ok(entry,path);
  assert.equal(entry.source.branch,source.branch);
  assert.equal(entry.source.repository_id,source.id);
  assert.equal(entry.enabled,false);
  const manifest=readFixtureManifest(join(bundle,path));
  assert.equal(entry.manifest.id,manifest.id);
  assert.equal(entry.manifest.version,manifest.version);
  console.log(path,manifest.version);
  if(!process.env.STARTER_CHECKOUT&&path==='addon/connect'){
   assert.equal(entry.manifest.ui.document,'ui/index.html');
   assert.equal(entry.manifest.ui.data.entry,'api/manage.mjs');
  }
  for(const file of [manifest.ui?.document,manifest.ui?.data?.entry,manifest.logo].filter(Boolean)){
   assert.deepEqual(readFileSync(join(entry.installed_path,file)),readFileSync(join(bundle,path,file)));
  }
 }
 for(const entry of entries)removeExtension(entry.instance_id);
 await bootstrapPackages(config);
 assert.deepEqual(installed().map(x=>x.instance_id),initial);
 console.log('Compose preinstall, package files, source ownership and removal PASS');
}finally{rmSync(root,{recursive:true,force:true})}
