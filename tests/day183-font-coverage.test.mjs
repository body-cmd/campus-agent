import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { brotliDecompressSync } from 'node:zlib';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }

const file = path => fileURLToPath(new URL('../' + path, import.meta.url));
const text = path => readFileSync(file(path), 'utf8');

// ---------------------------------------------------------------- woff2 -> cmap

/** Code points a WOFF2 file can draw, read from its cmap table (formats 4 and 12). */
function woff2Cmap(path) {
  const data = readFileSync(file(path));
  assert.equal(data.toString('latin1', 0, 4), 'wOF2');
  const numTables = data.readUInt16BE(12);
  const compressedSize = data.readUInt32BE(20);
  let at = 48;
  const readBase128 = () => {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      const byte = data[at++];
      value = value * 128 + (byte & 0x7f);
      if (!(byte & 0x80)) return value;
    }
    throw new Error('bad UIntBase128');
  };
  const known = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep'];
  const tables = [];
  for (let i = 0; i < numTables; i++) {
    const flags = data[at++];
    const tag = (flags & 0x3f) === 0x3f ? data.toString('latin1', at, (at += 4)) : known[flags & 0x3f];
    const transformed = tag === 'glyf' || tag === 'loca' ? ((flags >> 6) & 3) === 0 : ((flags >> 6) & 3) !== 0;
    const length = readBase128();
    tables.push({ tag, length: transformed ? readBase128() : length });
  }
  const body = brotliDecompressSync(data.subarray(at, at + compressedSize));
  let offset = 0;
  let cmap;
  for (const table of tables) {
    if (table.tag === 'cmap') cmap = body.subarray(offset, offset + table.length);
    offset += table.length;
  }
  assert.ok(cmap, 'cmap table not found');
  const covered = new Set();
  const subtables = cmap.readUInt16BE(2);
  for (let i = 0; i < subtables; i++) {
    const start = cmap.readUInt32BE(8 + i * 8);
    const format = cmap.readUInt16BE(start);
    if (format === 12) {
      const groups = cmap.readUInt32BE(start + 12);
      for (let g = 0; g < groups; g++) {
        const base = start + 16 + g * 12;
        for (let code = cmap.readUInt32BE(base); code <= cmap.readUInt32BE(base + 4); code++) covered.add(code);
      }
    } else if (format === 4) {
      const segs = cmap.readUInt16BE(start + 6) / 2;
      const ends = start + 14;
      const starts = ends + segs * 2 + 2;
      const deltas = starts + segs * 2;
      const offsets = deltas + segs * 2;
      for (let s = 0; s < segs; s++) {
        const first = cmap.readUInt16BE(starts + s * 2);
        const last = cmap.readUInt16BE(ends + s * 2);
        const delta = cmap.readInt16BE(deltas + s * 2);
        const range = cmap.readUInt16BE(offsets + s * 2);
        for (let code = first; code <= last && code < 0xffff; code++) {
          let glyph = code + delta;
          if (range) glyph = cmap.readUInt16BE(offsets + s * 2 + range + (code - first) * 2) + delta;
          if (glyph & 0xffff) covered.add(code);
        }
      }
    }
  }
  return covered;
}

// ---------------------------------------------------------------- display-font text

const isHan = char => char >= '\u4e00' && char <= '\u9fff';
const fullwidth = '，。、：；！？（）《》「」『』【】｜～';
const lacks = new Set(text('scripts/font-slices/font-lacks.txt').trim());
const shortStrings = /'([^'\n\\]{1,16})'|"([^"\n\\]{1,16})"|`([^`\n\\$]{1,16})`|>([^<>\n{]{1,16})</g;
const heading = /<h[1-4][^>]*>([^<]{1,40})</g;
const otherLanguage = piece => [...piece].some(c => (c >= '\u3040' && c <= '\u30ff') || (c >= '\uac00' && c <= '\ud7af') || lacks.has(c));

