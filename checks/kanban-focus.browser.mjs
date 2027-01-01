// From the repository root: node checks/kanban-focus.browser.mjs
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const html = await readFile(new URL('../modules/kanban/ui/dist/index.html', import.meta.url), 'utf8');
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
      let settings = {active_kanban_id:'k',kanbans:[{id:'k',name:'Test',boards:[],cards:[]}]};
      window.onmessage = ({source,data}) => {
        if (source !== frame.contentWindow || data.type !== 'workspace:request') return;
        settings = data.body?.settings || settings;
        source.postMessage({type:'workspace:response',id:data.id,status:200,result:{exists:true,settings}}, '*');
      };
      frame.srcdoc = source;
    }, html);
    const ui = page.frameLocator('iframe');
    const key = k => page.keyboard.press(k);
    async function tabTo(target) {
      for (let i=0; i<50; i++) {
        await key('Tab');
        if (await target.evaluate(el => el.matches(':focus-visible'))) return;
      }
      assert.fail('Unreachable with Tab: ' + target);
    }
    const button = name => ui.getByRole('button', {name,exact:true});
    const label = ui.getByText('Board setup', {exact:true});
    await label.waitFor();
    assert.deepEqual(await label.evaluate(el => [
      getComputedStyle(el).color, getComputedStyle(el.parentElement).backgroundColor,
      getComputedStyle(document.documentElement).scrollBehavior
    ]), ['rgb(52, 64, 84)', 'rgb(255, 255, 255)', 'auto']);
    const add = ui.locator('.empty button');
    await tabTo(add);
    assert.equal(await add.evaluate(el => getComputedStyle(el).outlineColor), 'rgb(0, 0, 0)');
    await key('Enter');
    await tabTo(button('Save column'));
    await key('Enter');
    await ui.locator('textarea').waitFor({state:'hidden'});
    await tabTo(button('Add Card'));
    await key('Enter');
    const title = ui.locator('input[maxlength="160"]');
    await tabTo(title);
    await key('Control+a');
    await page.keyboard.type('Synthetic QA');
    await tabTo(button('Save Card'));
    await key('Enter');
    const summary = ui.locator('.card-details summary').filter({hasText:'Synthetic QA'});
    await tabTo(summary);
    assert.equal(await summary.evaluate(el => getComputedStyle(el).outlineWidth), '2px');
    await key('Enter');
    await tabTo(button('Edit Card'));
    await key('Enter');
    assert.equal(await title.inputValue(), 'Synthetic QA');
    assert.ok(await ui.locator('html').evaluate(el => el.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    console.log(width, colorScheme, 'PASS');
    await page.close();
  }
} finally {
  await browser.close();
}
