import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }

const root = fileURLToPath(new URL('..', import.meta.url));
const file = path => fileURLToPath(new URL('../' + path, import.meta.url));
const read = path => readFileSync(file(path), 'utf8');
const photos = JSON.parse(read('static/data/school-photos.json'));
const mastheadPages = ['campus', 'campus-hub', 'planner', 'life', 'learn', 'studio', 'degree', 'books', 'watch', 'account'];

// ---------------------------------------------------------------- group 2: desktop cat

const element = () => ({ style: {}, dataset: {}, setAttribute() {}, append() {}, appendChild() {}, prepend() {}, replaceChildren() {}, addEventListener() {} });

function runOneko(stored) {
  const store = new Map(stored === undefined ? [] : [['oneko', JSON.stringify(stored)]]);
  const document = {
    currentScript: { dataset: {} }, readyState: 'complete', body: { appendChild() {} }, documentElement: { lang: 'zh-CN' },
    getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
    createElement: () => element(), createElementNS: () => element(), createTextNode: () => ({}),
    addEventListener() {}, head: { appendChild() {} },
  };
  const window = {
    innerWidth: 1440, innerHeight: 900, localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) },
    matchMedia: query => ({ matches: !/reduce/.test(query), addEventListener() {} }),
  };
  window.window = window;
  vm.runInNewContext(read('static/oneko-toggle.js'), { window, document, console });
  return store.has('oneko') ? JSON.parse(store.get('oneko')) : null;
}

test('group 2: the cat is parked bottom-right instead of on the logo and back links', () => {
  const fresh = runOneko(undefined);
  assert.ok(fresh.nekoPosX >= 360 && fresh.nekoPosY >= 140, JSON.stringify(fresh));
  assert.equal(fresh.nekoPosX, 1440 - 48);
  assert.equal(fresh.nekoPosY, 900 - 48);
  assert.equal(fresh.mousePosX, fresh.nekoPosX, 'the cat stays put until the pointer moves');
  const stuck = runOneko({ nekoPosX: 32, nekoPosY: 32, mousePosX: 0, mousePosY: 0 });
  assert.ok(stuck.nekoPosX >= 360 && stuck.nekoPosY >= 140, 'a saved top-left spot is moved too');
  const saved = { nekoPosX: 700, nekoPosY: 400, mousePosX: 710, mousePosY: 410 };
  assert.deepEqual(runOneko(saved), saved, 'other saved spots are kept');
  assert.match(read('static/oneko-toggle.js'), /oneko-toggle/, 'the cat toggle is still there');
});

// ---------------------------------------------------------------- group 3: display font

