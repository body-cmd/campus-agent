import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { buildWeekOverview, getTomorrowTarget } from '../static/today-desk.js';

test('Day 72 getTomorrowTarget rolls Sunday to next Monday and increments teaching week', () => {
  // 2026-12-24 is Thursday (weekday 4)
  const thu = getTomorrowTarget(new Date(2026, 11, 24), 3, 'zh-CN');
  assert.equal(thu.weekday, 5);
  assert.equal(thu.crossedWeek, false);
  assert.equal(thu.weekNumber, 3);
  assert.match(thu.heading, /2026年12月25日.*星期五/);

  // 2026-12-27 is Sunday (weekday 7) -> next day is Monday 2026-12-28, week +1
  const sun = getTomorrowTarget(new Date(2026, 11, 27), 3, 'zh-CN');
  assert.equal(sun.weekday, 1);
  assert.equal(sun.crossedWeek, true);
  assert.equal(sun.weekNumber, 4);
  assert.match(sun.heading, /2026年12月28日.*星期一/);

  // When no weekNumber is set, weekNumber stays null even across Sunday
  const sunNoWeek = getTomorrowTarget(new Date(2026, 11, 27), null, 'zh-CN');
  assert.equal(sunNoWeek.weekday, 1);
  assert.equal(sunNoWeek.crossedWeek, true);
  assert.equal(sunNoWeek.weekNumber, null);
});

test('Day 72 buildWeekOverview counts 7 days for current week, marks today, and handles empty timetable', () => {
  const entries = [
    { id: 'm1', name: '周一高数', weekday: 1, start: '08:30', end: '10:05', weeks: '1-16周' },
    { id: 'm2', name: '周一双周实验', weekday: 1, start: '14:00', end: '16:00', weeks: '2-16周（双）' },
    { id: 't1', name: '周四算法', weekday: 4, start: '10:00', end: '11:40', weeks: '1-8周（单）' },
    { id: 's1', name: '周日研讨', weekday: 7, start: '19:00', end: '20:30', weeks: '1-16周' },
  ];

  // Thursday 2026-12-24, Week 3 (odd)
  const w3 = buildWeekOverview(entries, new Date(2026, 11, 24), 3, 'zh-CN');
  assert.equal(w3.length, 7);
  assert.deepEqual(w3.map(d => d.count), [1, 0, 0, 1, 0, 0, 1]);
  assert.deepEqual(w3.filter(d => d.isToday).map(d => d.weekday), [4]);

  // Thursday 2026-12-24, Week 4 (even)
  const w4 = buildWeekOverview(entries, new Date(2026, 11, 24), 4, 'zh-CN');
  assert.deepEqual(w4.map(d => d.count), [2, 0, 0, 0, 0, 0, 1]);

  // Empty timetable never throws and returns seven 0-count days
  const empty = buildWeekOverview([], new Date(2026, 11, 27), 3, 'zh-CN');
  assert.equal(empty.length, 7);
  assert.deepEqual(empty.map(d => d.count), [0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(empty.filter(d => d.isToday).map(d => d.weekday), [7]);
});

test('Day 72 wires tomorrow preview, 7-day strip, empty states, and paper-ink CSS without vermilion', () => {
  const js = readFileSync(new URL('../static/today-desk.js', import.meta.url), 'utf8');
  assert.match(js, /明天课程/);
  assert.match(js, /明天没有课/);
  assert.match(js, /本周一览/);
  assert.match(js, /无课/);
  assert.match(js, /当天没有课/);

  const css = readFileSync(new URL('../static/ink-entry.css', import.meta.url), 'utf8');
  const d72Css = css.slice(css.indexOf('/* Day 72'));
  assert.ok(css.includes('/* Day 72'));
  assert.doesNotMatch(d72Css, /#a63224/i);
  assert.match(d72Css, /prefers-reduced-motion:reduce/);
});
