import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  MAX_QA_HISTORY,
  QA_HISTORY_KEY,
  clearQaHistory,
  readQaHistory,
  recordQaHistory,
} from '../static/qa-history.js';

function memoryStorage() {
  const data = new Map();
  return {
    getItem(k) { return data.has(k) ? data.get(k) : null; },
    setItem(k, v) { data.set(k, String(v)); },
    removeItem(k) { data.delete(k); },
  };
}

test('Day 51 QA history stores newest first, deduplicates by school+question, and keeps different schools separate', () => {
  const storage = memoryStorage();
  assert.deepEqual(readQaHistory(storage), []);

  recordQaHistory(storage, { schoolId: 'tsinghua', schoolName: '清华大学', question: '图书馆几点闭馆？', askedAt: 100 });
  recordQaHistory(storage, { schoolId: 'pku', schoolName: '北京大学', question: '图书馆几点闭馆？', askedAt: 200 });
  recordQaHistory(storage, { schoolId: 'tsinghua', schoolName: '清华大学', question: '校历什么时候放寒假？', askedAt: 300 });
  // Empty/whitespace questions are ignored.
  recordQaHistory(storage, { schoolId: 'tsinghua', schoolName: '清华大学', question: '   ', askedAt: 350 });

  let list = readQaHistory(storage);
  assert.equal(list.length, 3);
  assert.equal(list[0].question, '校历什么时候放寒假？');
  assert.equal(list[1].schoolId, 'pku');
  assert.equal(list[2].schoolId, 'tsinghua');

  // Re-asking the same (school, question) moves it to the front instead of duplicating.
  list = recordQaHistory(storage, { schoolId: 'TSINGHUA', schoolName: '清华大学', question: '图书馆几点闭馆？', askedAt: 400 });
  assert.equal(list.length, 3);
  assert.equal(list[0].schoolId, 'TSINGHUA');
  assert.equal(list[0].question, '图书馆几点闭馆？');
  assert.equal(list[1].question, '校历什么时候放寒假？');
  assert.equal(list[2].schoolId, 'pku');

  assert.ok(storage.getItem(QA_HISTORY_KEY));
});

test('Day 51 QA history caps at 30 items, drops oldest, handles corrupt storage, and clears cleanly', () => {
  assert.equal(MAX_QA_HISTORY, 30);
  const storage = memoryStorage();

  for (let i = 1; i <= 35; i += 1) {
    recordQaHistory(storage, { schoolId: '', schoolName: '全部 100 校', question: `问题 ${i}`, askedAt: i });
  }
  const list = readQaHistory(storage);
  assert.equal(list.length, 30);
  assert.equal(list[0].question, '问题 35');
  assert.equal(list[29].question, '问题 6');

  clearQaHistory(storage);
  assert.deepEqual(readQaHistory(storage), []);
  assert.equal(storage.getItem(QA_HISTORY_KEY), null);

  storage.setItem(QA_HISTORY_KEY, '{not-json');
  assert.deepEqual(readQaHistory(storage), []);
});

test('Day 51 wires entry/chat history panels with refill, school selection, paper-ink style, and reduced-motion guard', () => {
  const html = readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="entry-history"/);
  assert.match(html, /id="chat-history"/);
  assert.match(html, /recordQaHistory/);
  assert.match(html, /mountQaHistory/);
  assert.match(html, /choice\.value = targetId;/);
  assert.match(html, /choice\.onchange\(\);/);
  assert.match(html, /questionInput\.value = item\.question;/);
  assert.match(html, /if \(\(chatSchool\?\.id \?\? ''\) !== targetId\) switchTo\(targetId\);/);
  assert.match(html, /input\.value = item\.question;/);

  const css = readFileSync(new URL('../static/ink-entry.css', import.meta.url), 'utf8');
  const d51Css = css.slice(css.indexOf('/* Day 51'));
  assert.doesNotMatch(d51Css, /#a63224/i);
  assert.match(d51Css, /prefers-reduced-motion:reduce/);
});
