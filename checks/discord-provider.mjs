// Run from the communication bundle with WORKSPACE_CORE and
// WORKSPACE_DISCORD_TEST_PROVIDER set as for the other compatibility tests.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import test from 'node:test';

const core = path => import(pathToFileURL(resolve(process.env.WORKSPACE_CORE,path)));
const {reconcilePackageConnections,packageRelations,setPackageConnection,assertPackageConnection} =
  await core('src/lib/server/package_connection_policy.js');
const {integrationProviderCandidates,authorizeBoundAction} = await core('runtime/integration_bindings.js');
const providerFile = pathToFileURL(resolve(process.env.WORKSPACE_DISCORD_TEST_PROVIDER));
const {packageManifestPath} = await core('runtime/package_metadata_fs.js');
const provider = JSON.parse(readFileSync(packageManifestPath(fileURLToPath(new URL('../',providerFile)))));
const manifest = JSON.parse(readFileSync(new URL('../modules/discord/meta/manifest.json',import.meta.url)));
const dependency = provider.integration_id;
const item = (id,manifest,repo,branch,path) => ({
  manifest, instance_id:id, enabled:true, installed_at:'2026-01-01T00:00:00Z',
  source:{type:'github',verified_owner:'osauhing-x',branch,path,
    repository:'https://github.com/Osauhing-X/workspace_'+repo+'_bundles'}
});

test('Discord integration selection and reciprocal approval are independent',()=>{
  const caller=item('discord-module',manifest,'public','communication_bundle','modules/discord');
  const target=item('discord-provider',provider,'premium','infrastructure_bundle','integrations/discord');
  caller.integration_bindings={[dependency]:target.instance_id};
  const registry={installed:[caller,target]};
  reconcilePackageConnections(registry);
  const selected=()=>integrationProviderCandidates(registry.installed,caller,dependency);
  const relation=packageRelations(registry.installed).find(r=>r.requester===caller&&r.provider===target);
  assert.ok(relation);
  const set=(side,enabled)=>setPackageConnection(registry,side.instance_id,
    {operation:'set',connection_id:relation.id,enabled});
  const admit=()=>assertPackageConnection(caller,target,'integration',dependency);
  set(caller,true);
  set(target,true);
  assert.deepEqual(selected(),[target]);
  assert.doesNotThrow(admit);
  for(const side of [caller,target]){
    set(side,false);
    assert.throws(admit,/approval/);
    set(side,true);
    assert.doesNotThrow(admit);
  }
  for(const mapping of manifest.ui.provider_actions){
    assert.equal(mapping.integration_id,dependency);
    assert.ok(manifest.integrations.find(i=>i.id===dependency).actions.includes(mapping.action));
    const action=provider.actions.find(a=>a.id===mapping.action);
    assert.ok(action,mapping.action);
    authorizeBoundAction(caller,target,dependency,action,{execution:'management'});
  }
  const restricted=provider.actions.find(a=>a.id==='partner-sources');
  assert.ok(restricted);
  assert.throws(()=>authorizeBoundAction(caller,target,dependency,restricted,{execution:'management'}));
  caller.integration_bindings[dependency]='different-installation';
  assert.deepEqual(selected(),[]);
});
