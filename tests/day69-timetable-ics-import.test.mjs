import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { calendarFile } from '../static/timetable.js';
import { parseIcsText, previewImportRows } from '../static/timetable-import.js';
import { plannerStore } from '../static/planner-store.js';
import { language } from '../static/i18n.js';

const zh = language.startsWith('zh');

function makeStorage() {
  const map = new Map();
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key),
  };
}

test('Day 69 parseIcsText round-trips Day 68 calendarFile output including weeks, location, and times', () => {
  const exported = calendarFile([
    { id: 'c1', name: '高等数学', weekday: 1, start: '08:30', end: '10:05', location: '教一201', weeks: '3-12周' },
    { id: 'c2', name: '物理实验', weekday: 3, start: '14:00', end: '16:00', location: '实验楼301', weeks: '1-8周（单）' },
  ], '2026-09-07', 16);

  const parsed = parseIcsText(exported);
  assert.equal(parsed.format, 'ics');
  assert.equal(parsed.rows.length, 2);

  assert.equal(parsed.rows[0].course.name, '高等数学');
  assert.equal(parsed.rows[0].course.weekday, 1);
  assert.equal(parsed.rows[0].course.start, '08:30');
  assert.equal(parsed.rows[0].course.end, '10:05');
  assert.equal(parsed.rows[0].course.location, '教一201');
  assert.equal(parsed.rows[0].course.weeks, zh ? '3-12周' : 'W3-12');

  assert.equal(parsed.rows[1].course.name, '物理实验');
  assert.equal(parsed.rows[1].course.weekday, 3);
  assert.equal(parsed.rows[1].course.start, '14:00');
  assert.equal(parsed.rows[1].course.end, '16:00');
  assert.equal(parsed.rows[1].course.location, '实验楼301');
  assert.equal(parsed.rows[1].course.weeks, zh ? '1-8周（单）' : '1-8 odd');
  assert.equal(parsed.rows[1].course.interval, 2);
});

test('Day 69 parseIcsText rejects empty or invalid ICS without corrupting storage', () => {
  assert.deepEqual(parseIcsText(''), { error: 'emptyImport' });
  assert.deepEqual(parseIcsText('   \n  '), { error: 'emptyImport' });
  assert.deepEqual(parseIcsText('not a calendar'), { error: 'calendarStructure' });
  assert.deepEqual(parseIcsText('BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:Broken\r\nEND:VCALENDAR\r\n'), { error: 'calendarStructure' });
});

test('Day 69 previewImportRows skips duplicates and persists confirmed imports across reloads', () => {
  const storage = makeStorage();
  const store = plannerStore(storage, 'personal', 'timetable');
  const existing = [
    { id: 'old-1', name: '高等数学', weekday: 1, start: '08:30', end: '10:05', location: '教一201', weeks: '3-12周' },
  ];
  store.write(existing);

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    'SUMMARY:高等数学',
    'DTSTART:20260921T083000',
    'DTEND:20260921T100500',
    'RRULE:FREQ=WEEKLY;COUNT=10;BYDAY=MO',
    'LOCATION:教一201',
    'DESCRIPTION:周次：3-12周',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'SUMMARY:数据结构',
    'DTSTART:20260908T100000',
    'DTEND:20260908T114000',
    'RRULE:FREQ=WEEKLY;COUNT=16;BYDAY=TU',
    'LOCATION:理学楼102',
    'DESCRIPTION:周次：1-16周',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const parsed = parseIcsText(ics);
  const preview = previewImportRows(parsed.rows, store.read());
  assert.equal(preview.length, 2);
  assert.equal(preview[0].state, 'duplicate');
  assert.equal(preview[1].state, 'addable');

  const additions = preview.filter(r => r.state === 'addable').map(r => ({ id: 'new-1', ...r.course }));
  store.write(store.read().concat(additions));

  const reloaded = plannerStore({ getItem: k => storage.getItem(k), setItem: (k, v) => storage.setItem(k, v) }, 'personal', 'timetable');
  assert.equal(reloaded.read().length, 2);
  assert.equal(reloaded.read()[1].name, '数据结构');
  assert.equal(reloaded.read()[1].weeks, '1-16周');

  const src = readFileSync(new URL('../static/timetable.js', import.meta.url), 'utf8');
  assert.match(src, /data-timetable-ics-paste/);
  assert.match(src, /parseIcsText/);
  assert.match(src, /不索要教务系统密码或 Cookie/);
});
