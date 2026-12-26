import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gdutToday, localGdutCourses, campusClock } from '../static/gdut-today.js';
import { plannerStore } from '../static/planner-store.js';
import { parseTimetableImport } from '../static/timetable-import.js';
import { parseCourseWeeks } from '../static/timetable.js';
import { localDateISO } from '../static/calendar.js';

const read = path => readFileSync(new URL(path, import.meta.url));
const data = name => JSON.parse(read('../static/data/gdut-' + name + '.json'));
const context = {
  calendar: data('calendar-2026-2027'), library: data('library'),
  periods: data('class-times').variants[0].periods, parseWeeks: parseCourseWeeks,
};
const saved = new Map();
const storage = { getItem: k => saved.get(k), setItem: (k,v) => saved.set(k,v) };
const sample = parseTimetableImport('sample.csv', read('./fixtures/day179/sample.csv'), context);
plannerStore(storage, 'gdut', 'timetable').write(sample.rows.map(row => row.course));
const today = date => gdutToday(date, localGdutCourses(storage), context);

test('Shanghai Sunday in week 17 uses regular weekend library hours', () => {
  const date = localDateISO(campusClock(new Date('2026-12-26T16:05:00Z')));
  const view = today(date);
  assert.equal(date,'2026-12-27');
  assert.equal(view.week,17);
  assert.equal(view.detail,'周末休息');
  assert.match(view.hours,/揭阳 07:30–22:30；番禺 09:30–21:00/);
});
test('New Year suppresses a matching Friday class and does not reuse archived notices', () => {
  const view = gdutToday('2027-01-01',[{...sample.rows[0].course,weekday:5,weeks:'1-20周'}],context);
  assert.match(view.label,/假期 · 元旦节/);
  assert.deepEqual(view.courses,[]);
  assert.match(view.hours,/待馆方通知/);
  assert.doesNotMatch(view.hours,/\d:|闭馆/);
  assert.match(today('2027-01-16').hours,/待馆方通知/);
});
test('local Day 179 rows follow weekday, range, explicit parity and period times', () => {
  const [english] = today('2026-09-02').courses;
  assert.deepEqual(today('2026-09-02').courses.map(c=>c.name),['大学英语']);
  assert.equal(english.start,'10:25');
  assert.equal(english.end,'12:00');
  assert.deepEqual(today('2026-09-09').courses.map(c=>c.name),['体育']);
  assert.equal(today('2026-08-31').courses[0].start,'08:30');
  assert.deepEqual(today('2026-10-26').courses,[]);
  assert.deepEqual(gdutToday('2026-09-09',[{...english,weeks:'1-15周',parity:'odd'}],context).courses,[]);
});
test('no school timetable offers import without falling back to personal data', () => {
  const other = { getItem: key => key.includes(':personal:') ? JSON.stringify(sample.rows) : null };
  const view = gdutToday('2026-12-27',localGdutCourses(other),context);
  assert.ok(view.needsImport);
  assert.ok(view.week && view.hours && view.next);
  assert.match(String(read('../static/agenda.js')),/if \(view.needsImport\)[\s\S]*#timetable-import-heading/);
});
test('only verified exceptions in range can replace regular hours', () => {
  const copy = { ...context, library: structuredClone(context.library) };
  const exception = copy.library.campuses[0].exceptions[1];
  exception.date_range = {start:'2026-12-27',end:'2026-12-27'};
  assert.doesNotMatch(gdutToday('2026-12-27',[],copy).hours,/全面闭馆/);
  exception.status = 'verified';
  assert.match(gdutToday('2026-12-27',[],copy).hours,/大学城 全面闭馆/);
  assert.doesNotMatch(gdutToday('2026-12-28',[],copy).hours,/全面闭馆/);
});
test('other hubs only have an inert template, mounted under the GDUT guard', () => {
  const html = String(read('../static/campus-hub.html'));
  assert.doesNotMatch(html.replace(/<template id="gdut-template">[\s\S]*?<\/template>/,''),/id="gdut-(calendar|library|class-times|resources)"/);
  assert.match(String(read('../static/campus-hub.js')), /if \(id === 'gdut'\) \{\s*\$\('school-profile'\).before\(\$\('gdut-template'\)/);
});
