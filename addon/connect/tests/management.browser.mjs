// Set CORE_CHECKOUT to a built Core checkout. No external billing requests are made.
import {pathToFileURL,fileURLToPath} from 'node:url';
if(!process.env.CORE_CHECKOUT)throw Error('Set CORE_CHECKOUT');
process.chdir(process.env.CORE_CHECKOUT);
const core=pathToFileURL(process.cwd()+'/');
const {workMailRuntime}=await import(new URL('tests/helpers/work_mail_runtime.js',core));
const {readExtensionRegistry,saveExtensionRegistry}=await import(new URL('src/lib/server/extension_registry.js',core));
const {coreLicenseSettings}=await import(new URL('src/lib/server/core_license.js',core));
import fs from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
process.env.NODE_OPTIONS='--import='+new URL('./catalogue-fixture.mjs',import.meta.url).href;
process.env.CORE_CATALOGUE_TEST_ENDPOINT='https://iseteenindus.oux.ee/@_account/connect/order';
const fixture=await workMailRuntime(),browser=await chromium.launch();
try{
 const path=resolve(process.env.CORE_DATA_PATH,'type_packages','connect-test','code');fs.cpSync(fileURLToPath(new URL('../',import.meta.url)),path,{recursive:true});fs.writeFileSync(path+'/api/fixture.mjs',`import {manage as handler} from './manage.mjs';export const manage=async ctx=>{const output=await handler({...ctx,fetch:async(url,request)=>{const {operation}=JSON.parse(request.body);if(operation==='checkout'&&JSON.parse(request.body).days===6)return Response.json({status:'expired',test_mode:true});if(operation==='checkout')return Response.json({status:'open',url:'https://checkout.stripe.com/test',test_mode:true});if(operation==='invoices'&&ctx.payload.state.invoiceHistory&&!(ctx.payload.state.invoiceHistory.needsRefresh===true&&ctx.payload.state.previousOrders?.length===1))throw Error('Repeated invoice request');if(operation==='status'&&['requested','completed'].includes(ctx.payload.state.subscription?.cancellation)&&!ctx.payload.state.pendingSecret)return Response.json({test_mode:true,active:false,mode:'inactive',canCancel:false,canReorder:true,cancellation:'completed'});return Response.json({test_mode:true,...(operation==='packages'?{packages:['fixture']}:operation==='pdf'?{base64:Buffer.from('%PDF-1.7\\n%%EOF').toString('base64'),id:JSON.parse(request.body).invoiceId,...(JSON.parse(request.body).invoiceId==='in_due'&&!(ctx.payload.state.fixtureDueChecks>=2)?{invoice:{id:'in_due',number:'TEST-DUE',amount:235,dueAt:1700000000,status:'open',pdf:true}}:JSON.parse(request.body).invoiceId==='in_due'?{invoice:{id:'in_due',number:'TEST-DUE',amount:235,paidAt:1700000500,status:'paid',pdf:true}}:{})}:operation==='invoices'?{balanceComplete:true,paymentsComplete:true,invoices:ctx.payload.state.subscription?.serviceId==='sub_next'&&request.headers.authorization==='Bearer '+ctx.payload.state.secret?[{id:'in_due',number:'TEST-DUE',amount:235,dueAt:1700000000,status:'open',pdf:true},{id:'in_pending',number:'TEST-OPEN',amount:500,dueAt:4102444800,status:'open',pdf:false}]:[{id:'in_ABC',number:'TEST-2026-01',pdf:true,amount:300,paidAt:1700000000}]}:{serviceId:ctx.payload.state.pendingSecret?'sub_next':'sub_X',active:true,canCancel:operation!=='cancel',cancellation:operation==='cancel'?'requested':null,mode:'recurring',meter:{amount:600,completed:6,accepted:6,start:1700000000,end:1703000000}})})}});if(ctx.payload.body?.invoiceId==='in_due'&&ctx.payload.body?.action==='pdf'&&output.state)output.state.fixtureDueChecks=(ctx.payload.state.fixtureDueChecks??0)+1;return output};`);const manifest=JSON.parse(fs.readFileSync(path+'/meta/manifest.json'));
 manifest.ui.data.entry='api/fixture.mjs';const registry=readExtensionRegistry();
 registry.installed.push({instance_id:'connect-test',manifest,installed_path:path,enabled:true,runtime_status:'ready',source:{type:'github',verified_owner:'osauhing-x',repository:'https://github.com/Osauhing-X/workspace_public_bundles',branch:'dev/connect-management',path:'addon/connect'}});
 saveExtensionRegistry(registry);
 const id=coreLicenseSettings().installation_id;
 const page=await browser.newPage({viewport:{width:360,height:800}});
 const [name,value]=fixture.cookie.split('=');
 await page.context().addCookies([{name,value,url:fixture.origin}]);
 page.setDefaultTimeout(5000);
 page.setDefaultNavigationTimeout(20000);
 const errors=[];
 page.on('pageerror',err=>errors.push(err.message));
 page.on('response',async r=>{if(r.status()>=400)errors.push(r.status()+' '+new URL(r.url()).pathname)});
 await page.goto(fixture.origin+'/addons/connect-test?tab=addon');
 const f=page.frameLocator('iframe[title="Connect"]').first();
 try{
 await f.locator('#start').waitFor();
 const previews=page.getByRole('checkbox',{name:'Show Connect Premium previews in Discovery'});
 await previews.uncheck();
 assert.equal(await page.evaluate(()=>localStorage.getItem('workspace:preview:connect-test:premium')),'hidden');
 await page.reload();
 await f.locator('#start').waitFor();
 assert.equal(await previews.isChecked(),false);
 // Exercise the real Discovery page before subscribing. Independent sources stay
 // visible independently of the Connect catalogue and browser preference.
 const {addCoreStorage,removeCoreStorage}=await import(new URL('src/lib/server/core_settings.js',core));
 const local=resolve(process.env.CORE_DATA_PATH,'preview-source');
 const moduleDir=resolve(local,'modules','local-example');
 fs.mkdirSync(moduleDir,{recursive:true});
 fs.writeFileSync(resolve(moduleDir,'manifest.json'),JSON.stringify({schema_version:1,kind:'module',id:'local-example',version:'1.0.0',name:'Local example',description:'Independent module',environment:[]}));
 addCoreStorage({id:'local-preview',type:'internal',name:'Independent source',path:local});
 const catalogue='**/api/connect-library/catalogue';
 const mixed=route=>route.fulfill({json:[
  {id:'public-example',kind:'module',version:'1.0.0',name:'Public example',tier:'public',description:'Public preview'},
  {id:'locked-example',kind:'module',version:'1.0.0',name:'Locked example',tier:'premium',description:'Premium preview'}
 ]});
 await page.route(catalogue,mixed);
 async function discover(show){
  await page.goto(fixture.origin+'/library/package');
  await page.getByRole('combobox',{name:'Package display'}).selectOption('uninstalled-flat');
  await page.getByRole('heading',{name:'Public example',exact:true}).waitFor();
  await page.getByRole('heading',{name:'Local example',exact:true}).waitFor();
  const locked=page.locator('article').filter({has:page.getByRole('heading',{name:'Locked example',exact:true})});
  assert.equal(await locked.count(),show?1:0);
  if(show){
   await locked.locator('.card-summary').press('Enter');
   await locked.locator('.card-req summary').press('Enter');
   const requirement=locked.getByRole('button',{name:'View Connect Premium, missing'});
   await requirement.waitFor();
   assert.equal(await locked.locator('button:enabled').filter({hasText:/^Install$/}).count(),0);
   await requirement.press('Enter');
   await page.waitForURL(/\/library\/addons\/connect-test/);
  }else await page.goto(fixture.origin+'/addons/connect-test?tab=addon');
  await f.locator('#start').waitFor();
  assert.equal(await previews.isChecked(),show);
 }
 await discover(false);
 await previews.check();
 await discover(true);
 await page.unroute(catalogue,mixed);
 removeCoreStorage('local-preview');
 assert.equal(await page.evaluate(()=>localStorage.getItem('workspace:preview:connect-test:premium')),'visible');
 for(const width of [320,1280]){
  await page.setViewportSize({width,height:840});
  await f.locator('#order').waitFor();
  assert.equal(await f.locator('#plan option[value=one_off]').innerText(),'Prepaid · €10 per day');
  assert.equal(await f.locator('#plan option[value=recurring]').innerText(),'Monthly · €5 per full day');
  assert.equal(await f.locator('#cost').innerText(),'€10.00');
  const close=page.locator('#workspace-side-shell .sidebar-close');
  if(await close.isVisible()){await close.click();await page.mouse.move(width-10,20);await page.waitForTimeout(400)}
  assert.ok(await f.locator('body').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  if(process.env.UI_CAPTURE)await f.locator('main').screenshot({path:process.env.UI_CAPTURE+'/connect-order-'+width+'.png'});
 }
 await page.setViewportSize({width:360,height:800});
 await f.locator('#email').fill('client@example.test');
 await f.locator('#days').fill('6');
 await f.locator('#terms').check();
 await f.locator('#start').click();
 await f.getByText('Payment link expired.',{exact:false}).waitFor();
 assert.equal(await f.locator('#terms').isChecked(),false);
 await f.locator('#days').fill('7');
 assert.equal(await f.locator('#cost').innerText(),'€70.00');
 await f.locator('#terms').check();
 await f.locator('#start').click();
 await f.getByText('Continue to Stripe ↗').waitFor();
 await f.locator('#start').click();
 const anchor=page.getByRole('link',{name:/Continue/});
 await anchor.waitFor();
 const url=new URL(await anchor.getAttribute('href'));
 assert.equal(url.href,'https://checkout.stripe.com/test');
 await page.getByRole('button',{name:'Cancel',exact:true}).click();
 await page.reload();
 await f.locator('#start').waitFor();
 assert.equal(await f.locator('#email').inputValue(),'client@example.test');
 await f.locator('#start').click();
 await f.getByText('Continue to Stripe ↗').waitFor();
 await page.context().route('https://checkout.stripe.com/**',r=>r.fulfill({contentType:'text/html',body:'Fixture'}));
 await f.locator('#start').click();
 const [popup]=await Promise.all([page.context().waitForEvent('page'),anchor.click()]);
 await popup.close();
 await page.bringToFront();
 await f.getByText('0 of 1 saved',{exact:false}).waitFor({timeout:12000});
 await f.getByText('All paid',{exact:true}).waitFor();
 const history=await f.locator('#historyTime').innerText();
 assert.match(history,/Last complete balance check .*Next check/s);
 const times=await f.locator('#historyTime time').evaluateAll(nodes=>nodes.map(node=>Date.parse(node.dateTime)));
 assert.equal(times.length,2);
 assert.equal(times[1]-times[0],12*60*60*1000);
 // A previous all-clear should not look current while a new check is in flight.
 const pendingInvoice=Promise.withResolvers();
 const holdInvoice=async route=>{
  const req=route.request();
  if(req.method()!=='POST'||req.postDataJSON()?.action!=='invoices')return route.continue();
  await pendingInvoice.promise;
  return route.continue();
 };
 await page.route('**/api/CRUD*',holdInvoice);
 try{
  await f.locator('#refresh').click();
  await f.locator('#archive').getByText('Checking invoices…',{exact:true}).waitFor({timeout:5000});
  assert.equal(await f.locator('#balance').getAttribute('data-state'),'checking');
  assert.equal(await f.getByText('All paid',{exact:true}).count(),0);
 }finally{pendingInvoice.resolve()}
 await f.getByText('All paid',{exact:true}).waitFor();
 await page.unroute('**/api/CRUD*',holdInvoice);
 const saved=resolve(process.env.CORE_DATA_PATH,'type_packages/connect-test/data/invoices/in_ABC.paid.pdf');
 assert.equal(fs.existsSync(saved),false);
 await page.reload();
 await f.getByText('0 of 1 saved',{exact:false}).waitFor();
 assert.equal(fs.existsSync(saved),false);
 assert.equal(await f.locator('#historyTime').innerText(),history);
 await f.getByRole('button',{name:'Save PDF TEST-2026-01'}).click();
 await f.getByText('1 of 1 saved',{exact:false}).waitFor();
 assert.equal(fs.readFileSync(saved,'utf8'),'%PDF-1.7\n%%EOF');
 const download=page.waitForEvent('download');await f.getByText('Download PDF',{exact:false}).click();
 assert.equal((await download).suggestedFilename(),'in_ABC.paid.pdf');
 const archive=resolve(saved,'..');
 fs.writeFileSync(resolve(archive,'in_OLDER.pdf'),'%PDF-1.7\n%%EOF');
 fs.writeFileSync(resolve(archive,'private.txt'),'hidden');
 const unavailable=route=>{
  const req=route.request();
  return req.method()==='POST'&&req.postDataJSON()?.action==='invoices'?route.fulfill({json:{unavailable:true}}):route.continue();
 };
 await page.clock.install();
 await page.route('**/api/CRUD*',unavailable);
 await page.reload();
 await f.getByText('Could not refresh invoices.',{exact:false}).waitFor();
 assert.equal(await f.locator('.bill').count(),1);
 assert.equal(await f.locator('#balance').getAttribute('data-state'),'unknown');
 assert.match(await f.locator('#historyTime').innerText(),/Next automatic check in 12 hours/);
 assert.equal(await f.getByText('in_OLDER.pdf').count(),0);
 const offline=page.waitForEvent('download');
 await f.locator('.bill').filter({hasText:'in_ABC.paid.pdf'}).getByRole('button').click();
 assert.equal((await offline).suggestedFilename(),'in_ABC.paid.pdf');
 await page.unroute('**/api/CRUD*',unavailable);
 // Leave the tab open through an outage. No user action or PDF fetch is needed.
 const retries=[];
 const record=req=>{
  if(req.method()==='POST'&&req.url().includes('/api/CRUD')&&['invoices','pdf'].includes(req.postDataJSON()?.action))retries.push(req.postDataJSON().action);
 };
 page.on('request',record);
 await page.clock.fastForward('11:59:00');
 assert.deepEqual(retries,[]);
 await page.clock.fastForward('00:01:01');
 await f.locator('#balance').getByText('All paid',{exact:true}).waitFor();
 page.off('request',record);
 assert.deepEqual(retries,['invoices']);
 await f.getByText('1 of 1 saved',{exact:false}).waitFor();
 assert.equal(await f.locator('.bill').count(),1);
 assert.match(await f.locator('.bill').first().innerText(),/TEST-2026-01/);
 await f.locator('#cancel').click();
 await f.locator('#keep').click();
 assert.ok(await f.locator('#confirm').isHidden());
 await f.locator('#cancel').click();
 await f.locator('#stop').click();
 await f.getByText('Cancellation pending',{exact:true}).waitFor();
 for(const width of [360,1280]){
  await page.setViewportSize({width,height:820});
  await page.waitForTimeout(250);
  assert.ok(await f.locator('body').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  if(process.env.UI_CAPTURE)await f.locator('main').screenshot({path:process.env.UI_CAPTURE+'/connect-billing-'+width+'.png'});
 }
 await f.locator('#refresh').click();
 await page.mouse.move(1100,600);
 const openSidebar=page.locator('#workspace-side-shell .sidebar-close');
 if(await openSidebar.isVisible())await openSidebar.click();
 await f.getByText('Subscribe again',{exact:true}).click();
 await f.getByText('New order',{exact:true}).waitFor();
 assert.equal(await f.locator('#terms').isChecked(),false);
 assert.equal(await f.locator('#email').inputValue(),'');
 await f.locator('#plan').selectOption('recurring');
 assert.equal(await f.locator('#duration').isHidden(),true);
 await f.locator('#email').fill('renew@example.test');
 await f.locator('#terms').check();
 await f.locator('#start').click();
 await f.getByText('Continue to Stripe ↗').waitFor();
 // Deliver a cached response from the previous order after renewal succeeds.
 const held=Promise.withResolvers(),release=Promise.withResolvers();
 const slowHistory=async route=>{
  const req=route.request();
  if(req.method()!=='POST'||req.postDataJSON()?.action!=='invoices'||held.once)return route.continue();
  held.once=true;
  const response=await route.fetch();
  held.resolve();
  await release.promise;
  await route.fulfill({response});
 };
 await page.route('**/api/CRUD*',slowHistory);
 await page.reload();
 await f.getByText('New order',{exact:true}).waitFor();
 assert.equal(await f.locator('#email').inputValue(),'renew@example.test');
 const timeout=setTimeout(()=>held.reject(Error('Expected previous invoice request')),10000);
 try{
  await held.promise;
  await f.locator('#refresh').click();
  await f.locator('#status').getByText('Active',{exact:true}).waitFor();
 }finally{clearTimeout(timeout);release.resolve()}
 await f.locator('#balance').getByText(/2 unpaid.*7[.]35 due.*1 overdue/).waitFor({timeout:5000});
 await page.unroute('**/api/CRUD*',slowHistory);
 assert.equal(await f.locator('#balance').getAttribute('data-state'),'overdue');
 assert.equal(await f.locator('.bill[data-state=due]').count(),1);
 assert.equal(await f.locator('.bill[data-state=overdue]').count(),1);
 for(const width of [320,1280]){
  await page.setViewportSize({width,height:820});
  await page.waitForTimeout(300);
  assert.ok(await f.locator('.overview').evaluate(el=>{
   const {right,bottom}=el.getBoundingClientRect();
   return right<=innerWidth && bottom<360 && bottom<=document.querySelector('.grid').getBoundingClientRect().top && el.scrollWidth<=el.clientWidth+1;
  }));
  for(const [state,label] of [['overdue','Overdue'],['due','Unpaid'],['paid','Paid']]){
   assert.equal(await f.locator('.bill[data-state='+state+'] .payment-status').first().innerText(),label);
  }
  const amounts=await f.locator('.bill strong').evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().right));
  assert.ok(Math.max(...amounts)-Math.min(...amounts)<1);
  if(process.env.UI_CAPTURE)await f.locator('main').screenshot({path:process.env.UI_CAPTURE+'/connect-overdue-'+width+'.png'});
 }
 // The browser has advanced twelve hours. Invoice deadlines use the Core clock.
 const deadline=Math.floor(Date.now()/1000)+300;
 assert.ok(await f.locator('body').evaluate(()=>Date.now())>deadline*1000);
 const approaching=async route=>{
  const req=route.request();
  if(req.method()!=='POST'||req.postDataJSON()?.action!=='invoices')return route.continue();
  const response=await route.fetch(),json=await response.json();
  (json.result??json).invoices.find(b=>b.id==='in_due').dueAt=deadline;
  await route.fulfill({response,json});
 };
 await page.route('**/api/CRUD*',approaching);
 await page.reload();
 await f.locator('#balance[data-state="due"]').waitFor();
 retries.length=0;
 page.on('request',record);
 await page.clock.fastForward('00:05:01');
 await f.locator('#balance[data-state="overdue"]').waitFor();
 await f.locator('.bill[data-state="overdue"]').filter({hasText:'TEST-DUE'}).waitFor();
 page.off('request',record);
 assert.deepEqual(retries,[]);
 await page.unroute('**/api/CRUD*',approaching);
 let oldOrderOffline=true;
 const partial=async route=>{
  const req=route.request();
  if(req.method()!=='POST'||req.postDataJSON()?.action!=='invoices')return route.continue();
  const response=await route.fetch();
  const json=await response.json();
  (json.result??json).balanceComplete=false;
  (json.result??json).paymentsComplete=false;
  if(oldOrderOffline)Object.assign(json.result??json,{partial:true,staleIds:['in_due']});
  await route.fulfill({response,json});
 };
 await page.route('**/api/CRUD*',partial);
 await page.reload();
 await f.locator('#balance').getByText(/Partial update.*1 unpaid.*5[.]00 due.*2[.]35 previously due/).waitFor();
 assert.doesNotMatch(await f.locator('#balance').innerText(),/7[.]35|overdue/);
 assert.equal(await f.locator('.bill').filter({hasText:'TEST-DUE'}).getAttribute('data-state'),'unknown');
 assert.match(await f.locator('#historyTime').innerText(),/Last complete balance check/);
 assert.match(await f.locator('#historyTime').innerText(),/latest observed payments only; payment history is incomplete/);
 for(const width of [320,1280]){
  await page.setViewportSize({width,height:820});
  assert.ok(await f.locator('.overview').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  if(process.env.SCREEN_DIR)await f.locator('.overview').screenshot({path:resolve(process.env.SCREEN_DIR,'partial-'+width+'.png')});
 }
 assert.equal(await f.locator('#balance').getAttribute('data-state'),'unknown');
 await f.locator('.bill').filter({hasText:'TEST-DUE'}).getByText(/Last known status/).waitFor();
 assert.equal(await f.locator('.bill').filter({hasText:'Last known status'}).count(),1);
 oldOrderOffline=false;
 await page.reload();
 await f.locator('#balance').getByText(/Incomplete invoice list.*At least 2 unpaid.*7[.]35 due.*1 overdue/).waitFor();
 assert.equal(await f.locator('#balance').getAttribute('data-state'),'unknown');
 await page.unroute('**/api/CRUD*',partial);
 const beforeSave=await f.locator('#historyTime').innerText();
 await f.getByRole('button',{name:'Save PDF TEST-DUE'}).click();
 const unpaidPath=resolve(archive,'in_due.unpaid.pdf');
 const latest=f.getByRole('button',{name:'Save latest PDF TEST-DUE'});
 await latest.waitFor();
 const originalPdf=fs.readFileSync(unpaidPath);
 await f.getByRole('button',{name:'Download PDF in_due.unpaid.pdf'}).waitFor();
 await page.setViewportSize({width:320,height:820});
 assert.ok(await f.locator('body').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await latest.click();
 await f.getByText('No paid PDF yet.',{exact:false}).waitFor();
 assert.deepEqual(fs.readFileSync(unpaidPath),originalPdf);
 const failWrite=route=>route.request().method()==='POST'&&route.request().postDataJSON().operation==='write'
  ?route.fulfill({status:503,json:{error:'Storage unavailable'}}):route.continue();
 await page.route('**/api/files*',failWrite);
 await latest.click();
 await f.getByText('Could not confirm the PDF save.',{exact:false}).waitFor();
 assert.equal(fs.existsSync(resolve(archive,'in_due.paid.pdf')),false);
 assert.deepEqual(fs.readFileSync(unpaidPath),originalPdf);
 await f.locator('#balance').getByText(/1 unpaid.*5[.]00 due/).waitFor();
 assert.equal(await f.locator('#historyTime').innerText(),beforeSave);
 await page.unroute('**/api/files*',failWrite);
 await f.getByRole('button',{name:'Save PDF TEST-DUE'}).click();
 await f.getByRole('button',{name:'Download PDF in_due.paid.pdf'}).waitFor();
 await f.locator('#balance').getByText(/1 unpaid.*5[.]00 due/).waitFor();
 assert.equal(await f.locator('#balance').getAttribute('data-state'),'due');
 assert.equal(await f.locator('#historyTime').innerText(),beforeSave);
 assert.ok(fs.existsSync(resolve(archive,'in_due.paid.pdf')));
 assert.deepEqual(fs.readFileSync(unpaidPath),originalPdf);
 // Capture directly from the page. The simulated invoice clock can stall
 // Playwright's frame-by-frame element stability check during screenshots.
 async function captureCopies(path){
  await paidRow.evaluate(row=>row.scrollIntoView({block:'center',behavior:'instant'}));
  const clip=await paidRow.boundingBox();
  assert.ok(clip && clip.width>0 && clip.height>0);
  await page.screenshot({path,clip});
 }
 const paidRow=f.locator('.bill').filter({has:f.getByRole('button',{name:'Download PDF in_due.paid.pdf'})});
 await paidRow.getByRole('button',{name:/Earlier PDF .* saved before payment/}).waitFor();
 assert.equal(await paidRow.locator('strong').count(),1);
 assert.equal(await latest.count(),0);
 await page.reload();
 await f.locator('#balance').getByText(/1 unpaid.*5[.]00 due/).waitFor();
 for(const width of [320,1280]){
  await page.setViewportSize({width,height:820});
  await paidRow.locator('.earlier').waitFor();
  if(process.env.UI_CAPTURE)await captureCopies(process.env.UI_CAPTURE+'/copies-'+width+'.png');
  assert.ok(await f.locator('body').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 }
 for(const [name,filename] of [[/Earlier PDF/,'in_due.unpaid.pdf'],['Download PDF in_due.paid.pdf','in_due.paid.pdf']]){
  const pending=page.waitForEvent('download',{timeout:5000});
  await paidRow.getByRole('button',{name}).click();
  const copy=await pending;
  assert.equal(copy.suggestedFilename(),filename);
  assert.deepEqual(fs.readFileSync(await copy.path()),fs.readFileSync(resolve(archive,filename)));
 }
 // Locally saved versions stay together after an invoice leaves the recent list.
 const olderHistory=async route=>{
  const req=route.request();
  if(req.method()!=='POST'||req.postDataJSON()?.action!=='invoices')return route.continue();
  const response=await route.fetch();
  const json=await response.json(),data=json.result??json;
  data.invoices=data.invoices.filter(b=>b.id!=='in_due');
  data.more=true;data.paymentsComplete=true;
  await route.fulfill({response,json});
 };
 await page.route('**/api/CRUD*',olderHistory);
 await f.locator('#refresh').click();
 await f.locator('#archive').getByText(/Older invoices are available/).waitFor({timeout:5000});
 await paidRow.getByText('in_due.paid.pdf',{exact:true}).waitFor({timeout:5000});
 assert.equal(await paidRow.locator('.earlier').count(),1);
 assert.equal(await paidRow.locator('strong').count(),0);
 assert.match(await f.locator('#archive').innerText(),/Plus 1 earlier copy/);
 await page.setViewportSize({width:320,height:820});
 assert.ok(await f.locator('body').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 if(process.env.UI_CAPTURE)await captureCopies(process.env.UI_CAPTURE+'/copies-archive.png');
 await page.unroute('**/api/CRUD*',olderHistory);
 // A refresh can lose both sources without navigating away. Never leave
 // the old balance rows or download controls active in that case.
 const filesOffline=route=>route.fulfill({status:503,json:{error:'Unavailable'}});
 await page.route('**/api/CRUD*',unavailable);
 await f.locator('#refresh').click();
 await f.locator('#balance').getByText('Payment status unavailable').waitFor({timeout:5000});
 assert.equal(await paidRow.locator('.earlier').count(),1);
 assert.equal(await f.locator('.bill').filter({hasText:'in_due.unpaid.pdf'}).count(),0);
 assert.equal(await paidRow.locator('strong').count(),0);
 const archived=page.waitForEvent('download',{timeout:5000});
 await paidRow.getByRole('button',{name:/Earlier PDF/}).click();
 assert.deepEqual(fs.readFileSync(await (await archived).path()),originalPdf);
 await page.route('**/api/files*',filesOffline);
 await f.locator('#refresh').click();
 await f.locator('#archive').getByText(/or open the local archive/).waitFor({timeout:5000});
 await f.locator('#balance').getByText('Payment status unavailable').waitFor({timeout:5000});
 assert.equal(await f.locator('.bill').count(),0);
 assert.match(await f.locator('#archive').innerText(),/local archive/i);
 await page.unroute('**/api/files*',filesOffline);
 await page.unroute('**/api/CRUD*',unavailable);
 await f.locator('#refresh').click();
 await f.locator('#balance').getByText(/1 unpaid.*5[.]00 due/).waitFor({timeout:5000});
 assert.equal(await f.locator('.bill').count(),3);
 await paidRow.locator('.earlier').waitFor();
 assert.match(await f.locator('#archive').innerText(),/Plus 1 earlier copy/);
 assert.ok(fs.existsSync(resolve(archive,'in_due.paid.pdf')));
 let catalogueRequests=0;
 await page.route('**/api/connect-library/catalogue',route=>++catalogueRequests===1?route.fulfill({status:503,json:{error:'Unavailable'}}):route.fulfill({json:[{id:'fixture',kind:'module',version:'1.0.0',name:'Fixture',tier:'premium',description:'Synthetic module'}]}));
 await page.setViewportSize({width:Number(process.env.RELEASE_WIDTH||1920),height:820});
 await page.mouse.move(1600,500);
 await page.goto(fixture.origin+'/library/package');
 const closeSidebar=page.locator('#workspace-side-shell .sidebar-close');
 const retry=page.getByRole('button',{name:'Retry previews'});
 await retry.waitFor();
 const search=page.locator('.discovery input[type=search]');
 await page.getByRole('combobox',{name:'Package display'}).selectOption('uninstalled-flat');
 await search.fill('Fixture');
 await retry.press('Enter');
 await page.getByText("Synthetic module",{exact:true}).waitFor();
 assert.equal(catalogueRequests,2);
 assert.equal(await search.inputValue(),'Fixture');
 assert.equal(await retry.count(),0);
 await search.fill('');
 if(await closeSidebar.isVisible())await closeSidebar.evaluate(el=>{if(el.checkVisibility())el.click()});
 await page.getByText('Synthetic module',{exact:true}).click();
 await page.getByRole('button',{name:'Install',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:/Install (?:release · )?Fixture/});
 await dialog.waitFor();
 assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth));
 const confirmRelease=dialog.getByRole('button',{name:'Install release'});
 if((await dialog.getAttribute('aria-labelledby'))==='release-heading'&&await dialog.getByRole('heading',{name:/Install release/}).count()){
  const trust=dialog.getByRole('checkbox',{name:'I trust this source for this package'});
  assert.ok(await confirmRelease.isDisabled());
  assert.equal(await trust.isChecked(),false);
  assert.equal(readExtensionRegistry().installed.filter(i=>i.manifest.id==='fixture').length,0);
  await trust.check();
 }
 await confirmRelease.click();
 await page.getByRole('dialog').waitFor({state:'hidden',timeout:15000});
 const installed=readExtensionRegistry().installed.filter(i=>i.manifest.id==='fixture');
 assert.equal(installed.length,1);
 assert.equal(installed[0].enabled,false);
 assert.equal(installed[0].source.storage_id,'release-connect-test');
 await page.reload();
 await page.locator('.card-disclosure').first().waitFor();
 await page.locator('.card-disclosure').getByText('Premium',{exact:true}).waitFor();
 assert.equal(await page.getByText('Example module',{exact:true}).count(),1);
 assert.equal(await page.getByText('Synthetic module',{exact:true}).count(),0);
 assert.equal(await page.locator('.card-disclosure').count(),1);
 const summary=page.locator('.card-disclosure').first();
 if(await closeSidebar.isVisible())await closeSidebar.evaluate(el=>{if(el.checkVisibility())el.click()});
 if(!await summary.evaluate(el=>el.open))await summary.locator('summary').first().click();
 await page.getByRole('link',{name:'View',exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Install',exact:true}).count(),0);
 // Browser preferences and provider availability must never hide an installed release.
 await page.evaluate(()=>localStorage.setItem('workspace:preview:connect-test:premium','hidden'));
 for(const mode of ['hidden','disabled','removed']){
  if(mode!=='hidden'){
   const next=readExtensionRegistry();
   if(mode==='disabled')next.installed.find(item=>item.instance_id==='connect-test').enabled=false;
   else next.installed=next.installed.filter(item=>item.instance_id!=='connect-test');
   saveExtensionRegistry(next);
  }
  await page.reload();
  const installedCard=page.locator('.card-disclosure').filter({hasText:'Example module'});
  await installedCard.waitFor({timeout:5000});
  assert.equal(await installedCard.count(),1,mode);
  if(!await installedCard.evaluate(el=>el.open))await installedCard.locator('summary').first().click();
  await installedCard.getByRole('link',{name:'View',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Install',exact:true}).count(),0,mode);
 }
 assert.deepEqual(errors,['503 /@_packages/connect-test/api/files','503 /@_packages/connect-test/api/files','503 /api/connect-library/catalogue']);
 console.log('checkout, embedded admin view, reload and widths PASS');
 }catch(e){console.log((await page.locator('body').innerText()).slice(-680));for(const frame of page.frames().slice(1))console.log((await frame.locator('body').innerText()).slice(0,180));throw e;}
}finally{await browser.close();await fixture.stop()}