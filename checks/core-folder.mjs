// Run with node --test checks/core-folder.mjs and WORKSPACE_CORE pointing
// to a trusted Core checkout with dependencies installed. No live registry.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const core = path => import(pathToFileURL(resolve(process.env.WORKSPACE_CORE, path)));
const {validateManifest} = await core('runtime/manifest.js');
const {scopeRegistry} = await core('src/lib/server/scope_registry.js');
const {storedFolderCommand, storedFolderEndpoint, publicFolderSnapshot} = await core('src/lib/server/scope_folder.js');
const branch = 'workflow';

for (const path of ["addons/automations"]) {
  const manifest = JSON.parse(readFileSync(new URL('../' + path + '/meta/manifest.json', import.meta.url)));
  const source = {type:'github', repository:'https://github.com/Osauhing-X/workspace_public_bundles',
    verified_owner:'osauhing-x', branch, path};
  const item = {manifest, source, instance_id:'sample', enabled:true, installed_at:'2026-01-01T00:00:00Z'};

  test(path + ' validates against Core and retains its entry contract', async () => {
    assert.deepEqual(validateManifest(manifest, manifest.kind).errors, []);
    const {isWorkspaceAutomations} = await core('src/lib/package_kind.js');
    const {activeCoreFeatures} = await core('runtime/core_addons.js');
    assert.equal(isWorkspaceAutomations(item), true);
    assert.equal(isWorkspaceAutomations({...item, source:{...source, path:'other'}}), false);
    const features = items => activeCoreFeatures(items).features;
    assert.deepEqual(features([item]), ['automations']);
    assert.deepEqual(features([item, {...item, instance_id:'second'}]), []);
    assert.deepEqual(features([{...item, disabled_by_admin:true}]), []);
  });

  test(path + ' receives only an exact, twice-approved Folder read', () => {
    const registry = scopeRegistry({version:1, domains:[], members:[], interfaces:[], records:{}}, [item]);
    const snapshot = () => publicFolderSnapshot(registry.snapshot());
    const change = command => registry.change(storedFolderCommand({...command, revision:snapshot().revision}));
    const target = {kind:'folder', id:'sample-folder'};
    change({action:'folder.create', id:target.id, name:'Fixture', description:''});
    change({action:'membership.set', packageId:item.instance_id, folderId:target.id});
    assert.equal(snapshot().packages[0].folderId, target.id);
    const ref = storedFolderEndpoint(target);
    const read = () => registry.data(item.instance_id, ref, '/example', 'GET');
    registry.data(null, ref, '/example', 'PUT', {value:42});
    assert.throws(read, {status:403});
    change({action:'interface.create', source:{kind:'package', id:item.instance_id}, target,
      direction:'outgoing', method:'GET', path:'/example', enabled:true});
    const id = snapshot().interfaces[0].id;
    const approve = (side, approved) => change({action:'interface.approve', id, side, approved});
    approve('source', true);
    assert.throws(read, {status:403});
    approve('target', true);
    assert.deepEqual(read(), {value:42});
    assert.throws(() => registry.data(item.instance_id, ref, '/other', 'GET'), {status:403});
    assert.throws(() => registry.data(item.instance_id, ref, '/example', 'DELETE'), {status:403});
    approve('target', false);
    assert.throws(read, {status:403});
    assert.throws(() => storedFolderEndpoint({kind:'domain', id:target.id}), {status:400});
  });
}
