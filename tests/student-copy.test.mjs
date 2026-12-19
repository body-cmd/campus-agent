import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {studentTranslator} from '../static/student-copy.js';
import {languages} from '../static/i18n.js';
import {studyReply} from '../static/study-tools.js';
import {studioTranslator} from '../static/studio-copy.js';

const read = name => readFile(new URL('../static/' + name,import.meta.url),'utf8');

test('all page labels have nonempty translations in seven locales, not just English fallbacks', async () => {
  for (const page of ['learn','life','studio']) {
    const html = await read(page + '.html');
    for (const [,english,chinese] of html.matchAll(/data-en="([^"]+)"[^>]*>([^<]+)/g)) {
      const values = Object.keys(languages).map(code => page === 'studio' ?
        studioTranslator(code)(english,chinese) : studentTranslator(code)(chinese,english));
      assert.equal(values.length,7);
      assert.ok(values.every(value => value.trim()),english);
      assert.ok(new Set(values).size >= 4,english);
    }
  }
  assert.match(studyReply('复习计划 Math 7天','fr'),/Jour 5–7/);
  assert.match(studyReply('加权均分 90 3','ko'),/가중 평균 90.00/);
  assert.match(await read('index.html'),/navText\('Study room'/);
});

test('two national awards are visible before the tracker without synthetic due dates', async () => {
  const html = await read('life.html');
  const section = html.match(/<aside id="national-awards">([\s\S]+?)<\/aside>\s*<form id="award">/)[1];
  assert.match(section,/National Scholarship.*CNY 10,000/);
  assert.match(section,/National Encouragement Scholarship.*CNY 6,000/);
  assert.match(section,/year 2 or later.*Deadline: see your campus notice/);
  assert.equal(section.match(/https:\/\/www\.moe\.gov\.cn\/[^" ]+1159726\.html/g).length,2);
  assert.doesNotMatch(section,/hidden|\d{4}-\d{2}-\d{2}/);
});