test('group 3: Ma Shan Zheng ships as CJK-only slices and no page pulls the Latin brush face', () => {
  const css = read('static/glass.css');
  const faces = [...css.matchAll(/@font-face\{font-family:"Ma Shan Zheng";src:url\("\.\/fonts\/(ma-shan-zheng-\w+\.woff2)"\)[^}]*unicode-range:([^}]*)\}/g)];
  assert.equal(faces.length, 3);
  assert.doesNotMatch(read('static/ink-entry.css'), /@font-face/);
  let total = 0;
  for (const [, name, ranges] of faces) {
    const spans = ranges.split(',').map(r => r.trim().slice(2).split('-').map(h => parseInt(h, 16)));
    assert.ok(spans.every(([a]) => a >= 0x2E80), name + ' must not claim Latin, digits or typographic punctuation');
    const slice = name.match(/ma-shan-zheng-(\w+)\.woff2/)[1];
    const chars = [...read(`scripts/font-slices/${slice}.txt`).trim()];
    for (const char of chars) {
      const code = char.codePointAt(0);
      assert.ok(spans.some(([a, b = a]) => code >= a && code <= b), `${char} is outside the ${slice} range`);
    }
    total += statSync(file('static/fonts/' + name)).size;
  }
  assert.ok(total < 260 * 1024, 'all slices together stay under 260 KB, got ' + total);
  assert.equal(existsSync(file('static/fonts/ma-shan-zheng-entry.ttf')), false);
  for (const name of readdirSync(file('static')).filter(n => n.endsWith('.html'))) {
    assert.doesNotMatch(read('static/' + name), /fonts\.googleapis\.com[^"']*Ma\+Shan\+Zheng/, name);
  }
  assert.match(read('static/ink-entry.css'), /:root:lang\(zh\)\{--display:"Ma Shan Zheng",Georgia,"Noto Serif SC",serif\}/);
  assert.match(read('static/ink-entry.css'), /:root:lang\(zh-TW\)[^{]*\{--display:"Noto Serif TC"/);
});

// ---------------------------------------------------------------- group 4: /campus

test('group 4: /campus no longer relies on overflow clipping and keeps vermilion for one primary action', () => {
  const css = read('static/campus.css');
  assert.doesNotMatch(css, /html,body\{overflow-x:clip\}/);
  assert.doesNotMatch(css, /inset:-2rem -10vw/);
  assert.match(css, /#lookup button,#locate button,#events > button,#journal > button \{ background:#fbf8f2/);
});

// ---------------------------------------------------------------- group 5: /schools

test('group 5: every school card has a small local thumbnail and the five hotlink-only schools got local photos', () => {
  const ids = Object.keys(photos);
  assert.equal(ids.length, 100);
  let thumbTotal = 0;
  for (const id of ids) {
    const { thumb, local } = photos[id];
    assert.match(thumb, /^\/static\/campuses\/thumb\/[\w-]+\.jpg$/, id);
    assert.ok(existsSync(file(thumb.slice(1))), id + ' thumb missing');
    assert.ok(existsSync(file(local.slice(1))), id + ' local photo missing');
    const size = statSync(file(thumb.slice(1))).size;
    assert.ok(size < 80 * 1024, `${id} thumbnail is ${size} bytes`);
    thumbTotal += size;
  }
  assert.ok(thumbTotal < 5 * 1024 * 1024, 'all thumbnails together: ' + thumbTotal);
  for (const id of ['whu', 'scu', 'szu', 'harvard', 'cambridge']) {
    assert.equal(photos[id].local, `/static/campuses/${id}.jpg`);
    assert.ok(photos[id].author && photos[id].license && photos[id].page, id + ' keeps its attribution');
  }
  const js = read('static/school-atlas.js');
  assert.match(js, /img\.loading = full \? 'eager' : 'lazy'/);
  assert.match(js, /photo\?\.thumb \|\| photo\?\.local/);
  assert.match(js, /className = 'atlas-mark'/);
  const css = read('static/school-atlas.css');
  assert.doesNotMatch(css, /atlas-art::before\{content:attr\(data-mark\)/);
  assert.match(css, /#atlas nav a\{[^}]*padding:10px 16px/);
});

// ---------------------------------------------------------------- group 6: navigation

test('group 6: every masthead page loads the shared menu and folds its links at 820px', () => {
  for (const name of mastheadPages) {
    const html = read(`static/${name}.html`);
    assert.ok(html.indexOf('/static/nav-menu.js') > 0 && html.indexOf('/static/nav-menu.js') < html.indexOf('</head>'), name);
  }
  const css = read('static/glass.css');
  assert.match(css, /@media \(max-width: 820px\) \{\s*html\.has-nav-menu \.masthead-inner \{[^}]*flex-wrap: nowrap/);
  assert.match(css, /html\.has-nav-menu \.masthead nav \{ display: none; \}/);
  assert.match(css, /nav\[data-open="true"\]/);
  const js = read('static/nav-menu.js');
  assert.match(js, /aria-expanded/);
  assert.match(js, /Escape/);
});

// ---------------------------------------------------------------- group 7: hub palette

test('group 7: hub blocks use the paper palette, lining figures and stretched grids', () => {
  const bento = read('static/bento.css');
  assert.doesNotMatch(bento, /section\.clay\{background:#f0dfd6\}/);
  assert.doesNotMatch(bento, /section\.olive\{background:#dfe3d5\}/);
  assert.doesNotMatch(bento, /section\.tea\{background:#ebddc3/);
  assert.match(bento, /#board section\.clay,#board section\.olive\{background:#fbf8f0;border-color:#766d5c\}/);
  assert.match(bento, /#remaining\{font:normal clamp\(30px,3vw,48px\) var\(--display,Georgia,serif\)/);
  assert.match(bento, /#days\{[^}]*font-variant-numeric:lining-nums/);
  assert.match(bento, /#board, #board \* \{ font-variant-numeric: lining-nums; \}/);
  const hub = read('static/campus-hub.css');
  assert.match(hub, /\.hub-grid \{[^}]*align-items: stretch;/);
  assert.match(hub, /\.hub-links-list \{[^}]*align-items: stretch;/);
  assert.match(hub, /body \{ font-variant-numeric: lining-nums;/);
});

// ---------------------------------------------------------------- browser checks

const sample = JSON.parse(read('tests/fixtures/day182/schools-sample.json'));
const pageFile = {
  '/': 'index', '/campus': 'campus', '/schools': 'schools', '/planner': 'planner', '/life': 'life', '/learn': 'learn',
  '/studio': 'studio', '/degree': 'degree', '/books': 'books', '/watch': 'watch', '/account': 'account',
};

async function open(t, { width, height = 900, health = { mode: 'demo' } }) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width, height }, locale: 'zh-CN', timezoneId: 'Asia/Shanghai' });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const requested = [];
  await page.route('**/*', route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/health') return route.fulfill({ json: health });
    if (pathname === '/campus/schools') return route.fulfill({ json: sample });
    const html = pageFile[pathname] ?? (/^\/campus\/[\w-]+$/.test(pathname) && !['schools', 'trust', 'videos', 'compare'].includes(pathname.split('/')[2]) ? 'campus-hub' : null);
    const asset = html ? `/static/${html}.html` : pathname;
    if (!/^\/static\/[\w./-]+$/.test(asset) || asset.includes('..') || !existsSync(file(asset.slice(1)))) return route.abort();
    requested.push({ asset, bytes: statSync(file(asset.slice(1))).size });
    return route.fulfill({ path: file(asset.slice(1)) });
  });
  return { page, requested };
}

const overlap = (a, b) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0 &&
  Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0;

test('group 1: at 540px the language picker and the live-mode pill do not overlap and the picker takes the click', { skip: !chromium && 'Requires Playwright' }, async t => {
  for (const width of [540, 420]) {
    const { page } = await open(t, { width, health: { mode: 'live', model: 'x' } });
    await page.goto('https://study.test/');
    await page.waitForFunction(() => document.querySelector('#mode')?.dataset.mode === 'live');
    await page.waitForSelector('#language-picker', { state: 'visible' });
    const picker = await page.locator('#language-picker').boundingBox();
    const pill = await page.locator('#mode').boundingBox();
    assert.ok(!overlap(picker, pill), `${width}px: ${JSON.stringify({ picker, pill })}`);
    const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id, { x: picker.x + picker.width / 2, y: picker.y + picker.height / 2 });
    assert.equal(hit, 'language-picker');
  }
});

test('group 2: after load the cat sits away from the logo, menu and back links on every page width', { skip: !chromium && 'Requires Playwright' }, async t => {
  for (const width of [1440, 820, 540]) {
    const { page } = await open(t, { width });
    await page.goto('https://study.test/schools');
    await page.waitForSelector('#oneko');
    const cat = await page.locator('#oneko').boundingBox();
    const corner = await page.evaluate(() => [...document.querySelectorAll('.brand, .brand-mark, #atlas nav a, .nav-menu-toggle')]
      .map(e => e.getBoundingClientRect()).filter(r => r.width));
    for (const r of corner) assert.ok(!overlap(cat, { x: r.x ?? r.left, y: r.y ?? r.top, width: r.width, height: r.height }), `${width}px: cat on a control`);
  }
});

test('group 4: /campus has no element wider than the viewport at 820px and 540px', { skip: !chromium && 'Requires Playwright' }, async t => {
  for (const width of [820, 540]) {
    const { page } = await open(t, { width });
    await page.goto('https://study.test/campus');
    await page.waitForSelector('.masthead');
    await page.waitForTimeout(400);
    const wide = await page.evaluate(() => {
      const limit = document.documentElement.clientWidth;
      return {
        scroll: [document.documentElement.scrollWidth, document.body.scrollWidth, limit],
        clip: getComputedStyle(document.body).overflowX,
        over: [...document.querySelectorAll('body *')].filter(e => {
          const r = e.getBoundingClientRect();
          return r.width && getComputedStyle(e).position !== 'fixed' && (r.right > limit + 1 || r.left < -1);
        }).map(e => e.tagName + '.' + e.className),
      };
    });
    assert.deepEqual(wide.over, [], `${width}px`);
    assert.equal(wide.scroll[0], width);
    assert.equal(wide.scroll[1], width);
    assert.notEqual(wide.clip, 'clip');
  }
});

test('group 5: /schools cards lazy-load local thumbnails, show all five previously empty schools and the full CAMBRIDGE mark', { skip: !chromium && 'Requires Playwright' }, async t => {
  const { page, requested } = await open(t, { width: 1440 });
  await page.goto('https://study.test/schools');
  await page.waitForSelector('.atlas-grid article');
  await page.waitForTimeout(500);
  const cards = await page.evaluate(() => [...document.querySelectorAll('.atlas-grid article')].map(a => ({
    id: a.dataset.schoolId, src: a.querySelector('figure img')?.getAttribute('src'), loading: a.querySelector('figure img')?.loading,
    mark: (m => m && [m.textContent, m.scrollWidth, m.clientWidth])(a.querySelector('.atlas-mark')),
  })));
  for (const id of ['whu', 'scu', 'szu', 'harvard', 'cambridge']) {
    const card = cards.find(c => c.id === id);
    assert.equal(card.src, `/static/campuses/thumb/${id}.jpg`, id);
    assert.equal(card.loading, 'lazy');
  }
  const cambridge = cards.find(c => c.id === 'cambridge').mark;
  assert.equal(cambridge[0], 'CAMBRIDGE');
  assert.ok(cambridge[1] <= cambridge[2], 'mark is cropped: ' + cambridge);
  assert.ok(!requested.some(r => /^\/static\/campuses\/[\w-]+\.jpg$/.test(r.asset)), 'card view must not load full-size photos');
  const nav = await page.evaluate(() => [...document.querySelectorAll('#atlas nav a')].map(a => getComputedStyle(a).paddingLeft + '/' + getComputedStyle(a).paddingTop));
  assert.deepEqual(nav, ['16px/10px', '16px/10px', '16px/10px']);
});

test('group 3: in a zh-CN title the brush face takes CJK only and Latin falls back to a serif face', { skip: !chromium && 'Requires Playwright' }, async t => {
  const { page } = await open(t, { width: 1440 });
  await page.goto('https://study.test/schools');
  await page.waitForSelector('#atlas h1');
  await page.evaluate(() => { const h = document.createElement('h2'); h.id = 'probe'; h.textContent = 'University Library 2026 天'; document.body.append(h); });
  await page.evaluate(() => document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#probe' });
  const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
  const brush = fonts.find(f => f.familyName === 'Ma Shan Zheng');
  assert.equal(brush?.glyphCount, 1, JSON.stringify(fonts));
  assert.ok(fonts.some(f => f.familyName !== 'Ma Shan Zheng' && f.glyphCount >= 20), JSON.stringify(fonts));
});

test('group 6: at 820px and 540px every masthead page is one row and opens its links from a menu button', { skip: !chromium && 'Requires Playwright' }, async t => {
  for (const width of [820, 540]) {
    for (const path of ['/campus', '/planner', '/life', '/learn', '/studio', '/degree', '/books', '/watch', '/account']) {
      const { page } = await open(t, { width });
      await page.goto('https://study.test' + path);
      await page.waitForSelector('.masthead .nav-menu-toggle');
      const box = await page.locator('.masthead').boundingBox();
      assert.ok(box.height <= 96, `${path} @${width}: masthead is ${box.height}px`);
      const nav = page.locator('.masthead nav');
      assert.equal(await nav.isVisible(), false, `${path} @${width}: nav should start closed`);
      await page.click('.nav-menu-toggle');
      assert.equal(await page.locator('.nav-menu-toggle').getAttribute('aria-expanded'), 'true');
      assert.equal(await nav.isVisible(), true);
      assert.ok(await nav.locator('a').count() >= 2);
      const panel = await nav.boundingBox();
      assert.ok(panel.x >= 0 && panel.x + panel.width <= width, `${path} @${width}: menu leaves the screen`);
      await page.keyboard.press('Escape');
      assert.equal(await nav.isVisible(), false);
      await page.close();
    }
  }
});

test('group 6: the menu button is hidden and the full nav is unchanged at 1440px', { skip: !chromium && 'Requires Playwright' }, async t => {
  const { page } = await open(t, { width: 1440 });
  await page.goto('https://study.test/planner');
  await page.waitForSelector('.masthead nav');
  assert.equal(await page.locator('.nav-menu-toggle').isVisible(), false);
  assert.equal(await page.locator('.masthead nav a').first().isVisible(), true);
});
