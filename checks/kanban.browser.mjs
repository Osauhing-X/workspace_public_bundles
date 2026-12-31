// Run node checks/kanban.browser.mjs with WORKSPACE_CORE pointing to a built
// Core checkout and playwright-core on the module path. Uses disposable storage.
import assert from 'node:assert/strict';
import {cpSync, readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const {chromium} = createRequire(import.meta.url)('playwright-core');
if (!process.env.WORKSPACE_CORE) throw Error('Set WORKSPACE_CORE first');
process.chdir(process.env.WORKSPACE_CORE);
const core = path => import(pathToFileURL(resolve(path)));
const {workMailRuntime} = await core('tests/helpers/work_mail_runtime.js');
const {readExtensionRegistry,saveExtensionRegistry} = await core('src/lib/server/extension_registry.js');
const fixture = await workMailRuntime();
let browser;
try {
  browser = await chromium.launch();
  const id = 'kanban-test';
  const installed_path = resolve(process.env.CORE_DATA_PATH,'type_packages',id,'code');
  cpSync(new URL('../modules/kanban/',import.meta.url),installed_path,{recursive:true});
  const manifest = JSON.parse(readFileSync(resolve(installed_path,'meta/manifest.json')));
  const registry = readExtensionRegistry();
  const item = {
    instance_id:id, manifest, installed_path, enabled:true, runtime_status:'ready',
    installed_at:'2026-01-01T00:00:00Z',
    source:{type:'github', verified_owner:'osauhing-x', branch:'team_bundle',
      repository:'https://github.com/Osauhing-X/workspace_public_bundles', path:'modules/kanban'}
  };
  registry.installed.push(item);
  saveExtensionRegistry(registry);
  const page = await browser.newPage({viewport:{width:1280,height:840}});
  page.setDefaultTimeout(10000);
  const [name,value] = fixture.cookie.split('=');
  await page.context().addCookies([{name,value,url:fixture.origin}]);
  await page.route('**/*',route => new URL(route.request().url()).origin === fixture.origin
    ? route.continue() : route.abort());
  const errors = [];
  page.on('pageerror',error => errors.push(error.message));
  await page.goto(fixture.origin+'/library/modules/'+id);
  const frame = page.frameLocator('iframe[title="Kanban"]').first();
  const add = frame.getByText('Add Card',{exact:true}).first();
  await add.waitFor();
  const close = page.locator('#workspace-side-shell .sidebar-close');
  if (await close.isVisible()) await close.click();
  await page.mouse.move(900,500);
  await add.click();
  await frame.locator('input:visible').nth(1).fill('Synthetic release');
  await frame.locator('textarea:visible').first().fill('Test description');
  await frame.getByPlaceholder('Design, Follow-up').fill('Review');
  const post = page.waitForResponse(r => r.request().method()==='POST'
    && new URL(r.url()).pathname==='/modules/'+id+'/api/CRUD');
  await frame.getByText('Save Card',{exact:true}).click();
  assert.equal((await post).status(),200);
  await page.reload();
  await frame.getByText('Synthetic release',{exact:true}).first().waitFor();

  // Exercise the real member worker and storage with a synthetic group grant.
  const {dashboardModuleOperation} = await core('src/lib/server/dashboard_data.js');
  const principal = {authenticated:true,source:'workspace',user_id:'worker-id',
    role:'member',group_ids:['team'],email:'worker@example.test'};
  const context = {owner:'owner@example.test',installationId:'synthetic-installation',
    groups:[{id:'team',members:[principal.email],packages:[id]}],
    installed:[{...item,readiness:{ready:true}}]};
  const call = (action,body={}) => dashboardModuleOperation(principal,id,action,body,{context:()=>context});
  const current = await call('read');
  assert.equal(current.user_email,principal.email);
  const card = current.settings.kanbans.flatMap(k=>k.cards).find(c=>c.title==='Synthetic release');
  assert.ok(card);
  card.title='Member release';
  const patch = {expected_revision:current.revision,settings:current.settings};
  await call('settings',patch);
  await assert.rejects(call('settings',patch),{status:409});
  const updated = await call('read');
  context.groups[0].packages=[];
  await assert.rejects(call('read'),/unavailable/);
  await assert.rejects(call('settings',{...patch,expected_revision:updated.revision}),/unavailable/);
  await page.setViewportSize({width:360,height:800});
  await page.reload();
  await frame.getByText('Member release',{exact:true}).first().waitFor();
  await frame.getByText('Review',{exact:true}).last().waitFor();
  assert.ok(await frame.locator('body').evaluate(el=>el.scrollWidth<=innerWidth+1));
  assert.deepEqual(errors,[]);
  console.log('Kanban owner, member, conflict, revocation and mobile reload passed');
} finally {
  try { await browser?.close(); } finally { await fixture.stop(); }
}
