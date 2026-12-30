import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try { ({chromium} = require('playwright')); }
catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; }

test('bilingual community search, activity and browser saves', {skip: !chromium && 'Requires Playwright'}, async t => {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:360,height:800}});
  page.setDefaultTimeout(4000);
  const schools = ['gdut','two'].map(id => ({
    id, name:id, english_name:id, aliases:[], region:'Japan', area:{name:'日本',en:'Japan'},
    services:{library:'https://example.org',homepage:'https://example.org'}
  }));
  const entries = [
    {kind:'topic',id:1,body:'First'}, {kind:'topic',id:2,body:'Café'},
    {kind:'topic',id:3,body:'Question'}, {kind:'topic',id:4,body:'Closed',closed:1},
    {kind:'reply',parent:1,body:'Early',created:2}, {kind:'reply',parent:2,body:'中文',created:3},
    {kind:'journal',body:'Personal',day:'2026-01-01'}
  ].map(row => ({created:1,author:'Jo',...row}));
  const html = await readFile(new URL('../static/campus.html',import.meta.url),'utf8');
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/demo' || path === '/campus') return route.fulfill({contentType:'text/html',
      body:path === '/demo' ? html.replace('<body>','<body data-demo>') : html});
    if (path === '/schools.json' || path === '/campus/schools') return route.fulfill({json:schools});
    if (path.startsWith('/api/campus/')) return route.fulfill({json:{entries}});
    if (/^\/static\/[\w.-]+$/.test(path)) return route.fulfill({path:fileURLToPath(new URL('..'+path,import.meta.url))});
    return route.abort();
  });
  const topics = page.locator('#topics > article');
  const select = value => page.selectOption('#topic-filter',value);
  await page.goto('https://campus.test/demo?lang=zh-CN&school=two');
  await page.fill('#topic-search','图书馆 假期');
  assert.equal(await topics.count(),1);
  await page.click('.topic-save');
  await page.reload();
  await select('saved');
  assert.match(await topics.innerText(),/已收藏/);
  await page.selectOption('#school','gdut');
  assert.equal(await topics.count(),0);
  assert.ok(await page.locator('#studio-community').evaluate(el => el.scrollWidth <= el.clientWidth));
  await page.goto('https://campus.test/campus?lang=en');
  await topics.first().waitFor();
  await select('saved');
  assert.equal(await topics.count(),0);
  await select('active');
  assert.equal(await topics.count(),2);
  assert.match(await topics.first().innerText(),/Café/);
  await select('unanswered');
  assert.match(await topics.innerText(),/Question/);
  await page.click('#topic-reset');
  await page.fill('#topic-search','Personal');
  assert.equal(await topics.count(),0);
  await page.fill('#topic-search','中文 CAFE');
  await page.click('.topic-save');
  await select('saved');
  await page.click('.topic-save');
  assert.equal(await topics.count(),0);
});
