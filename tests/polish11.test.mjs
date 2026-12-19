import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { schoolPreference } from '../static/school-choice.js';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('school_names.json covers all 100 schools in zh-TW, ja, ko, es, and fr without CJK/English fallbacks', async () => {
  const names = JSON.parse(await read('app/school_names.json'));
  const schools = [];
  for (const file of ['app/schools_gdut.json', 'app/schools_china.json', 'app/schools_extended.json', 'app/schools_world.json']) {
    schools.push(...JSON.parse(await read(file)));
  }
  assert.equal(schools.length, 100);
  const cjkRe = /[\u4e00-\u9fff]/;
  for (const s of schools) {
    const entry = names[s.id];
    assert.ok(entry, `missing entry for ${s.id}`);
    for (const lang of ['zh-TW', 'ja', 'ko', 'es', 'fr']) {
      const val = entry[lang];
      assert.ok(typeof val === 'string' && val.trim().length > 0, `${s.id} missing ${lang}`);
      if (lang === 'ko' || lang === 'es' || lang === 'fr') {
        assert.doesNotMatch(val, cjkRe, `${s.id} ${lang} contains CJK: ${val}`);
      }
      if (lang === 'es' || lang === 'fr' || lang === 'ko' || lang === 'ja') {
        assert.notEqual(val, s.english_name, `${s.id} ${lang} equals english_name verbatim`);
      }
    }
  }
  // Explicitly verify the 17 schools from polish round 11 item 1
  for (const id of ['nwpu', 'cau', 'uestc', 'lzu', 'jnu', 'scnu', 'scau', 'gdufs', 'gzhu', 'ustc', 'hust', 'ruc', 'buaa', 'bit-cn', 'scut', 'ecnu', 'dlut']) {
    assert.doesNotMatch(names[id].ko, cjkRe, `${id} ko must not contain CJK`);
  }
});

test('schoolPreference localizes button labels and tooltip across all 7 languages', () => {
  const origWindow = globalThis.window;
  const origLS = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    globalThis.window = { addEventListener() {} };
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => 'gdut', setItem() {}, removeItem() {} } });
    for (const lang of ['zh-CN', 'zh-TW', 'en', 'ja', 'ko', 'es', 'fr']) {
      const btn = { hidden: true, textContent: '', title: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } };
      schoolPreference(btn, () => 'gdut', lang);
      assert.equal(btn.hidden, false);
      assert.ok(btn.textContent.length > 0);
      assert.ok(btn.title.length > 0);
      if (lang !== 'en') {
        assert.notEqual(btn.title, 'Remember in this browser only', `${lang} tooltip must be localized`);
      }
    }
  } finally {
    if (origWindow === undefined) delete globalThis.window;
    else globalThis.window = origWindow;
    if (origLS) Object.defineProperty(globalThis, 'localStorage', origLS);
    else delete globalThis.localStorage;
  }
});

test('campus.js localizes Google Maps label, ja Q&A, and fr THE footer label', async () => {
  const js = await read('static/campus.js');
  assert.doesNotMatch(js, /link\('Google',/);
  assert.match(js, /link\(t\('Google 地图','Google Maps'\),/);
  assert.match(js, /'Google Maps':'Google 地圖'/);
  assert.match(js, /'Google Maps':'Google マップ'/);
  assert.match(js, /'Google Maps':'Google 지도'/);
  assert.match(js, /'Q&A':'授業の質問'/);
  assert.doesNotMatch(js, /'Q&A':'授業 Q&A'/);
  assert.match(js, /L’ordre régional repose sur les données de réputation THE et un choix éditorial\./);
});

test('campus page renders a visible loading skeleton immediately and hides it after load', async () => {
  const html = await read('static/campus.html');
  const css = await read('static/campus.css');
  const js = await read('static/campus.js');
  assert.match(html, /<div class="loading-skeleton" id="campus-loading" role="status" aria-live="polite"/);
  assert.doesNotMatch(html, /id="campus-loading"[^>]*\bhidden\b/);
  assert.match(css, /\.loading-skeleton\s*\{/);
  assert.match(css, /@keyframes campus-shimmer/);
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.equal((js.match(/\$\('campus-loading'\)\.hidden = true;/g) || []).length, 2);
});
