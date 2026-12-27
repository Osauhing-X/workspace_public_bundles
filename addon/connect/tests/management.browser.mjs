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
const fixture=await workMailRuntime(),browser=await chromium.launch();
try{
 const path=resolve(process.env.CORE_DATA_PATH,'test-addon');fs.cpSync(fileURLToPath(new URL('../',import.meta.url)),path,{recursive:true});fs.writeFileSync(path+'/api/fixture.mjs',`import {manage as handler} from './manage.mjs';export const manage=ctx=>handler({...ctx,fetch:async(url,request)=>{const {operation}=JSON.parse(request.body);return Response.json({test_mode:true,...(operation==='pdf'?{base64:Buffer.from('%PDF-1.7\\n%%EOF').toString('base64'),id:'in_ABC'}:operation==='invoices'?{invoices:[{id:'in_ABC',number:'TEST-2026-01',pdf:true,amount:300,paidAt:1700000000}]}:{serviceId:'sub_X',active:true,canCancel:operation!=='cancel',cancellation:operation==='cancel'?'requested':null,mode:'recurring',meter:{amount:600,completed:6,accepted:6,start:1700000000,end:1703000000}})})}});`);const manifest=JSON.parse(fs.readFileSync(path+'/manifest.json'));
 manifest.ui.data.entry='api/fixture.mjs';const registry=readExtensionRegistry();
 registry.installed.push({instance_id:'connect-test',manifest,installed_path:path,enabled:true,runtime_status:'ready',source:{type:'github',verified_owner:'osauhing-x',repository:'https://github.com/Osauhing-X/workspace_public_bundles',branch:'dev/connect-management',path:'addon/connect'}});
 saveExtensionRegistry(registry);
 const id=coreLicenseSettings().installation_id;
 const page=await browser.newPage({viewport:{width:360,height:800}});
 const [name,value]=fixture.cookie.split('=');
 await page.context().addCookies([{name,value,url:fixture.origin}]);
 page.setDefaultTimeout(5000);
 page.on('pageerror',err=>console.log(err.message));
 page.on('response',async r=>{if(r.status()>=400)console.log(r.status(),new URL(r.url()).pathname)});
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
 await previews.check();
 assert.equal(await page.evaluate(()=>localStorage.getItem('workspace:preview:connect-test:premium')),'visible');
 const code=await f.locator('#code').innerText();
 assert.equal(code.length,12);
 await f.locator('#start').click();
 const anchor=page.getByRole('link',{name:/Continue/});
 await anchor.waitFor();
 const url=new URL(await anchor.getAttribute('href'));
 assert.equal(url.origin,'https://iseteenindus.oux.ee');
 assert.equal(url.searchParams.get('installation_id'),id);
 assert.equal(url.searchParams.get('request').slice(0,12),code);
 await page.getByRole('button',{name:'Cancel',exact:true}).click();
 await page.reload();
 await f.locator('#start').waitFor();
 assert.equal(await f.locator('#code').innerText(),code);
 await page.context().route('https://iseteenindus.oux.ee/**',r=>r.fulfill({contentType:'text/html',body:'Fixture'}));
 await f.locator('#start').click();
 const [popup]=await Promise.all([page.context().waitForEvent('page'),anchor.click()]);
 await popup.close();
 await page.bringToFront();
 await f.getByText('1 of 1 saved',{exact:false}).waitFor({timeout:12000});
 const saved=resolve(process.env.CORE_DATA_PATH,'type_packages/connect-test/data/invoices/in_ABC.pdf');
 assert.equal(fs.readFileSync(saved,'utf8'),'%PDF-1.7\n%%EOF');
 const download=page.waitForEvent('download');await f.getByText('Download PDF',{exact:false}).click();
 assert.equal((await download).suggestedFilename(),'in_ABC.pdf');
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
 console.log('checkout, embedded admin view, reload and widths PASS');
 }catch(e){console.log((await page.locator('body').innerText()).slice(0,210));for(const frame of page.frames().slice(1))console.log((await frame.locator('body').innerText()).slice(0,180));throw e;}
}finally{await browser.close();await fixture.stop()}