import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { languages } from '../static/i18n.js';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('homepage official-entry links use vermilion, not deep blue', async () => {
  const glass = await read('static/glass.css');
  assert.match(glass, /\.source-link,\s*\.source-title,\s*\.source-arrow,\s*\.directory-jump\s*\{\s*color:\s*var\(--cb-accent\)/);
  assert.match(glass, /\.source-link:hover,\s*\.context-sources \.source-link:hover\s*\{\s*background:\s*var\(--cb-paper-deep\)/);
  const index = await read('static/index.html');
  assert.doesNotMatch(index, /#23467d|#284778|#eaf0fd|#176aca|#667eaa/);
});

test('campus.css and campus.svg contain no mint, purple, cyan, or blue accents', async () => {
  const campusCss = await read('static/campus.css');
  assert.doesNotMatch(campusCss, /#26af96|#9677e5|#dcf5ee|#e9edf5|#19314d|#4b6079|#e57695|#e99065/i);
  const svg = await read('static/campus.svg');
  assert.doesNotMatch(svg, /#89b9e2|#4566a5|#536da2|#385d88|#47669f|#a8badf|#80b7c3|#5093a2|#5873a4|#586fa3|#425d98|#5773a3|#6488be|#619f9e|#498da0|#548b9a|#46869b|#77bfaf/i);
});

test('campus.js translates all data-en chrome and t() keys in all 7 languages and includes Sunday', async () => {
  const html = await read('static/campus.html');
  const js = await read('static/campus.js');
  assert.match(js, /for\s*\(const el of document\.querySelectorAll\('\[data-en\]'\)\)/);
  assert.match(js, /en:\s*\['Mo','Tu','We','Th','Fr','Sa','Su'\]/);
  const used = new Set([...js.matchAll(/t\('[^']*'\s*,\s*'([^']+)'\)/g)].map(m => m[1]));
  for (const m of html.matchAll(/data-en="([^"]+)"/g)) used.add(m[1]);
  for (const skip of ['Campus Assistant', 'Chat', 'Campus', 'Life', 'Study room', 'Studio', 'Planner']) used.delete(skip);
  for (const lang of ['zh-TW', 'ja', 'ko', 'es', 'fr']) {
    const block = js.match(new RegExp(`'?${lang}'?:\\s*\\{([\\s\\S]*?)\\n  \\},`));
    assert.ok(block, `missing COPY block for ${lang}`);
    const keys = new Set([...block[1].matchAll(/'([^']+)':\s*'/g)].map(m => m[1]));
    const missing = [...used].filter(k => !keys.has(k));
    assert.deepEqual(missing, [], `${lang} missing campus keys: ${missing.join(', ')}`);
  }
});

test('school_names.json covers all 100 schools and i18n schoolName falls back to native name', async () => {
  const names = JSON.parse(await read('app/school_names.json'));
  assert.equal(Object.keys(names).length, 100);
  const i18n = await read('static/i18n.js');
  assert.match(i18n, /school\.names\?\.\[language\]/);
  assert.match(i18n, /school\.names\?\.native/);
  assert.match(i18n, /school\.region\?\.startsWith\('中国'\)/);
  assert.equal(Object.keys(languages).length, 7);
});

test('timetable import disclosure summary does not append a duplicate period', async () => {
  const timetable = await read('static/timetable.js');
  assert.match(timetable, /<summary>\$\{copy\("importNote", IMPORT_LIMITS\)\}<\/summary>/);
  assert.doesNotMatch(timetable, /<summary>\$\{copy\("importNote", IMPORT_LIMITS\)\}\.<\/summary>/);
});

test('planner agenda date and campus muted copy have raised paper-and-ink contrast', async () => {
  const glass = await read('static/glass.css');
  assert.match(glass, /--cb-muted:\s*#4b4238/);
  assert.match(glass, /#agenda h2 small\s*\{[^}]*color:\s*var\(--cb-ink\)[^}]*font-weight:\s*600/);
  const campusCss = await read('static/campus.css');
  assert.match(campusCss, /\.overview p,\.section-note,footer\s*\{[^}]*color:\s*var\(--cb-muted,#4b4238\)/);
});
