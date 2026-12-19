import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }

test('fresh scholarships and study controls render in each selected language', {skip:!chromium && 'Requires Playwright'}, async t => {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/health') return route.fulfill({json:{llm_configured:false}});
    if (path === '/campus/schools') return route.fulfill({json:[]});
    const asset = ['/learn','/life'].includes(path) ? `/static${path}.html` : path;
    if (!/^\/static\/[\w.-]+$/.test(asset)) return route.abort();
    return route.fulfill({path:fileURLToPath(new URL('..'+asset,import.meta.url))});
  });
  const labels = {'zh-CN':'查看答案','zh-TW':'查看答案',en:'Show answer',ja:'答えを見る',ko:'정답 보기',es:'Mostrar respuesta',fr:'Voir la réponse'};
  const awards = new Set();
  for (const [code,label] of Object.entries(labels)) {
    await page.goto(`https://study.test/life?lang=${code}#awards`);
    await page.waitForSelector('#national-awards');
    assert.equal(await page.locator('#national-awards a').count(),2);
    assert.equal(await page.locator('#award-list input').count(),0);
    awards.add(await page.locator('#national-awards h3').innerText());
    await page.goto(`https://study.test/learn?lang=${code}`);
    await page.click('#example');
    await page.click('#build');
    await page.waitForSelector('#choices button');
    assert.equal(await page.locator('#reveal').innerText(),label,code);
  }
  assert.deepEqual(errors,[]);
  assert.equal(awards.size,7);
});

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
  await page.setViewportSize({width:360,height:800});
  assert.equal(await page.isVisible('#pass'),false);
  await page.click('#reveal');
  assert.equal(await page.isVisible('#reveal'),false);
  await page.click('#miss');
  assert.equal(await page.isVisible('#reveal'),true);
  assert.equal(await page.locator('#quiz').evaluate(panel => panel.scrollWidth <= panel.clientWidth),true);
  await page.locator('#choices button').first().click();
  assert.equal(await page.locator('#choices button').count(),1);
  await page.locator('#choices button').click();
  assert.equal(await page.locator('#choices button').count(),2);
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
