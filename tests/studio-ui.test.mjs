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
    if (route.request().url().startsWith('https://fonts.googleapis.com/css2?')) {
      return route.fulfill({ contentType: 'text/css', body: '' });
    }
    if (['/demo/static/fonts/ma-shan-zheng-display.woff2', '/demo/static/vendor/oneko/oneko.js',
         '/demo/static/vendor/oneko/oneko.gif'].includes(path)) {
      return route.fulfill({path:fileURLToPath(new URL('..'+path.slice(5),import.meta.url))});
    }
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
  assert.equal(await page.locator('#locale option').count(), 7);
  await page.selectOption('#locale', 'ja');
  await page.waitForSelector('html[lang=ja] #studio-doc textarea');
  assert.equal(await body.inputValue(), '雪 & study notes');
  assert.equal(await page.title(), '学習スタジオ');
  assert.equal(new URL(page.url()).searchParams.get('school'), 'mit');
  assert.equal(new URL(page.url()).hash, '#doc');
  assert.deepEqual(errors,[]);
});

test('French tutor renders completed streaming replies in Studio', {skip:!chromium && 'Requires Playwright'}, async t => {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  let request;
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/health') return route.fulfill({json:{llm_configured:true}});
    if (path === '/chat') {
      request = route.request().postDataJSON();
      const data = JSON.stringify({content:'## Étapes\n- Lire\n1. Calculer'});
      return route.fulfill({contentType:'text/event-stream',body:`data: ${data}\n\ndata: [DONE]\n\n`});
    }
    if (path === '/studio' || /^\/static\/[\w.-]+$/.test(path)) {
      const file = path === '/studio' ? '/static/studio.html' : path;
      return route.fulfill({path:fileURLToPath(new URL('..'+file,import.meta.url))});
    }
    return route.abort();
  });
  await page.goto('https://studio.test/studio?lang=fr');
  await page.fill('[name=question]', 'Une équation');
  await page.click('[data-send]');
  assert.equal(await page.textContent('[data-answer] h2'), 'Étapes');
  assert.equal(await page.textContent('[data-answer] ul li'), 'Lire');
  assert.equal(await page.textContent('[data-answer] ol li'), 'Calculer');
  assert.equal(request.language, 'fr');
  assert.match(request.message, /Expliquez/);
});
