import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { newsForDisplay } from '../static/news-display.js';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }

const file = path => fileURLToPath(new URL('../' + path, import.meta.url));
const text = path => readFileSync(file(path), 'utf8');
const schools = JSON.parse(text('tests/fixtures/day182/schools-sample.json'));
const skip = !chromium && 'Requires Playwright';

const pages = {
  '/': 'static/index.html', '/schools': 'static/schools.html', '/trust': 'static/trust.html',
  '/games/tetris': 'static/games-tetris.html', '/games/xlegex': 'static/vendor/xlegex/index.html',
};

async function open(t, { width, height = 900 }) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width, height }, locale: 'zh-CN', timezoneId: 'Asia/Shanghai' });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.route('**/*', route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/health') return route.fulfill({ json: { mode: 'demo' } });
    if (pathname === '/campus/schools') return route.fulfill({ json: schools });
    if (pathname === '/campus/trust') return route.fulfill({ json: { totals: { verified_any: 99, schools: 100, verified_both: 74, library_only: 14, calendar_only: 11, unverified: 1, photos: 100 } } });
    if (pathname === '/campus/compare') return route.fulfill({ json: { verdict: [{ summary: '华南理工大学 单日最长常规时段更长（15 小时 30 分钟 vs 15 小时）。', citations: [1, 2, 3, 4, 5, 6] }] } });
    const asset = pages[pathname] ? '/' + pages[pathname] : pathname;
    if (!/^\/static\/[\w./-]+$/.test(asset) || asset.includes('..') || !existsSync(file(asset.slice(1)))) return route.abort();
    return route.fulfill({ path: file(asset.slice(1)) });
  });
  return page;
}

// 1 ---------------------------------------------------------------- illustration

