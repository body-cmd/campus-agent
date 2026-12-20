import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { languages } from '../static/i18n.js';
import { chatCopy } from '../static/chat-copy.js';
import { plannerCopy, navText } from '../static/planner-copy.js';
import { studioTranslator } from '../static/studio-copy.js';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('campus.html resolves language, document.title, nav, and #name before first paint', async () => {
  const html = await read('static/campus.html');
  assert.match(html, /<title>校园广场<\/title>\s*<script>/);
  assert.match(html, /document\.documentElement\.lang\s*=\s*lang/);
  assert.match(html, /document\.title\s*=\s*nav\[1\]/);
  assert.match(html, /id="name"[^>]*>校园广场<\/h1><script>/);
  assert.match(html, /id="campus-loading"[\s\S]*?<script>/);
  assert.doesNotMatch(html, /id="campus-loading"[^>]*\bhidden\b/);
  assert.match(html, /init\.subtitles/);
  assert.match(html, /new Option\(p\.schoolTitle,p\.schoolId\)/);
  assert.match(html, /remember\.hidden=false/);
  assert.match(html, /areaSelect\.replaceChildren\(new Option\(controlCopy\[1\],''\)\)/);
});

test('campus.js translates Campus placeholder title so non-zh pages never flash English Campus', async () => {
  const js = await read('static/campus.js');
  for (const lang of ['zh-TW', 'ja', 'ko', 'es', 'fr']) {
    const block = js.match(new RegExp(`'?${lang}'?:\\s*\\{([\\s\\S]*?)\\n  \\},`));
    assert.ok(block, `missing COPY block for ${lang}`);
    assert.match(block[1], /'Campus':\s*'[^']+'/, `${lang} must translate 'Campus'`);
    const campusVal = block[1].match(/'Campus':\s*'([^']+)'/)[1];
    assert.notEqual(campusVal, 'Campus', `${lang} 'Campus' must not remain English`);
  }
  assert.match(js, /' · Campus':' · Plaza estudiantil'/);
  assert.match(js, /' · Campus':' · Place étudiante'/);
});

