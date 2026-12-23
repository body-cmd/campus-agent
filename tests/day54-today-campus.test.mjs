import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  buildTodayCampusData,
  hashDateSeed,
  isLocalCampusPhoto,
  pickDailySchool,
} from '../static/today-campus.js';

const sampleSchools = Array.from({ length: 95 }, (_, i) => ({
  id: `school-${String(i + 1).padStart(3, '0')}`,
  name: `示例高校 ${i + 1}`,
}));

test('Day 54 pickDailySchool is pure, deterministic per day, and varies across adjacent days', () => {
  const first = pickDailySchool(sampleSchools, '2026-12-24');
  const second = pickDailySchool([...sampleSchools].reverse(), '2026-12-24');
  assert.deepEqual(first, second);
  assert.equal(hashDateSeed('2026-12-24'), hashDateSeed('2026-12-24'));

  // Adjacent days should rotate cleanly (check 15 consecutive days).
  let sameAsPrev = 0;
  let prev = null;
  const distinct = new Set();
  for (let day = 1; day <= 15; day += 1) {
    const d = `2026-12-${String(day).padStart(2, '0')}`;
    const picked = pickDailySchool(sampleSchools, d);
    assert.ok(picked?.id);
    distinct.add(picked.id);
    if (prev && picked.id === prev.id) sameAsPrev += 1;
    prev = picked;
  }
  assert.equal(sameAsPrev, 0);
  assert.ok(distinct.size >= 12);
  assert.equal(pickDailySchool([], '2026-12-24'), null);
});

test('Day 54 buildTodayCampusData uses verified photo, fact, source, and Day 50 deep link', () => {
  assert.equal(isLocalCampusPhoto('/static/campuses/gdut.jpg'), true);
  assert.equal(isLocalCampusPhoto('https://evil.example/a.jpg'), false);

  const data = buildTodayCampusData(
    { id: 'gdut', name: '广东工业大学' },
    { fact: '校训 · 团结 勤奋 求是 创新', source: 'https://en.wikipedia.org/wiki/Guangdong_University_of_Technology' },
    { local: '/static/campuses/gdut.jpg', author: 'Lhzss8', license: 'CC BY-SA 4.0' },
    '2026-12-24',
    'zh-CN',
  );
  assert.equal(data.id, 'gdut');
  assert.equal(data.name, '广东工业大学');
  assert.equal(data.photoUrl, '/static/campuses/gdut.jpg');
  assert.equal(data.fact, '校训 · 团结 勤奋 求是 创新');
  assert.equal(data.askHref, '/?school=gdut');
  assert.equal(data.hubHref, '/campus/gdut');
  assert.equal(data.photoCredit, 'Lhzss8 · CC BY-SA 4.0');
  assert.ok(data.sourceUrl.startsWith('https://'));

  const fallbackPhoto = buildTodayCampusData(
    { id: 'whu', name: '武汉大学' },
    { fact: '校训 · 自强 弘毅 求是 拓新', source: '' },
    { url: 'https://upload.wikimedia.org/remote.jpg' },
    '2026-12-24',
    'zh-CN',
  );
  assert.equal(fallbackPhoto.photoUrl, '/static/ink-campus.svg');
  assert.equal(fallbackPhoto.sourceUrl, '');
});

test('Day 54 wires today-campus card in index.html without breaking Day 39 bento or adding vermilion', () => {
  const html = readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="today-campus"/);
  assert.match(html, /mountTodayCampus/);

  const css = readFileSync(new URL('../static/ink-entry.css', import.meta.url), 'utf8');
  const d54Css = css.slice(css.indexOf('/* Day 54'));
  assert.doesNotMatch(d54Css, /#a63224/i);
  assert.match(d54Css, /prefers-reduced-motion:reduce/);
});