/** Every Han character a title, label or big number could show in the display font. */
function displayText() {
  const wanted = new Map();
  const add = (char, source) => { if (!wanted.has(char)) wanted.set(char, source); };
  const sources = [...readdirSync(file('static')).filter(n => /\.(html|js)$/.test(n)).map(n => 'static/' + n)];
  for (const path of sources) {
    const code = text(path);
    const pieces = [...code.matchAll(shortStrings)].map(m => m.slice(1).find(g => g !== undefined));
    if (path.endsWith('.html')) pieces.push(...[...code.matchAll(heading)].map(m => m[1]));
    for (const piece of pieces) {
      if (![...piece].some(isHan) || otherLanguage(piece)) continue;
      for (const char of piece) if (isHan(char) || fullwidth.includes(char)) add(char, `${path}: ${piece}`);
    }
  }
  for (const school of JSON.parse(text('app/schools_china.json'))) {
    for (const char of school.name) if (isHan(char) && !lacks.has(char)) add(char, 'school name ' + school.name);
  }
  for (const char of text('scripts/font-slices/rendered.txt').trim()) {
    if ((isHan(char) || fullwidth.includes(char)) && !lacks.has(char)) add(char, 'seen rendered in the browser crawl');
  }
  return wanted;
}

const missingFrom = (covered, wanted) => [...wanted].filter(([char]) => !covered.has(char.codePointAt(0)));

// ---------------------------------------------------------------- tests

test('every Han character the site can show in the display font is in the font file cmap', () => {
  const wanted = displayText();
  assert.ok(wanted.size > 900, 'the extraction should find the whole site, got ' + wanted.size);
  const covered = woff2Cmap('static/fonts/ma-shan-zheng-display.woff2');
  const missing = missingFrom(covered, wanted);
  assert.deepEqual(missing.map(([c, s]) => `${c} (${s})`), []);
  for (const char of '校园问答高助手想查什么信息？') assert.ok(covered.has(char.codePointAt(0)), char);
  assert.ok(!covered.has('A'.codePointAt(0)) && !covered.has('5'.codePointAt(0)), 'Latin and digits stay out of the brush file');
});

test('the same check is red for the Day 182 slices, so a missing character cannot slip through', () => {
  const wanted = displayText();
  const day182 = new Set([...text('tests/fixtures/day183/day182-slices-chars.txt').trim()].map(c => c.codePointAt(0)));
  const missing = missingFrom(day182, wanted).map(([char]) => char);
  assert.ok(missing.length > 400, 'Day 182 slices were short by ' + missing.length);
  for (const char of '为以其也等乐会') assert.ok(missing.includes(char), char + ' was missing before');
  const covered = woff2Cmap('static/fonts/ma-shan-zheng-display.woff2');
  assert.equal(missing.filter(char => !covered.has(char.codePointAt(0))).length, 0, 'and every one of them is covered now');
});

test('one font file serves all display text so a title can never be split across downloads', () => {
  const css = text('static/glass.css');
  assert.equal([...css.matchAll(/@font-face\{font-family:"Ma Shan Zheng"/g)].length, 1);
  assert.deepEqual(readdirSync(file('static/fonts')).filter(n => n.endsWith('.woff2')), ['ma-shan-zheng-display.woff2']);
  const range = css.match(/unicode-range:([^}]*)\}/)[1];
  const covered = woff2Cmap('static/fonts/ma-shan-zheng-display.woff2');
  const inRange = code => range.split(',').some(r => {
    const [a, b = a] = r.trim().slice(2).split('-').map(h => parseInt(h, 16));
    return code >= a && code <= b;
  });
  for (const code of covered) if (code >= 0x2e80) assert.ok(inRange(code), String.fromCodePoint(code) + ' is in the file but outside unicode-range');
  assert.ok(existsSync(file('scripts/collect_display_chars.py')) && existsSync(file('scripts/build_display_font.py')));
});

// ---------------------------------------------------------------- browser

