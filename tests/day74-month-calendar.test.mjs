import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  buildMonthGrid,
  daysInMonth,
  firstWeekdayOfMonth,
  isLeapYear,
  shiftMonth,
} from '../static/month-calendar.js';

test('Day 74 month helpers handle leap years, month lengths (28/29/30/31), first weekday, and month shifts', () => {
  assert.equal(isLeapYear(2024), true);
  assert.equal(isLeapYear(2000), true);
  assert.equal(isLeapYear(1900), false);
  assert.equal(isLeapYear(2026), false);

  assert.equal(daysInMonth(2024, 2), 29);
  assert.equal(daysInMonth(2026, 2), 28);
  assert.equal(daysInMonth(2026, 4), 30);
  assert.equal(daysInMonth(2026, 12), 31);

  // 2026-12-01 is Tuesday (weekday 2); 2027-01-01 is Friday (weekday 5)
  assert.equal(firstWeekdayOfMonth(2026, 12), 2);
  assert.equal(firstWeekdayOfMonth(2027, 1), 5);

  assert.deepEqual(shiftMonth(2026, 12, 1), { year: 2027, month: 1 });
  assert.deepEqual(shiftMonth(2027, 1, -1), { year: 2026, month: 12 });
  assert.deepEqual(shiftMonth(2026, 6, -1), { year: 2026, month: 5 });
});

test('Day 74 buildMonthGrid maps courses, custom date markers, today highlight, and empty state', () => {
  const courses = [
    { id: 'c1', name: '高等数学', weekday: 4, start: '08:30', end: '10:05', location: '教一201' },
    { id: 'c2', name: '大学物理', weekday: 4, start: '14:00', end: '15:40', location: '理教102' },
    { id: 'c3', name: '算法分析', weekday: 1, start: '10:00', end: '11:40', location: '教二303' },
  ];
  const customDates = [
    { id: 'd1', title: '高数期末', date: '2026-12-25', note: '教一201' },
    { id: 'd2', title: '跨月事件', date: '2027-01-05', note: '' },
  ];

  const dec = buildMonthGrid({
    year: 2026,
    month: 12,
    courses,
    customDates,
    todayIso: '2026-12-24',
  });
  assert.equal(dec.totalDays, 31);
  assert.equal(dec.leadingBlanks, 1); // Dec 1, 2026 is Tuesday -> 1 blank (Mon)

  const dec24 = dec.days.find(d => d.iso === '2026-12-24');
  assert.equal(dec24.weekday, 4);
  assert.equal(dec24.isToday, true);
  assert.equal(dec24.courseCount, 2);
  assert.deepEqual(dec24.courses.map(c => c.name), ['高等数学', '大学物理']);
  assert.equal(dec24.hasDate, false);

  const dec25 = dec.days.find(d => d.iso === '2026-12-25');
  assert.equal(dec25.hasDate, true);
  assert.deepEqual(dec25.dates.map(x => x.title), ['高数期末']);

  const empty = buildMonthGrid({
    year: 2024,
    month: 2,
    courses: [],
    customDates: [],
    todayIso: '2024-02-29',
  });
  assert.equal(empty.totalDays, 29);
  assert.equal(empty.days.every(d => d.courseCount === 0 && !d.hasDate), true);
  assert.equal(empty.days.find(d => d.iso === '2024-02-29').isToday, true);
});

test('Day 74 wires month calendar on timetable page with paper-ink CSS without vermilion', () => {
  const tt = readFileSync(new URL('../static/timetable.js', import.meta.url), 'utf8');
  assert.match(tt, /data-timetable-month-root/);
  assert.match(tt, /mountMonthCalendar/);

  const css = readFileSync(new URL('../static/planner.css', import.meta.url), 'utf8');
  const d74Css = css.slice(css.indexOf('/* Day 74'));
  assert.ok(css.includes('/* Day 74'));
  assert.doesNotMatch(d74Css, /#a63224/i);
  assert.match(d74Css, /prefers-reduced-motion: reduce/);
});
