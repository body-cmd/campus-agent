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

test('every school page carries the same board section, outside the GDUT-only template', () => {
  const html = text('static/campus-hub.html');
  const template = html.match(/<template id="gdut-template">[\s\S]*?<\/template>/)[0];
  assert.doesNotMatch(template, /school-aid|gdut-aid/);
  assert.equal((html.match(/id="school-aid"/g) || []).length, 1);
  assert.ok(html.indexOf('id="school-aid"') > html.indexOf('id="hub-links-card"'), 'same place on every school page: after the official links');
  const js = text('static/campus-hub.js');
  assert.equal((js.match(/mountSchoolAid\(/g) || []).length, 1);
  assert.doesNotMatch(js, /mountGdutAid|gdut-aid/);
  const mount = js.slice(js.indexOf('mountSchoolAid($'), js.indexOf('mountSchoolAid($') + 80);
  assert.match(mount, /mountSchoolAid\(\$\('school-aid'\), id\)/, 'mounted with the current school id, no GDUT guard');
});

test('the page builds text with textContent only, trusts the server host list and makes no identity claims', () => {
  const js = text('static/school-aid.js');
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
  assert.match(js, /richText\(entry\.body, entry\.link_hosts \|\| \[\]\)/);
  assert.match(js, /richText\(item\.body, \[\]\)/, 'review cards never link anything');
  assert.doesNotMatch(js, /在读学生认证|已验证学校邮箱/);
  assert.match(js, /所有学校合计/, 'the global daily cap is explained to the writer');
  assert.match(js, /刚刚开放，还没有帖子/);
  assert.doesNotMatch(js, /【示例】/, 'no invented posts in the page code');
  assert.doesNotMatch(text('app/mutual_aid.py'), /PILOT_SCHOOLS/);
});

async function open(t, { school = 'tsinghua', user = null, moderator = false } = {}) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  t.after(() => browser.close());
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'zh-CN' })).newPage();
  page.setDefaultTimeout(5000);
  const requests = [];
  const settings = {
    open: true, username: user, moderator, categories: { help: '校园求助', study: '学习交流', tips: '校园经验', events: '活动信息' },
    campuses: { all: '不限校区' }, gdut_campuses: { all: '不限校区', 'university-town': '大学城校区' }, valid_days: [7, 30],
    limits: { title: 40, body: 800, daily_new: 2, daily_trusted: 5 }, link_hosts: ['gov.cn'], mine: [],
  };
  const post = (id, sid, title, extra = {}) => ({
    id, school: sid, school_name: schools.find(s => s.id === sid).name, category: 'help', campus: 'all', title, body: '内容 ' + title,
    expires_on: '2027-02-01', solved: false, created: id, sample: false, author: 'user' + id, mine: false, link_hosts: ['gov.cn'], ...extra,
  });
  const boards = {
    tsinghua: { ...settings, scope: 'tsinghua', school: 'tsinghua', school_name: '清华大学', entries: [] },
    gdut: { ...settings, scope: 'gdut', school: 'gdut', school_name: '广东工业大学', campuses: settings.gdut_campuses, entries: [post(1, 'gdut', '【示例】互助区使用说明', { sample: true, author: '示例（非真实发言）' })] },
    all: { ...settings, scope: 'all', entries: [post(7, 'whu', '武大的帖子'), post(5, 'tsinghua', '清华的帖子'), post(3, 'gdut', '广工的帖子')] },
  };
  await page.route('**/*', async route => {
    const request = route.request();
    const { pathname, search } = new URL(request.url());
    if (pathname === '/health') return route.fulfill({ json: { mode: 'demo' } });
    if (pathname === '/campus/schools') return route.fulfill({ json: schools });
    if (/^\/campus\/hub\/[\w-]+$/.test(pathname)) return route.fulfill({ path: file(`tests/fixtures/day185/hub-${pathname.split('/').pop()}.json`), contentType: 'application/json' });
    if (pathname.startsWith('/api/aid/')) {
      requests.push({ method: request.method(), path: pathname + search, body: request.postData() });
      const key = pathname.slice('/api/aid/'.length);
      if (boards[key]) return route.fulfill({ json: boards[key] });
      if (key === 'admin/queue') return route.fulfill({ json: { pending: [{ id: 5, school: 'whu', school_name: '武汉大学', title: '待审帖子', body: '加我微信', category: 'help', campus: 'all', author: 'bob', created: 3, expires_on: '2027-01-30', status: 'pending', flags: ['contact'], reports: 0, reasons: [] }], reported: [], counts: { whu: 1, gdut: 2 }, all_schools: true, schools: null } });
      if (key === 'admin/log') return route.fulfill({ json: { items: [] } });
      if (/^[\w-]+\/posts$/.test(key)) return route.fulfill({ status: 201, json: { id: 99, status: 'pending', flags: [], school: key.split('/')[0], school_name: schools.find(s => s.id === key.split('/')[0]).name } });
      return route.fulfill({ status: 404, json: {} });
    }
    if (pathname.startsWith('/api/') || (pathname.startsWith('/campus/') && !/^\/campus\/[\w-]+$/.test(pathname))) return route.fulfill({ status: 404, json: {} });
    const asset = /^\/campus\/[\w-]+$/.test(pathname) ? '/static/campus-hub.html' : pathname;
    if (!/^\/static\/[\w./-]+$/.test(asset) || asset.includes('..') || !existsSync(file(asset.slice(1)))) return route.abort();
    return route.fulfill({ path: file(asset.slice(1)) });
  });
  await page.goto('https://study.test/campus/' + school + '?lang=zh-CN');
  return { page, requests };
}

