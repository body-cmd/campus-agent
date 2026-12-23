import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  IMPORTANT_DATES,
  computeAllImportantDates,
  daysBetweenIso,
} from '../static/important-dates.js';

test('Day 55 computes exact remaining days for fixed today before confirmed rounds', () => {
  assert.equal(daysBetweenIso('2026-12-01', '2026-12-12'), 11);
  assert.equal(daysBetweenIso('2026-12-12', '2026-12-12'), 0);

  const items = computeAllImportantDates('2026-12-01', 'zh-CN');
  assert.equal(items.length, 3);
  const byId = Object.fromEntries(items.map(i => [i.id, i]));

  assert.equal(byId.cet.status, 'confirmed');
  assert.equal(byId.cet.daysLeft, 11);
  assert.equal(byId.kaoyan.status, 'confirmed');
  assert.equal(byId.kaoyan.daysLeft, 18);
  assert.equal(byId['winter-break'].status, 'confirmed');
  assert.equal(byId['winter-break'].daysLeft, 39);
});

test('Day 55 rolls past official dates to next unannounced round marked 待公布 with zero negative days', () => {
  const items = computeAllImportantDates('2026-12-24', 'zh-CN');
  const byId = Object.fromEntries(items.map(i => [i.id, i]));

  assert.equal(byId.cet.status, 'tbd');
  assert.equal(byId.cet.daysLeft, null);
  assert.match(byId.cet.displayDate, /2027.*6 月中旬/);

  assert.equal(byId.kaoyan.status, 'tbd');
  assert.equal(byId.kaoyan.daysLeft, null);
  assert.match(byId.kaoyan.displayDate, /2027.*12 月下旬/);

  assert.equal(byId['winter-break'].status, 'confirmed');
  assert.equal(byId['winter-break'].daysLeft, 16);

  // Far future date still never produces negative days.
  const far = computeAllImportantDates('2028-02-01', 'zh-CN');
  for (const item of far) {
    assert.ok(item.daysLeft === null || item.daysLeft >= 0);
  }
});

test('Day 55 every important date entry cites an official https source and supports school override', () => {
  for (const entry of IMPORTANT_DATES) {
    assert.ok(/^https:\/\//.test(entry.sourceUrl), `${entry.id} missing https source`);
    assert.ok(entry.sourceLabelZh.length > 0, `${entry.id} missing sourceLabelZh`);
  }

  const withSchool = computeAllImportantDates('2026-12-24', 'zh-CN', {
    date: '2027-01-18',
    schoolName: '清华大学',
    sourceUrl: 'https://www.tsinghua.edu.cn/zjqh/syxx/qhxl.htm',
  });
  const wb = withSchool.find(i => i.id === 'winter-break');
  assert.equal(wb.status, 'confirmed');
  assert.equal(wb.daysLeft, 25);
  assert.match(wb.label, /清华大学/);
  assert.equal(wb.sourceUrl, 'https://www.tsinghua.edu.cn/zjqh/syxx/qhxl.htm');
});

test('Day 55 wires important-dates in index.html without breaking Day 39 bento or adding vermilion', () => {
  const html = readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="important-dates"/);
  assert.match(html, /mountImportantDates/);

  const css = readFileSync(new URL('../static/ink-entry.css', import.meta.url), 'utf8');
  const d55Css = css.slice(css.indexOf('/* Day 55'));
  assert.doesNotMatch(d55Css, /#a63224/i);
  assert.match(d55Css, /prefers-reduced-motion:reduce/);
});
