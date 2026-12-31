import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }

test('competition index keeps expired evidence visible and filters all four sections', { skip: !chromium }, async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:375,height:800}});
  const events = JSON.parse(readFileSync(new URL('../data/gdut/competitions/events.json', import.meta.url)));
  for (const e of events) {
    e.sources = [{label:'通知', url:'https://example.org/'}];
    e.windows = e.id === '28' ? [{label:'已过期',track:'个人赛',scope:'个人',note:''}] : [];
    e.preparing = e.prep.includes(12);
  }
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/competitions') return route.fulfill({json:{events,today:'2026-12-31',metadata:{checked:'2026-10-25',scope_note:'自动化学院视角',historical_months_note:''}}});
    if (path === '/competitions' || /^\/static\/competitions\.(css|js)$/.test(path)) {
      return route.fulfill({path:fileURLToPath(new URL('..'+(path === '/competitions' ? '/static/competitions.html' : path), import.meta.url))});
    }
    return route.abort();
  });
  await page.goto('https://study.test/competitions');
  await page.waitForSelector('article');
  assert.equal(await page.locator('article').count(),185);
  assert.equal(await page.locator('nav button').count(),4);
  assert.equal(await page.locator('select').count(),4);
  await page.fill('input','蓝桥杯');
  assert.match(await page.innerText('#results'),/已过期/);
  assert.match(await page.innerText('#results'),/站长评价/);
  await page.click('nav button:first-child');
  assert.equal(await page.locator('article').count(),0);
  await page.click('button[type=reset]');
  await page.click('nav button:nth-child(3)');
  assert.ok(await page.locator('article').count()>0);
});
