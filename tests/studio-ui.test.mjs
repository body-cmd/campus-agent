import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }

test('studio mobile handoff, exports, persistence and school isolation', {skip:!chromium && 'Requires Playwright'}, async t => {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:375,height:812}});
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/demo/studio.html') {
      const html = await readFile(new URL('../static/studio.html', import.meta.url),'utf8');
      return route.fulfill({contentType:'text/html',body:html.replace('<body>','<body data-demo>').replaceAll('/static/','./static/')});
    }
    if (/^\/demo\/static\/[\w.-]+$/.test(path)) {
      return route.fulfill({path:fileURLToPath(new URL('..'+path.slice(5),import.meta.url))});
    }
    errors.push(path);
    await route.abort();
  });
  const url = 'https://studio.test/demo/studio.html?school=mit&ui=en';
  await page.goto(url);
  await page.waitForSelector('[data-notes]');
  assert.equal(await page.locator('[data-send]').isVisible(), false);
  await page.click('[data-notes]');
  const body = page.locator('#studio-doc textarea');
  await body.waitFor();
  assert.match(await body.inputValue(),/Algebra/);
  await body.fill('雪 & study notes');
  for (const [id,button,ext] of [['doc','text=DOCX','.docx'],['grid','text=Export XLSX','.xlsx'],['slides','[data-action=pptx]','.pptx']]) {
    await page.click('a[href="#'+id+'"]');
    await page.waitForSelector('#studio-'+id+' >> '+button);
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(width<=375,id+' width '+width);
    const [file] = await Promise.all([page.waitForEvent('download'),page.click('#studio-'+id+' >> '+button)]);
    assert.ok(file.suggestedFilename().endsWith(ext));
    assert.equal(await file.failure(),null);
  }
  await page.goto(url.replace('mit','nju')+'#doc');
  assert.equal(await body.inputValue(),'');
  await page.goto(url+'#doc');
  assert.equal(await body.inputValue(),'雪 & study notes');
  assert.deepEqual(errors,[]);
});
