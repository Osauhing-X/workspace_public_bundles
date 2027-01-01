// From the repository root: node addon/connect/tests/account-focus.browser.mjs
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const html = await readFile(new URL('../ui/index.html', import.meta.url), 'utf8');
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
  for (const width of [360, 768, 1440]) for (const colorScheme of ['light', 'dark']) {
    const page = await browser.newPage({viewport:{width,height:850},colorScheme,offline:true,reducedMotion:'reduce'});
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', route => { errors.push(route.request().url()); return route.abort(); });
    await page.setContent('<iframe sandbox="allow-scripts" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>');
    await page.evaluate(source => {
      const frame = document.querySelector('iframe');
      const setup = {installation:'FIXTURE1',checkout:true};
      const responses = [null, setup, {...setup,pending:true}, {...setup,subscription:{active:true,mode:'recurring'}}];
      window.unexpected = [];
      window.onmessage = ({source,data}) => {
        if (source !== frame.contentWindow || data.type !== 'workspace:request') return;
        let result;
        if (data.resource === 'files') result = {result:[]};
        else if (data.body?.action === 'invoices') result = {invoices:[],balanceComplete:true,paymentsComplete:true};
        else if (data.method === 'GET' || data.body?.action === 'refresh') result = responses.shift();
        else window.unexpected.push(data.body?.action);
        source.postMessage({type:'workspace:response',id:data.id,status:result ? 200 : 503,result}, '*');
      };
      frame.srcdoc = source;
    }, html);
    const ui = page.frameLocator('iframe');
    const key = k => page.keyboard.press(k);
    const refresh = ui.locator('#refresh');
    await ui.getByText(/Could not confirm the result/).waitFor();
    await key('Tab');
    const ring = await refresh.evaluate(el => el.matches(':focus-visible') && getComputedStyle(el).outlineColor);
    assert.equal(ring, colorScheme === 'light' ? 'rgb(131, 87, 0)' : 'rgb(255, 203, 75)');
    await key('Enter');
    await ui.getByText('Not subscribed', {exact:true}).waitFor();
    assert.equal(await ui.locator('#cost').innerText(), '\u20ac10.00');
    await ui.locator('#plan').selectOption('recurring');
    assert.equal(await ui.locator('#cost').innerText(), '\u20ac5 / day');
    assert.match(await ui.locator('#usage').innerText(), /monthly for each completed 24-hour period/);
    await refresh.press('Enter');
    await ui.getByText('Awaiting approval', {exact:true}).waitFor();
    await refresh.press('Enter');
    await ui.getByText('Active', {exact:true}).waitFor();
    assert.deepEqual(await page.evaluate(() => window.unexpected), []);
    assert.ok(await ui.locator('html').evaluate(el => el.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    console.log(width, colorScheme, 'PASS');
    await page.close();
  }
} finally {
  await browser.close();
}
