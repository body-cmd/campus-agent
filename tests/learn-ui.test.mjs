import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }

test('study room keeps local notes private and sends only an opted-in selection', {skip:!chromium && 'Requires Playwright'}, async t => {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(4000);
  const messages = [];
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/health') return route.fulfill({json:{llm_configured:true}});
    if (path === '/chat') {
      messages.push(route.request().postDataJSON().message);
      const content = JSON.stringify([{term:'Which order?', answer:'LIFO'}]);
      return route.fulfill({contentType:'text/event-stream',
        body:'data: ' + JSON.stringify({content}) + '\n\ndata: [DONE]\n\n'});
    }
    if (path === '/learn' || /^\/static\/[\w.-]+$/.test(path)) {
      return route.fulfill({path:fileURLToPath(new URL('..' + (path === '/learn' ? '/static/learn.html' : path),import.meta.url))});
    }
    return route.abort();
  });
  await page.goto('https://study.test/learn?ui=en');
  await page.fill('#notes','Stack: LIFO\nQueue: FIFO');
  await page.click('#build');
  await page.waitForSelector('#choices button');
  assert.equal(messages.length,0);
  await page.click('#save-note');
  await page.reload();
  await page.click('.open-note');
  await page.waitForSelector('#choices button');
  await page.check('#use-model');
  await page.locator('#notes').evaluate(node => node.setSelectionRange(0,11));
  await page.click('#build');
  await page.waitForSelector('#question:text("Which order?")');
  assert.equal(messages.length,1);
  assert.ok(messages[0].endsWith('Stack: LIFO'));
  assert.ok(!messages[0].includes('Queue'));
});
