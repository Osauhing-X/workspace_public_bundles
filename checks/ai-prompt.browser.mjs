// From the repository root: node checks/ai-prompt.browser.mjs
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const html = await readFile(new URL('../modules/ai_promp/ui/index.html', import.meta.url), 'utf8');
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
      window.actions = [];
      window.onmessage = ({source, data}) => {
        if (source !== frame.contentWindow || data.type !== 'workspace:request') return;
        window.actions.push(data.body?.action);
        source.postMessage({type:'workspace:response',id:data.id,status:200,result:{revision:1,exported:false}}, '*');
      };
      frame.srcdoc = source;
    }, html);
    const ui = page.frameLocator('iframe');
    const key = k => page.keyboard.press(k);
    const mode = ui.locator('#development-mode');
    await mode.waitFor();
    await key('Tab');
    assert.ok(await mode.evaluate(el => el.matches(':focus-visible') &&
      getComputedStyle(el).outlineColor === (matchMedia('(prefers-color-scheme:dark)').matches ? 'rgb(255, 255, 255)' : 'rgb(0, 0, 0)')));
    const save = ui.locator('#save-development');
    await save.press('Enter');
    const name = ui.locator('#name');
    assert.ok(await name.evaluate(el => el.matches(':focus') && el.getAttribute('aria-invalid') === 'true'
      && el.getAttribute('aria-describedby') === 'name-error'));
    const error = ui.locator('#name-error');
    await error.waitFor();
    assert.match(await error.innerText(), /display name/i);
    assert.ok(await error.evaluate(el => {
      const box = el.getBoundingClientRect();
      return box.top >= 0 && box.bottom <= innerHeight;
    }));
    assert.deepEqual(await page.evaluate(() => window.actions), []);
    await name.fill('Sample');
    assert.equal(await error.isVisible(), false);
    assert.equal(await name.getAttribute('aria-invalid'), null);
    assert.equal(await name.getAttribute('aria-describedby'), null);
    await ui.locator('#id').fill('sample');
    await ui.locator('#description').fill('Synthetic package');
    await ui.locator('#add-card').press('Enter');
    await page.keyboard.type('Sample task');
    await save.press('Enter');
    await ui.getByText('Development saved.', {exact:true}).waitFor();
    assert.deepEqual(await page.evaluate(() => window.actions), ['save']);
    await ui.locator('#file-list button').first().press('Enter');
    await ui.locator('#preview-dialog[open]').waitFor();
    assert.ok((await ui.locator('#preview').innerText()).trim());
    await key('Escape');
    await ui.locator('#preview-dialog').waitFor({state:'hidden'});
    assert.ok(await ui.locator('html').evaluate(el => el.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    console.log(width, colorScheme, 'PASS');
    await page.close();
  }
} finally {
  await browser.close();
}
