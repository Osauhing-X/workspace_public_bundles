import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {createDiscordPreview} from '../modules/discord/tests/preview.mjs';
const {chromium}=createRequire(import.meta.url)('playwright-core');
const server=await createDiscordPreview();
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try {
  browser=await chromium.launch();
  const page=await browser.newPage({viewport:{width:360,height:800}});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  page.setDefaultTimeout(3000);
  await page.goto(origin);
  const f=page.frameLocator('iframe').first();
  const writes=[];
  page.on('request',req=>{
    if(req.url()===origin+'/fixture/module'&&req.method()==='POST'){
      const body=req.postDataJSON();
      if(body?.operation==='compose-message')writes.push(body);
    }
  });
  await f.getByText('Content loaded.',{exact:true}).waitFor();
  await f.getByText('Message builder',{exact:true}).first().click();
  const draft='Test '+ 'a'.repeat(250);
  const content=f.locator('#builder-content');
  await content.fill(draft);
  await f.locator('#add-embed').click();
  await f.locator('#embed-title').fill('Review only');
  for(const width of [320,360,768,1280]){
    await page.setViewportSize({width,height:800});
    await page.waitForFunction(w=>document.documentElement.clientWidth===w,width);
    assert.ok(await f.locator('body').evaluate(el=>el.scrollWidth<=innerWidth+1));
  }
  await f.locator('#reset-draft').click();
  assert.equal(await content.inputValue(),'');
  await f.locator('#undo-draft').click();
  assert.equal(await content.inputValue(),draft);
  assert.equal(await f.locator('#embed-title').inputValue(),'Review only');
  assert.equal(writes.length,0);
  const receipt=page.waitForResponse(r=>r.request().method()==='POST'
    &&r.url()===origin+'/fixture/module'&&r.request().postDataJSON()?.operation==='compose-message');
  await f.locator('#builder-submit').click();
  const {receipts}=await (await receipt).json();
  await f.getByText('Message sent to Discord.',{exact:true}).waitFor();
  assert.equal(writes.length,1);
  assert.equal(receipts.length,1);
  assert.equal(receipts[0].method,'POST');
  assert.equal(receipts[0].content,draft);
  assert.equal(receipts[0].embeds[0].title,'Review only');
  assert.deepEqual(errors,[]);
  console.log('Discord synthetic compose, draft recovery and responsive layout passed');
} finally {
  try {await browser?.close()} finally {server.closeAllConnections();server.close()}
}
