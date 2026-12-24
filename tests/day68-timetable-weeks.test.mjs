import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { calendarFile, parseCourseWeeks } from '../static/timetable.js';
import { plannerStore } from '../static/planner-store.js';
import { language } from '../static/i18n.js';

const zh = language.startsWith('zh');

function makeStorage() {
  const map = new Map();
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key),
    dump: () => Object.fromEntries(map.entries()),
  };
}

test('Day 68 parseCourseWeeks parses contiguous, odd/even, discrete, and rejects invalid ranges', () => {
  assert.equal(parseCourseWeeks(''), null);
  assert.equal(parseCourseWeeks('   '), null);

  const full = parseCourseWeeks('1-16');
  assert.equal(full.weeks.length, 16);
  assert.equal(full.weeks[0], 1);
  assert.equal(full.weeks[15], 16);
  assert.equal(full.step, 1);
  assert.equal(full.label, zh ? '1-16周' : 'W1-16');

  const sub = parseCourseWeeks('第3-12周');
  assert.deepEqual(sub.weeks, [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.equal(sub.step, 1);

  const odd = parseCourseWeeks('1-8单');
  assert.deepEqual(odd.weeks, [1, 3, 5, 7]);
  assert.equal(odd.step, 2);
  assert.equal(odd.parity, 'odd');

  const even = parseCourseWeeks('1-8（双周）');
  assert.deepEqual(even.weeks, [2, 4, 6, 8]);
  assert.equal(even.step, 2);
  assert.equal(even.parity, 'even');

  const list = parseCourseWeeks('1, 3, 6, 9');
  assert.deepEqual(list.weeks, [1, 3, 6, 9]);
  assert.equal(list.step, null);

  const single = parseCourseWeeks('5');
  assert.deepEqual(single.weeks, [5]);
  assert.equal(single.step, 1);

  // Every normalized label must round-trip cleanly through parseCourseWeeks (e.g. during edit & ICS export).
  for (const parsed of [full, sub, odd, even, list, single]) {
    const again = parseCourseWeeks(parsed.label);
    assert.deepEqual(again.weeks, parsed.weeks, `round-trip failed for ${parsed.label}`);
    assert.equal(again.parity, parsed.parity, `parity round-trip failed for ${parsed.label}`);
  }

  assert.throws(() => parseCourseWeeks('0-5'));
  assert.throws(() => parseCourseWeeks('10-3'));
  assert.throws(() => parseCourseWeeks('1-60'));
  assert.throws(() => parseCourseWeeks('abc'));
  assert.throws(() => parseCourseWeeks('2-2单'));
});

test('Day 68 calendarFile exports valid RFC 5545 ICS honoring per-course weeks, location, and times', () => {
  const ics = calendarFile([
    { id: 'c1', name: '高等数学', weekday: 1, start: '08:00', end: '09:40', location: '教学楼A201', weeks: '3-10周' },
    { id: 'c2', name: '物理实验', weekday: 3, start: '14:00', end: '16:00', location: '实验楼301', weeks: '1-8单' },
    { id: 'c3', name: '学术讲座', weekday: 5, start: '19:00', end: '20:30', location: '报告厅', weeks: '1,3,6' },
  ], '2026-09-07', 16); // 2026-09-07 is Monday

  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /\r\nVERSION:2\.0\r\n/);
  assert.match(ics, /\r\nEND:VCALENDAR\r\n$/);

  const unfolded = ics.replace(/\r\n /g, '');
  const events = unfolded.split('BEGIN:VEVENT\r\n').slice(1);
  assert.equal(events.length, 3);

  // c1: starts week 3 Monday = 2026-09-21, 8 consecutive weeks
  assert.match(events[0], /DTSTART:20260921T080000\r\n/);
  assert.match(events[0], /DTEND:20260921T094000\r\n/);
  assert.match(events[0], /RRULE:FREQ=WEEKLY;COUNT=8;BYDAY=MO\r\n/);
  assert.match(events[0], /SUMMARY:高等数学\r\n/);
  assert.match(events[0], /LOCATION:教学楼A201\r\n/);
  assert.match(events[0], zh ? /DESCRIPTION:周次：3-10周\r\n/ : /DESCRIPTION:Weeks: W3-10\r\n/);

  // c2: starts week 1 Wednesday = 2026-09-09, odd weeks 1,3,5,7 -> INTERVAL=2;COUNT=4
  assert.match(events[1], /DTSTART:20260909T140000\r\n/);
  assert.match(events[1], /DTEND:20260909T160000\r\n/);
  assert.match(events[1], /RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=4;BYDAY=WE\r\n/);
  assert.match(events[1], /LOCATION:实验楼301\r\n/);

  // c3: starts week 1 Friday = 2026-09-11, RDATE week 3 (2026-09-25) & week 6 (2026-10-16)
  assert.match(events[2], /DTSTART:20260911T190000\r\n/);
  assert.match(events[2], /DTEND:20260911T203000\r\n/);
  assert.match(events[2], /RDATE;VALUE=DATE-TIME:20260925T190000,20261016T190000\r\n/);
  assert.match(events[2], /LOCATION:报告厅\r\n/);
});

test('Day 68 plannerStore persists timetable courses locally and keeps manual-only privacy guarantee', () => {
  const storage = makeStorage();
  const store = plannerStore(storage, 'gdut', 'timetable');
  assert.deepEqual(store.read(), []);
  store.write([
    { id: 'm1', name: '大学英语', weekday: 2, start: '10:00', end: '11:40', location: '教1-202', weeks: '1-16周' },
  ]);
  const reloaded = plannerStore({ getItem: k => storage.getItem(k), setItem: (k, v) => storage.setItem(k, v) }, 'gdut', 'timetable');
  assert.equal(reloaded.read().length, 1);
  assert.equal(reloaded.read()[0].weeks, '1-16周');

  const src = readFileSync(new URL('../static/timetable.js', import.meta.url), 'utf8');
  assert.match(src, /name="weeks"/);
  assert.match(src, /不索要教务系统密码或 Cookie/);
});
