import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { timetableDiff, applyTimetableDiff, gdutCalendarFile, parseCourseWeeks } from '../static/timetable.js';
import { parseTimetableImport, parseIcsText } from '../static/timetable-import.js';
import { periodTimes } from '../static/timetable-gdut.js';

const read = path => readFileSync(new URL(path, import.meta.url));
const calendar = JSON.parse(read('../static/data/gdut-calendar-2026-2027.json'));
const periods = JSON.parse(read('../static/data/gdut-class-times.json')).variants[0].periods;
const [fall, spring] = calendar.semesters;
const context = { calendar, parseWeeks: parseCourseWeeks };
const courses = file => parseTimetableImport(file, read('./fixtures/' + file), context).rows.map(r => r.course);
const original = courses('day179/sample.csv');
const saved = original.map((c, i) => ({ ...c, id: 'course-' + i, note: 'keep' }));
const v2 = courses('day180/v2.csv');

test('reordering or importing identical CSV or ICS produces no changes', () => {
  assert.deepEqual(timetableDiff(saved, [...original].reverse()), []);
  assert.deepEqual(timetableDiff(saved, courses('day179/sample.ics')), []);
});
test('preview lists one move, one addition, one deletion and retains both sides', () => {
  const changes = timetableDiff(saved, v2);
  assert.deepEqual(changes.map(c => c.type).sort(), ['add','change','remove']);
  const move = changes.find(c => c.type === 'change');
  assert.deepEqual(move.before, saved[0]);
  assert.deepEqual(move.after, v2[0]);
  assert.equal(move.after.weekday, 4);
  assert.equal(move.after.start, periodTimes(periods,5,6).start);
});
test('cancelling a preview leaves the serialized snapshot byte-for-byte unchanged', () => {
  const raw = JSON.stringify(saved);
  const rows = JSON.parse(raw);
  timetableDiff(rows, v2);
  assert.equal(JSON.stringify(rows), raw);
  assert.deepEqual(applyTimetableDiff(rows, []), rows);
});
test('apply keeps untouched objects, moved IDs and custom fields; week-only edits count', () => {
  const next = applyTimetableDiff(saved, timetableDiff(saved, v2));
  assert.equal(next[1], saved[1]);
  assert.equal(next[0].id, saved[0].id);
  assert.equal(next[0].note, 'keep');
  assert.ok(!saved.some(c => c.id === next[2].id));
  assert.deepEqual(timetableDiff(next,v2), []);
  assert.equal(timetableDiff(next, [{...v2[0],weeks:'2-8周'},...v2.slice(1)])[0].type,'change');
});
test('both term Mondays anchor real dates, period bounds and alternating weeks; ICS round-trips', () => {
  const next = applyTimetableDiff(saved, timetableDiff(saved, v2));
  assert.match(gdutCalendarFile(saved,fall,periods), /DTSTART:20260831T083000\r\nDTEND:20260831T100500/);
  for (const [term,thu,wed,fri] of [[fall,'20260903','20260902','20260911'],[spring,'20270304','20270303','20270312']]) {
    const ics = gdutCalendarFile(next,term,periods);
    assert.ok(ics.includes('DTSTART:' + thu + 'T135000\r\nDTEND:' + thu + 'T152500'));
    assert.ok(ics.includes('DTSTART:' + wed + 'T102500\r\nDTEND:' + wed + 'T120000\r\nRRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=8;BYDAY=WE'));
    assert.ok(ics.includes('DTSTART:' + fri + 'T183000'));
    const back = parseIcsText(ics, context).rows.map(r => r.course);
    assert.deepEqual(timetableDiff(next,back), []);
    assert.deepEqual(parseCourseWeeks(back.find(c => c.name === '大学英语').weeks).weeks,[1,3,5,7,9,11,13,15]);
  }
});
test('multi-day COUNT is shared and UNTIL includes the final matching start', () => {
  const sample = String(read('./fixtures/day179/sample.ics')).split('END:VEVENT')[0] + 'END:VEVENT\nEND:VCALENDAR';
  const slots = limit => parseIcsText(sample.replace('COUNT=8;INTERVAL=1','BYDAY=MO,WE;' + limit),context).rows.map(r => [r.course.weekday,r.course.weeks]);
  assert.deepEqual(slots('COUNT=3'), [[1,'1-2周'],[3,'1-1周']]);
  assert.deepEqual(slots('UNTIL=20260909T083000'), [[1,'1-2周'],[3,'1-2周']]);
  assert.deepEqual(slots('UNTIL=20260909T082959'), slots('COUNT=3'));
});
