import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { languages } from '../static/i18n.js';
import { degreeCopy } from '../static/degree-copy.js';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('campus.html resolves preloaded schoolTitle or uses skeleton on #name instead of generic title', async () => {
  const html = await read('static/campus.html');
  const css = await read('static/campus.css');
  const js = await read('static/campus.js');

  assert.match(html, /rel="preconnect"\s+href="https:\/\/upload\.wikimedia\.org"/);
  assert.match(html, /window\.__campusInitial/);
  assert.match(html, /p\.schoolTitle/);
  assert.match(html, /classList\.add\('name-loading'\)/);
  assert.doesNotMatch(html, /el\.textContent=p\.title/);
  assert.match(css, /#name\.name-loading\s*\{/);
  assert.match(js, /classList\.remove\('name-loading'\)/);
  assert.match(js, /window\.__campusPrepaint\?\.schoolTitle/);
});

test('campus.js localizes Campus Assistant brand label and avoids duplicate school-photos fetch', async () => {
  const js = await read('static/campus.js');
  const bgJs = await read('static/school-background.js');

  for (const lang of ['zh-TW', 'ja', 'ko', 'es', 'fr']) {
    const block = js.match(new RegExp(`'?${lang}'?:\\s*\\{([\\s\\S]*?)\\n  \\},`));
    assert.ok(block, `missing COPY block for ${lang}`);
    assert.match(block[1], /'Campus Assistant':\s*'[^']+'/, `${lang} must translate 'Campus Assistant'`);
  }
  assert.doesNotMatch(js, /if\s*\(el\.closest\('\.brand'\)/);
  assert.match(bgJs, /export async function setSchoolBackground\(schoolId,\s*preloaded\s*=\s*null\)/);
  assert.doesNotMatch(bgJs, /cache:'no-store'/);
});

test('index.html inline styles contain no legacy blue hex values', async () => {
  const html = await read('static/index.html');
  for (const hex of ['#162643', '#f2f5fa', '#53647e', '#dce4ef', '#214da8', '#f3f6fc', '#173e80', '#142e65', '#e8efff', '#bdcbe0']) {
    assert.ok(!html.toLowerCase().includes(hex), `index.html still contains legacy color ${hex}`);
  }
});

test('pages set document.documentElement.lang and title before first paint', async () => {
  for (const page of ['index.html', 'campus.html', 'learn.html', 'planner.html', 'degree.html', 'campus-hub.html', 'books.html']) {
    const html = await read(`static/${page}`);
    assert.match(html, /campus-agent:language/, `${page} missing prepaint language lookup`);
    assert.match(html, /document\.documentElement\.lang\s*=\s*/, `${page} missing prepaint html lang`);
  }
});

test('degree summaryAria is localized in all 7 languages and learn nav aria-label is localized', async () => {
  for (const lang of Object.keys(languages)) {
    assert.ok(degreeCopy[lang]?.summaryAria, `degreeCopy ${lang} missing summaryAria`);
    if (lang !== 'zh-CN' && lang !== 'zh-TW') {
      assert.notEqual(degreeCopy[lang].summaryAria, '学分汇总', `${lang} summaryAria remained Chinese`);
    }
  }
  assert.ok(degreeCopy.en.targetPlaceholder.length <= 16, 'en targetPlaceholder should stay compact');
  const degreeHtml = await read('static/degree.html');
  assert.match(degreeHtml, /data-degree-label="summaryAria"/);
  const learnJs = await read('static/learn.js');
  assert.match(learnJs, /translate\(plannerCopy,\s*'nav'\)/);
});
