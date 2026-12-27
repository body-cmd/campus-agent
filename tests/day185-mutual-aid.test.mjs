import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }

const file = path => fileURLToPath(new URL('../' + path, import.meta.url));
const text = path => readFileSync(file(path), 'utf8');
const schools = JSON.parse(text('tests/fixtures/day182/schools-sample.json'));
const skip = !chromium && 'Requires Playwright';

test('the board is mounted only for GDUT and sits inside the inert GDUT template', () => {
  const html = text('static/campus-hub.html');
  const template = html.match(/<template id="gdut-template">[\s\S]*?<\/template>/)[0];
  assert.match(template, /id="gdut-aid"/);
  assert.equal((html.match(/id="gdut-aid"/g) || []).length, 1, 'no copy outside the template');
  const js = text('static/campus-hub.js');
  assert.match(js, /if \(id === 'gdut'\) \{[\s\S]*mountGdutAid\(document\.getElementById\('gdut-aid'\)\)/);
  assert.equal((js.match(/mountGdutAid\(/g) || []).length, 1);
});

test('the page builds text with textContent only and links the same hosts the server allows', () => {
  const js = text('static/gdut-aid.js');
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
  const server = text('app/mutual_aid.py').match(/ALLOWED_LINK_HOSTS = \(([^)]*)\)/)[1];
  const clientHosts = js.match(/const ALLOWED = \[([^\]]*)\]/)[1];
  const norm = value => value.replace(/["'\s]/g, '').split(',').filter(Boolean);
  assert.deepEqual(norm(clientHosts), norm(server));
  assert.match(js, /示例/);
  assert.match(js, /请勿提供隐私/);
  assert.doesNotMatch(js, /在读学生认证/, 'no claim of enrolled-student verification');
  assert.doesNotMatch(js, /已验证学校邮箱/, 'no school-email badge without a verification flow');
});

test('the server rules are written down where the pilot report quotes them', () => {
  const py = text('app/mutual_aid.py');
  assert.match(py, /NEW_ACCOUNT_DAILY_LIMIT = 2/);
  assert.match(py, /TRUSTED_DAILY_LIMIT = 5/);
  assert.match(py, /MIN_POST_INTERVAL = 60/);
  assert.match(py, /REPORTS_TO_REQUEUE = 3/);
  for (const word of ['刷单', '校园贷', '代写', '代考', '泄题']) assert.match(py, new RegExp(word));
  assert.match(text('app/schema.sql'), /CREATE TABLE IF NOT EXISTS aid_reviews/);
});

async function open(t, { user = null, moderator = false, hub = 'gdut' }) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  t.after(() => browser.close());
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'zh-CN' })).newPage();
  page.setDefaultTimeout(5000);
  const sample = (id, title, body) => ({ id, category: 'tips', campus: 'all', title, body, expires_on: '2027-03-27', solved: false, created: 1, sample: true, author: '示例（非真实发言）', mine: false });
  const board = {
    open: true, username: user, moderator, categories: { help: '校园求助', study: '学习交流', tips: '校园经验', events: '活动信息' },
    campuses: { all: '不限校区', 'university-town': '大学城校区' }, valid_days: [7, 30], limits: { title: 40, body: 800, daily_new: 2, daily_trusted: 5 },
    entries: [
      { id: 9, category: 'help', campus: 'all', title: '真实求助', body: '见 https://jwc.gdut.edu.cn/a 和 https://evil.example.com/x', expires_on: '2027-01-20', solved: false, created: 2, sample: false, author: 'xiaolin', mine: false },
      sample(1, '【示例】互助区使用说明', '示例，不是真实学生发言。'),
    ],
    mine: [],
  };
  await page.route('**/*', route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/health') return route.fulfill({ json: { mode: 'demo' } });
    if (pathname === '/campus/schools') return route.fulfill({ json: schools });
    if (/^\/campus\/hub\/[\w-]+$/.test(pathname)) return route.fulfill({ path: file(`tests/fixtures/day185/hub-${pathname.split('/').pop()}.json`), contentType: 'application/json' });
    if (pathname === '/api/aid/gdut') return route.fulfill({ json: board });
    if (pathname === '/api/aid/gdut/admin/queue') return route.fulfill({ json: { pending: [{ id: 5, title: '待审帖子', body: '加我微信', category: 'help', campus: 'all', author: 'bob', created: 3, expires_on: '2027-01-30', status: 'pending', flags: ['contact'], reports: 0, reasons: [] }], reported: [] } });
    if (pathname === '/api/aid/gdut/admin/log') return route.fulfill({ json: { items: [] } });
    if (pathname.startsWith('/api/') || (pathname.startsWith('/campus/') && !/^\/campus\/[\w-]+$/.test(pathname))) return route.fulfill({ status: 404, json: {} });
    const asset = /^\/campus\/[\w-]+$/.test(pathname) ? '/static/campus-hub.html' : pathname;
    if (!/^\/static\/[\w./-]+$/.test(asset) || asset.includes('..') || !existsSync(file(asset.slice(1)))) return route.abort();
    return route.fulfill({ path: file(asset.slice(1)) });
  });
  await page.goto('https://study.test/campus/' + hub + '?lang=zh-CN');
  return page;
}

