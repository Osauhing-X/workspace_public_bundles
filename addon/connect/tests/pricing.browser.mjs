// Osaühing X · 17396663 · Connect Premium pricing browser regression
// Uuendatud: 31.12.2026
// Runs the shipped HTML document in an opaque iframe with a fake Core bridge.
// No provider request, payment, checkout link, or entitlement is created.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const html=await readFile(new URL('../ui/index.html',import.meta.url),'utf8');
const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:undefined);
try {
 async function fixture(width,initial={installation:'FIXTURE1',checkout:true}) {
  const page=await browser.newPage({viewport:{width,height:840}});
  const failures=[],network=[];
  page.on('pageerror',error=>failures.push(error.message));
  await page.route('**/*',route=>{network.push(route.request().url());return route.abort()});
  await page.setContent('<iframe title="Connect" sandbox="allow-scripts" style="border:0;width:100%;height:100vh"></iframe>');
  await page.evaluate(({source,initial})=>{
   const frame=document.querySelector('iframe');
   window.requests=[];
   addEventListener('message',e=>{
    if(e.source!==frame.contentWindow||e.data?.type!=='workspace:request')return;
    const message=e.data;
    window.requests.push(message);
    let result=initial;
    if(message.resource==='files')result={result:[]};
    else if(message.body?.action==='invoices')result={invoices:[{id:'in_fixture',number:'TEST-INVOICE',amount:1234,paidAt:1700000000,status:'paid',pdf:false}],balanceComplete:true,paymentsComplete:true,retryAfterMs:43200000,serverNow:1700000000000};
    else if(message.body?.action==='checkout')result={...initial,order:{email:message.body.email,mode:message.body.mode,days:message.body.days}};
    e.source.postMessage({type:'workspace:response',id:message.id,status:200,result},'*');
   });
   frame.srcdoc=source;
  },{source:html,initial});
  const frame=page.frameLocator('iframe');
  await frame.locator('#content').waitFor();
  return {page,frame,verify:()=>{assert.deepEqual(failures,[]);assert.deepEqual(network,[])}};
 }
 for(const width of [320,768,1280]){
  const {page,frame:f,verify}=await fixture(width);
  assert.equal(await f.locator('#plan option[value=one_off]').innerText(),'Prepaid · €10 per day');
  assert.equal(await f.locator('#plan option[value=recurring]').innerText(),'Monthly · €5 per full day');
  assert.equal(await f.locator('#cost').innerText(),'€10.00');
  for(const [days,expected] of [['7','€70.00'],['3650','€36,500.00'],['0','—'],['3651','—'],['1.5','—']]){
   await f.locator('#days').fill(days);
   assert.equal(await f.locator('#cost').innerText(),expected);
  }
  await f.locator('#days').fill('7');
  await f.locator('#terms').check();
  await f.locator('#plan').selectOption('recurring');
  assert.equal(await f.locator('#cost').innerText(),'€5 / day');
  assert.equal(await f.locator('#duration').isHidden(),true);
  assert.equal(await f.locator('#terms').isChecked(),false);
  assert.match(await f.locator('#usage').innerText(),/Invoiced monthly for each completed 24-hour period/);
  assert.ok(await f.locator('body').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await f.locator('#plan').selectOption('one_off');
  assert.equal(await f.locator('#cost').innerText(),'€70.00');
  if(width===768)await f.locator('#plan').selectOption('recurring');
  await f.locator('#email').fill('fixture@example.test');
  await f.locator('#terms').check();
  await f.locator('#start').click();
  await f.getByText('Resume checkout',{exact:true}).waitFor();
  const requests=await page.evaluate(()=>window.requests);
  assert.deepEqual(requests.at(-1).body,{action:'checkout',email:'fixture@example.test',mode:width===768?'recurring':'one_off',days:7,confirmed:true});
  assert.equal(await f.locator('#cost').innerText(),width===768?'€5 / day':'€70.00');
  verify();
  await page.close();
 }
 // Previously recorded amounts remain authoritative rather than being recalculated
 // using the new list price or inferred from the number of metered days.
 const {page,frame:f,verify}=await fixture(1280,{installation:'FIXTURE1',checkout:true,subscription:{active:true,mode:'recurring',meter:{amount:600,completed:6,accepted:6,start:1700000000,end:1703000000}}});
 assert.equal(await f.locator('#cost').innerText(),'€6.00');
 await f.getByText('€12.34',{exact:true}).waitFor();
 assert.equal(await f.locator('#cost').innerText(),'€6.00');
 verify();
 await page.close();
 console.log('Connect Premium pricing: 320/768/1280px, quotes and review, invalid days, historical provider amounts PASS');
} finally { await browser.close(); }