test('top-nav labels contain no English nav words in any non-en language across all pages', async () => {
  const enNav = ['Campus chat', 'Campus', 'Life', 'Study room', 'Studio', 'Student planner', 'Credits', 'Books'];
  const enExtra = new Set(['Discussion', 'Agenda', 'Life']);
  const nonEn = Object.keys(languages).filter(l => l !== 'en');

  // studio-copy.js (drives studio, learn, life)
  const zhNav = { 'Campus chat': '校园问答', Campus: '校园广场', Life: '生活工具', 'Study room': '学习中心', Studio: '学习工坊', 'Student planner': '学生工作台', Credits: '学分追踪', Books: '找书' };
  for (const lang of nonEn) {
    for (const key of enNav) {
      const val = studioTranslator(lang)(key, zhNav[key]);
      assert.ok(val && val.trim(), `studio-copy ${lang} ${key}`);
      assert.notEqual(val, key, `studio-copy ${lang} ${key} remained English`);
      assert.ok(!enExtra.has(val), `studio-copy ${lang} ${key} used English-identical label ${val}`);
    }
  }

  // planner-copy.js
  const navKeys = ['chat', 'campus', 'life', 'learn', 'studio', 'planner', 'degree', 'books'];
  const keyMap = { chat: 'Campus chat', campus: 'Campus', life: 'Life', learn: 'Study room', studio: 'Studio', planner: 'Student planner', degree: 'Credits', books: 'Books' };
  for (const lang of nonEn) {
    for (const [k, enVal] of Object.entries(keyMap)) {
      const val = plannerCopy[lang][k];
      assert.ok(val && val.trim(), `plannerCopy ${lang}.${k}`);
      assert.notEqual(val, enVal, `plannerCopy ${lang}.${k} remained English`);
      assert.ok(!enExtra.has(val), `plannerCopy ${lang}.${k} used English-identical label ${val}`);
      assert.equal(navText[lang][k], val, `navText ${lang}.${k} must match plannerCopy`);
    }
  }

  // campus.js NAV_I18N and campus.html prepaint navMap and index.html navWords
  const campusJs = await read('static/campus.js');
  const campusHtml = await read('static/campus.html');
  const indexHtml = await read('static/index.html');
  assert.doesNotMatch(indexHtml, /language\.startsWith\('zh'\)\s*\?\s*'校园广场'\s*:\s*'Campus'/);
  assert.doesNotMatch(indexHtml, /language\.startsWith\('zh'\)\s*\?\s*'生活工具'\s*:\s*'Life'/);

  for (const lang of Object.keys(languages)) {
    const expected = navKeys.map(k => plannerCopy[lang][k]);
    const jsRow = campusJs.match(new RegExp(`'?${lang}'?:\\s*\\[([^\\]]+)\\]`));
    assert.ok(jsRow, `campus.js missing NAV_I18N for ${lang}`);
    const jsLabels = [...jsRow[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
    assert.equal(jsLabels.length, 8, `campus.js ${lang} must have 8 nav labels`);
    assert.deepEqual(jsLabels, expected, `campus.js ${lang} must match plannerCopy`);
    if (lang !== 'en') {
      jsLabels.forEach((label, i) => {
        assert.notEqual(label, enNav[i], `campus.js ${lang} nav[${i}] remained English`);
        assert.ok(!enExtra.has(label), `campus.js ${lang} nav[${i}] used English-identical label ${label}`);
      });
    }

    const htmlRow = campusHtml.match(new RegExp(`'?${lang}'?:\\s*\\[([^\\]]+)\\]`));
    assert.ok(htmlRow, `campus.html missing prepaint navMap for ${lang}`);
    const htmlLabels = [...htmlRow[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
    assert.deepEqual(htmlLabels, jsLabels, `campus.html prepaint navMap must match campus.js NAV_I18N for ${lang}`);

    const idxNavBlock = indexHtml.match(/const navWords = \{([\s\S]*?)\}\[language\]/)[1];
    const idxRow = idxNavBlock.match(new RegExp(`'?${lang}'?:\\s*\\[([^\\]]+)\\]`));
    assert.ok(idxRow, `index.html missing navWords for ${lang}`);
    const idxLabels = [...idxRow[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
    assert.deepEqual(idxLabels, expected, `index.html navWords ${lang} must match plannerCopy`);

    for (const k of enNav) {
      assert.equal(studioTranslator(lang)(k, zhNav[k]), expected[enNav.indexOf(k)], `studio-copy ${lang} ${k} must match plannerCopy`);
    }
  }
  assert.deepEqual(navKeys.map(k => plannerCopy.en[k]), enNav);
});

test('homepage localizes personalWorkspace and passes language to studyReply', async () => {
  const indexHtml = await read('static/index.html');
  assert.match(indexHtml, /studyReply\(message,\s*language\)/);
  assert.match(indexHtml, /t\('personalWorkspace'\)/);
  assert.doesNotMatch(indexHtml, /:\s*'个人工作区'/);
  for (const lang of Object.keys(languages)) {
    assert.ok(chatCopy[lang]?.personalWorkspace, `chatCopy ${lang} missing personalWorkspace`);
    if (lang !== 'en') assert.notEqual(chatCopy[lang].personalWorkspace, 'Personal workspace', lang);
    if (!lang.startsWith('zh')) assert.notEqual(chatCopy[lang].personalWorkspace, '个人工作区', lang);
  }
});

test('campus.js translates remaining English-identical fr/es labels', async () => {
  const js = await read('static/campus.js');
  const esBlock = js.match(/es:\s*\{([\s\S]*?)\n  \},/)[1];
  const frBlock = js.match(/fr:\s*\{([\s\S]*?)\n  \},/)[1];
  assert.match(esBlock, /'Spam':'Correo no deseado'/);
  assert.match(frBlock, /'Discussion':'Échanges'/);
  assert.match(frBlock, /'Journal':'Journal intime'/);
  assert.match(frBlock, /'Spam':'Pourriel'/);
  assert.match(frBlock, /'Mandarin':'Chinois mandarin'/);
});
