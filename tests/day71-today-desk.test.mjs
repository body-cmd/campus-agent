import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  CURRENT_WEEK_STORAGE_KEY,
  courseMatchesWeek,
  filterTodayCourses,
  formatTodayHeading,
  readCurrentWeek,
  readTimetableEntries,
  writeCurrentWeek,
} from '../static/today-desk.js';

function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k),
  };
}

test('Day 71 filterTodayCourses filters by weekday, contiguous, odd/even, and discrete weeks sorted by start time', () => {
  const entries = [
    { id: 'c1', name: '高等数学', weekday: 4, start: '10:00', end: '11:40', location: '教一201', weeks: '1-16周' },
    { id: 'c2', name: '物理实验', weekday: 4, start: '08:30', end: '10:00', location: '实验楼301', weeks: '1-8周（单）' },
    { id: 'c3', name: '英语听力', weekday: 4, start: '14:00', end: '15:30', location: '语音室', weeks: '2-8周（双）' },
    { id: 'c4', name: '学术讲座', weekday: 4, start: '19:00', end: '20:30', location: '报告厅', weeks: '1,3,6' },
    { id: 'c5', name: '周五体育', weekday: 5, start: '08:00', end: '09:30', location: '操场', weeks: '1-16周' },
    { id: 'c6', name: '双周实验', weekday: 4, start: '16:00', end: '17:30', location: 'B202', parity: 'even' },
  ];

  // Thursday (weekday 4), Week 3 (odd) -> c2(08:30), c1(10:00), c4(19:00)
  const w3 = filterTodayCourses(entries, { weekday: 4, weekNumber: 3 });
  assert.deepEqual(w3.map(c => c.id), ['c2', 'c1', 'c4']);

  // Thursday (weekday 4), Week 6 (even) -> c1(10:00), c3(14:00), c6(16:00), c4(19:00)
  const w6 = filterTodayCourses(entries, { weekday: 4, weekNumber: 6 });
  assert.deepEqual(w6.map(c => c.id), ['c1', 'c3', 'c6', 'c4']);

  // Thursday, Week 9 (past 1-8 ranges & discrete list) -> only c1
  const w9 = filterTodayCourses(entries, { weekday: 4, weekNumber: 9 });
  assert.deepEqual(w9.map(c => c.id), ['c1']);

  // No week filter -> all Thursday courses sorted by start time
  const allThu = filterTodayCourses(entries, { weekday: 4, weekNumber: null });
  assert.deepEqual(allThu.map(c => c.id), ['c2', 'c1', 'c3', 'c6', 'c4']);

  // Empty/non-array/Sunday with no courses never throws
  assert.deepEqual(filterTodayCourses([], { weekday: 7 }), []);
  assert.deepEqual(filterTodayCourses(null, { weekday: 1 }), []);
  assert.equal(courseMatchesWeek({ name: 'NoWeeks' }, 5), true);
});

test('Day 71 readTimetableEntries and week persistence handle missing or corrupt localStorage safely', () => {
  const empty = makeStorage();
  assert.deepEqual(readTimetableEntries(empty, 'gdut'), []);
  assert.equal(readCurrentWeek(empty), null);

  const corrupt = makeStorage({
    'campus-agent:planner:v1:personal:timetable': '{bad-json',
    [CURRENT_WEEK_STORAGE_KEY]: 'not-a-number',
  });
  assert.deepEqual(readTimetableEntries(corrupt, null), []);
  assert.equal(readCurrentWeek(corrupt), null);

  assert.equal(writeCurrentWeek(empty, 5), 5);
  assert.equal(readCurrentWeek(empty), 5);
  assert.equal(writeCurrentWeek(empty, ''), null);
  assert.equal(readCurrentWeek(empty), null);

  const heading = formatTodayHeading(new Date(2026, 11, 24), 'zh-CN');
  assert.equal(heading, '2026年12月24日 · 星期四');
});

test('Day 71 wires #today-desk on homepage with paper-ink CSS, empty states, and reduced-motion guard', () => {
  const html = readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="today-desk"/);
  assert.match(html, /mountTodayDesk/);

  const js = readFileSync(new URL('../static/today-desk.js', import.meta.url), 'utf8');
  assert.match(js, /今天没有课/);
  assert.match(js, /暂无重要日期/);
  assert.match(js, /fetchDirectWeather/);

  const css = readFileSync(new URL('../static/ink-entry.css', import.meta.url), 'utf8');
  const d71Css = css.slice(css.indexOf('/* Day 71'));
  assert.ok(css.includes('/* Day 71'));
  assert.doesNotMatch(d71Css, /#a63224/i);
  assert.match(d71Css, /body\.aux-hidden #today-desk/);
  assert.match(d71Css, /prefers-reduced-motion:reduce/);
});