test('a school with no posts shows an honest empty state: no invented posts and a way to post or look elsewhere', { skip }, async t => {
  const { page } = await open(t);
  await page.waitForSelector('#school-aid .aid-empty');
  const empty = await page.innerText('#school-aid .aid-empty');
  assert.match(empty, /「清华大学」的互助区刚刚开放，还没有帖子/);
  assert.match(empty, /登录后可以发第一条/);
  assert.match(empty, /先审后发/);
  assert.equal(await page.locator('#school-aid .aid-card').count(), 0);
  assert.equal(await page.locator('#school-aid .aid-sample').count(), 0);
  assert.match(await page.innerText('#school-aid .aid-toolbar a'), /登录或注册后发帖/);
  const options = await page.$$eval('#school-aid .aid-tabs select option', list => list.map(o => o.textContent));
  assert.ok(options.includes('广东工业大学') && !options.includes('清华大学'), 'the switcher lists the other schools');
});

test('the all-schools stream labels every post with its school and the switcher opens another school section', { skip }, async t => {
  const { page, requests } = await open(t);
  await page.waitForSelector('#school-aid .aid-tabs');
  await page.click('#school-aid .aid-tabs button:has-text("全部学校")');
  await page.waitForSelector('#school-aid .aid-card');
  assert.ok(requests.some(r => r.path === '/api/aid/all'));
  const cards = await page.$$eval('#school-aid .aid-card', list => list.map(c => [c.querySelector('h3').textContent, c.querySelector('.aid-school').textContent, c.querySelector('footer span').textContent]));
  assert.deepEqual(cards.map(c => c.slice(0, 2)), [['武大的帖子', '武汉大学'], ['清华的帖子', '清华大学'], ['广工的帖子', '广东工业大学']]);
  assert.match(cards[0][2], /user7 → 武汉大学/);
  await page.selectOption('#school-aid .aid-tabs select', 'gdut');
  await page.waitForURL(/\/campus\/gdut#school-aid$/);
});

test('GDUT keeps its labelled example posts while other schools have none', { skip }, async t => {
  const { page } = await open(t, { school: 'gdut' });
  await page.waitForSelector('#school-aid .aid-card');
  assert.equal(await page.locator('#school-aid .aid-card.is-sample').count(), 1);
  assert.equal(await page.locator('#school-aid .aid-sample').first().innerText(), '示例');
});

test('a signed-in member can aim a post at any school; campus choices appear only for GDUT', { skip }, async t => {
  const { page, requests } = await open(t, { user: 'alice' });
  await page.waitForSelector('#school-aid .aid-toolbar .aid-primary');
  await page.click('#school-aid .aid-toolbar .aid-primary');
  const labels = await page.$$eval('#school-aid .aid-form > label > span', list => list.map(x => x.textContent));
  assert.deepEqual(labels, ['发到哪所学校', '分类', '校区', '标题', '正文', '有效期']);
  assert.equal(await page.inputValue('#school-aid .aid-form label:nth-child(1) select'), 'tsinghua', 'defaults to the school being viewed');
  assert.equal(await page.locator('#school-aid .aid-form label:nth-child(3)').isVisible(), false, 'no campus list for other schools');
  assert.match(await page.innerText('#school-aid .aid-rules'), /所有学校合计/);
  await page.selectOption('#school-aid .aid-form label:nth-child(1) select', 'gdut');
  assert.equal(await page.locator('#school-aid .aid-form label:nth-child(3)').isVisible(), true);
  await page.selectOption('#school-aid .aid-form label:nth-child(1) select', 'whu');
  await page.fill('#school-aid .aid-form input[type=text]', '外校同学能进馆吗');
  await page.fill('#school-aid .aid-form textarea', '想去北大图书馆自习。');
  await page.click('#school-aid .aid-form .aid-primary');
  await page.waitForFunction(() => /已提交到武汉大学/.test(document.querySelector('#school-aid .aid-status').textContent));
  const sent = requests.find(r => r.method === 'POST');
  assert.equal(sent.path, '/api/aid/whu/posts');
  assert.deepEqual(JSON.parse(sent.body), { username: 'alice', category: 'help', campus: 'all', title: '外校同学能进馆吗', body: '想去北大图书馆自习。', valid_days: 30 });
});

test('moderators get one queue with a school filter and per-school counts', { skip }, async t => {
  const { page, requests } = await open(t, { user: 'mod', moderator: true });
  await page.waitForSelector('#school-aid .aid-queue');
  const options = await page.$$eval('#school-aid .aid-admin select option', list => list.map(o => o.textContent));
  assert.equal(options[0], '全部学校（待审 3）');
  assert.ok(options.includes('武汉大学（待审 1）') && options.includes('广东工业大学（待审 2）'));
  assert.match(await page.innerText('#school-aid .aid-queue header'), /武汉大学/);
  await page.selectOption('#school-aid .aid-admin select', 'whu');
  await page.waitForFunction(() => document.querySelector('#school-aid .aid-admin select').value === 'whu');
  assert.ok(requests.some(r => r.path === '/api/aid/admin/queue?school=whu'));
});