test('guests see labelled examples and a login link, but no form and no review queue', { skip }, async t => {
  const page = await open(t, {});
  await page.waitForSelector('#gdut-aid .aid-card');
  const cards = await page.$$eval('#gdut-aid .aid-card', list => list.map(c => ({ title: c.querySelector('h3').textContent, sample: c.classList.contains('is-sample'), tags: [...c.querySelectorAll('.aid-tag')].map(x => x.textContent) })));
  const example = cards.find(c => c.sample);
  assert.ok(example.title.startsWith('【示例】') && example.tags.includes('示例'));
  assert.equal(await page.locator('#gdut-aid .aid-form').count(), 0);
  assert.equal(await page.locator('#gdut-aid .aid-admin').count(), 0);
  assert.match(await page.locator('#gdut-aid .aid-toolbar a').innerText(), /登录或注册后发帖/);
  assert.equal(await page.locator('#gdut-aid .aid-card footer button').count(), 0, 'guests cannot report');
  const links = await page.$$eval('#gdut-aid .aid-card a', anchors => anchors.map(a => a.href));
  assert.deepEqual(links, ['https://jwc.gdut.edu.cn/a'], 'only the official link becomes a link');
});

test('a signed-in member gets the form with the rules in plain sight and report buttons', { skip }, async t => {
  const page = await open(t, { user: 'alice' });
  await page.waitForSelector('#gdut-aid .aid-toolbar .aid-primary');
  await page.click('#gdut-aid .aid-toolbar .aid-primary');
  const form = await page.$eval('#gdut-aid .aid-form', f => ({ labels: [...f.querySelectorAll('label > span')].map(x => x.textContent), rules: f.querySelector('.aid-rules').textContent, maxTitle: f.querySelector('input').maxLength, maxBody: f.querySelector('textarea').maxLength }));
  assert.deepEqual(form.labels, ['分类', '校区', '标题', '正文', '有效期']);
  assert.match(form.rules, /不要留手机号、微信、QQ/);
  assert.match(form.rules, /每天最多发 2 条/);
  assert.equal(form.maxTitle, 40);
  assert.equal(form.maxBody, 800);
  assert.equal(await page.locator('#gdut-aid .aid-card footer button', { hasText: '举报' }).count(), 1, 'real posts can be reported, examples cannot');
  assert.equal(await page.locator('#gdut-aid .aid-admin').count(), 0);
});

test('moderators see the review queue with flags and an acknowledgement box', { skip }, async t => {
  const page = await open(t, { user: 'mod', moderator: true });
  await page.waitForSelector('#gdut-aid .aid-queue');
  const queue = await page.$eval('#gdut-aid .aid-queue', q => ({ flags: [...q.querySelectorAll('.aid-flag')].map(x => x.textContent), buttons: [...q.querySelectorAll('button')].map(x => x.textContent), ack: !!q.querySelector('.aid-ack input') }));
  assert.deepEqual(queue.flags, ['含联系方式']);
  assert.deepEqual(queue.buttons, ['通过', '驳回', '删除']);
  assert.equal(queue.ack, true);
});

test('other schools never get the board', { skip }, async t => {
  const page = await open(t, { hub: 'tsinghua' });
  await page.waitForSelector('#school-profile', { state: 'attached' });
  await page.waitForTimeout(800);
  assert.equal(await page.locator('#gdut-aid').count(), 0);
  assert.equal(await page.locator('text=互助区 · 试点').count(), 0);
});
