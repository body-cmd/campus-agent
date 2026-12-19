import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const read = name => readFile(new URL('../static/' + name, import.meta.url), 'utf8');

test('study room, life and studio pages carry the language switcher and wire it up', async () => {
  for (const [page, script] of [['learn.html', 'learn.js'], ['life.html', 'life.js']]) {
    const html = await read(page);
    assert.equal(html.match(/<select id="planner-language"/g)?.length, 1, page);
    assert.match(await read(script), /installLanguagePicker\((?:\$\()?(?:el\()?'planner-language'\)?\)?\)|installLanguagePicker\(picker\)/, script);
  }
  const studio = await read('studio.html');
  assert.match(studio, /id="locale"/);
  assert.match(studio, /href="\/"[^>]*><span class="brand-mark"/);
  assert.doesNotMatch(studio, /CA<\/b> Campus Agent|href="\/campus"><b>/);
});

test('picker lists all seven languages and starts on the stored language', async () => {
  const stored = {'campus-agent:language': 'ja'};
  globalThis.localStorage = {getItem: key => stored[key] ?? null, setItem: (key, value) => { stored[key] = value; }};
  const {installLanguagePicker, language, languages} = await import('../static/i18n.js');
  assert.equal(language, 'ja');
  globalThis.Option = class { constructor(text, value) { this.text = text; this.value = value; } };
  const options = [];
  const select = {add: option => options.push(option), addEventListener() {}, value: ''};
  installLanguagePicker(select);
  assert.deepEqual(options.map(option => option.value), Object.keys(languages));
  assert.equal(options.length, 7);
  assert.equal(select.value, 'ja');
  delete globalThis.localStorage;
  delete globalThis.Option;
});

test('account link text is localised in every language, not bilingual', async () => {
  const html = await read('planner.html');
  assert.doesNotMatch(html, /管理登录会话 · Manage sessions/);
  const {accountCopy} = await import('../static/account-copy.js');
  for (const [code, copy] of Object.entries(accountCopy)) assert.ok(copy.manage, code);
  assert.equal(accountCopy.en.manage, 'Manage sessions');
});