const schools = JSON.parse(text('tests/fixtures/day182/schools-sample.json'));
const html = { '/': 'index', '/schools': 'schools', '/campus': 'campus' };
async function open(t, { blockFont = false } = {}) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  t.after(() => browser.close());
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' })).newPage();
  page.setDefaultTimeout(5000);
  const fonts = [];
  await page.route('**/*', route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/health') return route.fulfill({ json: { mode: 'demo' } });
    if (pathname === '/campus/schools') return route.fulfill({ json: schools });
    const asset = html[pathname] ? `/static/${html[pathname]}.html` : pathname;
    if (!/^\/static\/[\w./-]+$/.test(asset) || asset.includes('..') || !existsSync(file(asset.slice(1)))) return route.abort();
    if (asset.endsWith('.woff2')) {
      fonts.push(asset);
      if (blockFont) return route.abort();
    }
    return route.fulfill({ path: file(asset.slice(1)) });
  });
  return { page, fonts };
}

/** For each element drawn in the display font, the font that actually draws each of its Han characters. */
async function titleFonts(page) {
  const probes = await page.evaluate(() => {
    const items = [];
    for (const e of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(e);
      if (!/Ma Shan Zheng/.test(cs.fontFamily) || cs.display === 'none' || !e.getBoundingClientRect().width) continue;
      const own = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
      if (/[\u4e00-\u9fff]/.test(own)) items.push({ own, family: cs.fontFamily, weight: cs.fontWeight });
    }
    const box = document.createElement('div');
    box.id = 'probe-box';
    box.style.cssText = 'position:absolute;left:0;top:0;opacity:0';
    items.forEach((item, i) => [...item.own].filter(c => /[\u4e00-\u9fff]/.test(c)).forEach((char, j) => {
      const span = document.createElement('span');
      span.id = `p${i}-${j}`;
      span.style.fontFamily = item.family;
      span.style.fontWeight = item.weight;
      span.textContent = char;
      box.append(span);
    }));
    document.body.append(box);
    return items.map(item => item.own);
  });
  await page.evaluate(() => document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
  const titles = [];
  for (const [i, own] of probes.entries()) {
    const drawn = [];
    for (const [j, char] of [...own].filter(c => /[\u4e00-\u9fff]/.test(c)).entries()) {
      const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: `#p${i}-${j}` });
      const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
      drawn.push([char, fonts.map(f => f.familyName).join('+')]);
    }
    titles.push({ own, drawn });
  }
  return titles;
}

test('home page titles are drawn char by char in one font, in the front view and the chat view', { skip: !chromium && 'Requires Playwright' }, async t => {
  const { page, fonts } = await open(t);
  await page.goto('https://study.test/?lang=zh-CN');
  await page.waitForSelector('#entry h2');
  await page.waitForTimeout(400);
  const front = await titleFonts(page);
  await page.evaluate(() => document.getElementById('probe-box').remove());
  await page.click('#enter');
  await page.waitForSelector('#chat-title');
  await page.waitForTimeout(400);
  const chat = await titleFonts(page);
  const seen = new Set([...front, ...chat].map(t => t.own));
  for (const title of ['高校校园助手', '校园问答', '想查什么校园信息？']) assert.ok(seen.has(title), title + ' was not on screen');
  for (const { own, drawn } of [...front, ...chat]) {
    const fontsUsed = new Set(drawn.map(([, family]) => family));
    assert.deepEqual([...fontsUsed], ['Ma Shan Zheng'], `${own}: ${JSON.stringify(drawn.filter(([, f]) => f !== 'Ma Shan Zheng'))}`);
  }
  assert.deepEqual([...new Set(fonts)], ['/static/fonts/ma-shan-zheng-display.woff2'], 'one download covers every title');
});

test('if the font download fails, the whole title falls back together instead of splitting', { skip: !chromium && 'Requires Playwright' }, async t => {
  const { page } = await open(t, { blockFont: true });
  await page.goto('https://study.test/?lang=zh-CN');
  await page.click('#enter');
  await page.waitForSelector('#chat-title');
  await page.waitForTimeout(600);
  const titles = await titleFonts(page);
  assert.ok(titles.length >= 3);
  for (const { own, drawn } of titles) {
    const fontsUsed = new Set(drawn.map(([, family]) => family));
    assert.equal(fontsUsed.size, 1, `${own} mixes ${[...fontsUsed]}`);
    assert.ok(!fontsUsed.has('Ma Shan Zheng'));
  }
});