test('1: the home illustration is feathered into the paper', { skip }, async t => {
  assert.match(text('static/ink-entry.css'), /\.intro img\{-webkit-mask-image:linear-gradient\(to right,transparent 0/);
  const page = await open(t, { width: 1440 });
  await page.goto('https://study.test/?lang=zh-CN');
  await page.waitForSelector('#entry .intro img');
  const mask = await page.$eval('#entry .intro img', e => getComputedStyle(e).maskImage || getComputedStyle(e).webkitMaskImage);
  assert.match(mask, /linear-gradient/);
  assert.match(mask, /rgba\(0, 0, 0, 0\)/, 'both edges fade to transparent');
});

// 2 ---------------------------------------------------------------- today desk

test('2: the today desk is compact at 820px and 540px and no card keeps a big empty block', { skip }, async t => {
  const limits = { 820: 700, 540: 760 };
  for (const width of [820, 540]) {
    const page = await open(t, { width });
    await page.goto('https://study.test/?lang=zh-CN');
    await page.waitForSelector('#today-desk .td-col');
    const desk = await page.evaluate(() => {
      const root = document.querySelector('#today-desk');
      const cols = [...root.querySelectorAll('.td-col')].map(c => {
        const last = [...c.children].at(-1).getBoundingClientRect();
        return { top: Math.round(c.getBoundingClientRect().top), free: Math.round(c.getBoundingClientRect().bottom - last.bottom) };
      });
      return { height: root.getBoundingClientRect().height, cols };
    });
    assert.ok(desk.height <= limits[width], `${width}px desk is ${desk.height}px`);
    assert.ok(desk.cols.every(c => c.free <= 24), JSON.stringify(desk.cols));
    if (width === 820) assert.equal(desk.cols[0].top, desk.cols[1].top, 'weather and courses sit side by side');
  }
});

// 3 ---------------------------------------------------------------- nearby-eat

test('3: nearby-eat lists use two columns at 820px, one at 540px and three on desktop', { skip }, async t => {
  for (const [width, columns] of [[1440, 3], [820, 2], [540, 1]]) {
    const page = await open(t, { width });
    await page.goto('https://study.test/?lang=zh-CN');
    await page.waitForSelector('#entry');
    const count = await page.evaluate(() => {
      const list = document.createElement('ul');
      list.className = 'gf-grid';
      list.innerHTML = '<li class="gf-item">a</li>'.repeat(6);
      document.body.append(list);
      return getComputedStyle(list).gridTemplateColumns.split(' ').length;
    });
    assert.equal(count, columns, width + 'px');
  }
});

// 4 ---------------------------------------------------------------- bottom cards

test('4: the three home support cards share one paper ground and break lines between phrases', { skip }, async t => {
  const page = await open(t, { width: 1440 });
  await page.goto('https://study.test/?lang=zh-CN');
  await page.waitForSelector('#qa-compare-card .qa-desc .ph');
  const cards = await page.evaluate(() => ['qa-trust-card', 'qa-compare-card', 'qa-schools-card'].map(id => {
    const card = document.getElementById(id);
    const style = getComputedStyle(card);
    const desc = card.querySelector('.qa-desc');
    return {
      id, bg: style.backgroundColor, border: style.borderTopColor, width: card.getBoundingClientRect().width,
      descWidth: desc?.getBoundingClientRect().width, lines: desc && Math.round(desc.getBoundingClientRect().height / parseFloat(getComputedStyle(desc).lineHeight)),
      phrases: desc ? [...desc.querySelectorAll('.ph')].map(p => p.textContent) : [],
    };
  }));
  assert.equal(new Set(cards.map(c => c.bg)).size, 1, JSON.stringify(cards.map(c => c.bg)));
  assert.equal(new Set(cards.map(c => c.border)).size, 1);
  assert.equal(cards[0].bg, 'rgb(251, 248, 240)');
  for (const card of cards.slice(0, 2)) assert.ok(card.descWidth > card.width - 70, `${card.id} paragraph is squeezed to ${card.descWidth}px`);
  assert.ok(cards[0].lines <= 2 && cards[1].lines <= 3, JSON.stringify(cards.map(c => c.lines)));
  assert.ok(cards[1].phrases.every(p => p.length > 1), 'no single-character phrases: ' + cards[1].phrases);
  assert.deepEqual(cards[0].phrases.slice(0, 2), ['74 校两项齐全', '14 仅图书馆']);
});

// 5 ---------------------------------------------------------------- schools masthead

test('5: /schools carries the shared masthead and its menu at narrow widths', { skip }, async t => {
  const html = text('static/schools.html');
  assert.match(html, /<header class="masthead">/);
  assert.ok(html.indexOf('planner.css') < html.indexOf('glass.css'), 'same stylesheet order as the other pages');
  assert.match(html, /\/static\/nav-menu\.js/);
  const page = await open(t, { width: 540 });
  await page.goto('https://study.test/schools');
  await page.waitForSelector('.masthead .nav-menu-toggle');
  const box = await page.locator('.masthead').boundingBox();
  assert.ok(box.height <= 96, 'masthead is ' + box.height);
  assert.equal(await page.locator('.masthead nav').isVisible(), false);
  await page.click('.nav-menu-toggle');
  assert.equal(await page.locator('.masthead nav').isVisible(), true);
  assert.ok(await page.locator('.masthead nav a').count() >= 8);
});

// 6 ---------------------------------------------------------------- trust header (not reproducible)

test('6: the /trust header area has no white block (could not be reproduced, kept as a guard)', { skip }, async t => {
  for (const width of [1440, 820, 540]) {
    const page = await open(t, { width });
    await page.goto('https://study.test/trust');
    await page.waitForSelector('#trust header');
    const white = await page.evaluate(() => [...document.querySelectorAll('#trust > nav, #trust > header, #trust nav a, #trust h1')].map(e => getComputedStyle(e).backgroundColor)
      .filter(c => { const m = c.match(/[\d.]+/g); return m && (m[3] === undefined || +m[3] > 0.5) && +m[0] >= 250 && +m[1] >= 250 && +m[2] >= 248; }));
    assert.deepEqual(white, [], width + 'px');
  }
});

// 7 ---------------------------------------------------------------- morning brief

test('7: cut-off or local-file news titles never reach the morning brief as raw fragments', () => {
  const items = [
    { title: 'Complete English title about the library', url: 'https://www.example.edu/news/1' },
    { title: '清华大学发布新学期安排', url: 'https://www.tsinghua.edu.cn/n' },
    { title: 'E-Square on Instagram: "好消息！E-Square 学生成功获得录取通知书！ 在顾问老师的专业指导下，我们的学…"', url: 'https://www.instagram.com/p/1' },
    { title: 'University of Macau on Facebook: "為配合澳門及粵港澳大灣...', url: 'https://www.facebook.com/x' },
    { title: 'file:///C/Users/someone/Desktop/newsletter.html', url: 'https://www2.scut.edu.cn/files/a.pdf' },
    { title: 'Local path', url: 'file:///etc/passwd' },
  ];
  const shown = newsForDisplay(items, true);
  assert.equal(shown.length, 4, 'the file:// title and the file: URL are hidden');
  assert.equal(shown[0].label, 'Complete English title about the library');
  assert.equal(shown[1].label, '清华大学发布新学期安排');
  for (const cut of shown.slice(2)) {
    assert.match(cut.label, /^站外报道（标题过长已省略）· 来源 (instagram|facebook)\.com$/);
    assert.doesNotMatch(cut.label, /…|\.\.\./);
    assert.ok(cut.title.endsWith('…"') || cut.title.endsWith('...'), 'the data keeps the original title');
  }
  assert.equal(newsForDisplay(items, false)[2].label, 'Report with a long title · instagram.com');
  const bento = text('static/bento.js');
  assert.match(bento, /newsForDisplay\(n\.items, zh\)/);
  assert.match(bento, /if \(item\.label !== item\.title\) a\.title = item\.title/);
});

// 8 ---------------------------------------------------------------- chat height

test('8: the Q&A panel gives the answer area more of the screen on narrow viewports', { skip }, async t => {
  for (const [width, height, share] of [[820, 1180, 0.58], [540, 900, 0.46]]) {
    const page = await open(t, { width, height });
    await page.goto('https://study.test/?lang=zh-CN');
    await page.click('#enter');
    await page.waitForSelector('#chat-title');
    await page.waitForTimeout(300);
    const m = await page.evaluate(() => {
      const timeline = document.querySelector('.timeline').getBoundingClientRect();
      return { timeline: timeline.height, chatBottom: document.querySelector('.chat').getBoundingClientRect().bottom, vh: innerHeight };
    });
    assert.ok(m.timeline / m.vh >= share, `${width}px: answer area is ${Math.round(100 * m.timeline / m.vh)}% of the screen`);
    assert.ok(m.chatBottom <= m.vh, 'the composer stays on screen');
  }
});

// 9 ---------------------------------------------------------------- school list

test('9: the school list wears the paper-and-ink dropdown look and still searches and takes arrow keys', { skip }, async t => {
  const page = await open(t, { width: 1440 });
  await page.goto('https://study.test/?lang=zh-CN');
  await page.click('#enter');
  await page.waitForSelector('#school-picker option');
  const style = await page.$eval('#school-picker', e => { const s = getComputedStyle(e); return { appearance: s.appearance, bg: s.backgroundColor, radius: s.borderTopLeftRadius, border: s.borderTopColor }; });
  assert.equal(style.appearance, 'none');
  assert.equal(style.bg, 'rgb(255, 250, 240)');
  assert.equal(style.radius, '6px');
  assert.notEqual(style.border, 'rgb(118, 118, 118)', 'not the native grey border');
  await page.fill('#school-search', '清华');
  await page.waitForFunction(() => document.querySelectorAll('#school-picker option').length <= 2);
  assert.deepEqual(await page.$$eval('#school-picker option', o => o.map(x => x.textContent).filter(x => /清华/.test(x))), ['清华大学']);
  await page.fill('#school-search', '');
  await page.focus('#school-picker');
  const before = await page.$eval('#school-picker', e => e.value);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  assert.notEqual(await page.$eval('#school-picker', e => e.value), before, 'arrow keys move the selection');
});

// 10 --------------------------------------------------------------- rabbit board

test('10: the 兔了个兔 board is scaled up and stays inside the page', { skip }, async t => {
  for (const [width, height, minTile] of [[1440, 900, 80], [820, 1100, 100], [540, 900, 80]]) {
    const page = await open(t, { width, height });
    await page.goto('https://study.test/games/xlegex');
    await page.waitForSelector('#app .card');
    await page.waitForTimeout(1200);
    const m = await page.evaluate(() => {
      const field = document.querySelector('#app div:has(> .card)');
      const rects = [...field.children].map(c => c.getBoundingClientRect());
      const bottom = Math.max(...rects.map(r => r.bottom));
      return { tile: rects[0].width, height: bottom - Math.min(...rects.map(r => r.top)), bottom, trayTop: field.parentElement.nextElementSibling.getBoundingClientRect().top, scrollW: document.documentElement.scrollWidth };
    });
    assert.ok(m.tile >= minTile, `${width}px: tile is ${m.tile}px (was 40px)`);
    assert.ok(m.height >= 350, `${width}px: board is ${m.height}px tall (was about 200px)`);
    assert.ok(m.bottom <= m.trayTop, `${width}px: the board overlaps the tray`);
    assert.equal(m.scrollW, width);
    const field = page.locator('#app div:has(> .card)').first();
    const before = await field.evaluate(f => f.children.length);
    const point = await field.evaluate(f => { for (const c of [...f.children].reverse()) { const r = c.getBoundingClientRect(); if (c.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) return [r.left + r.width / 2, r.top + r.height / 2]; } });
    await page.mouse.click(...point);
    await page.waitForFunction(n => document.querySelector('#app div:has(> .card)').children.length === n, before - 1);
    assert.equal(await page.evaluate(() => document.querySelector('#app div:has(> .card)').children.length), before - 1, 'clicking a free card still takes it');
  }
});

// 11 --------------------------------------------------------------- tetris pad

test('11: on a 540px screen the touch pad sits right under the board; desktop is unchanged', { skip }, async t => {
  const gaps = {};
  for (const width of [540, 390, 1440]) {
    const page = await open(t, { width, height: width === 1440 ? 900 : 844 });
    await page.goto('https://study.test/games/tetris');
    await page.waitForSelector('#tetris-canvas');
    gaps[width] = await page.evaluate(() => {
      const canvas = document.querySelector('#tetris-canvas').getBoundingClientRect();
      const touch = document.querySelector('.tet-touch').getBoundingClientRect();
      const side = document.querySelector('.tet-side').getBoundingClientRect();
      return { gap: touch.top - canvas.bottom, touchAboveStats: touch.bottom <= side.top + 1 || side.left >= touch.right, sw: document.documentElement.scrollWidth };
    });
  }
  assert.ok(gaps[540].gap >= 0 && gaps[540].gap <= 40, JSON.stringify(gaps[540]));
  assert.ok(gaps[390].gap >= 0 && gaps[390].gap <= 40, JSON.stringify(gaps[390]));
  assert.ok(gaps[540].touchAboveStats && gaps[390].touchAboveStats);
  assert.ok(gaps[1440].gap >= 0 && gaps[1440].gap <= 40, 'desktop keeps the pad under the board');
  assert.equal(gaps[540].sw, 540);
  assert.ok(statSync(file('static/games-tetris.html')).size > 0);
});
