import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { campusDay } from '../static/gdut-calendar.js';
import { parseCalendarDate } from '../static/calendar.js';

const read = name => JSON.parse(readFileSync(new URL('../static/data/' + name + '.json', import.meta.url)));
const calendar = read('gdut-calendar-2026-2027');
const day = date => campusDay(date, calendar);

test('both terms start at one and end in the final numbered week', () => {
  for (const term of calendar.semesters) {
    assert.equal(day(term.start).week, 1);
    assert.equal(day(term.start).status, '上课日');
    assert.equal(day(term.end).week, term.teaching_weeks);
  }
});
test('Sunday in week 17 precedes New Year and Monday starts week 18', () => {
  assert.deepEqual(day('2026-12-27'), {
    semester:'2026 秋季学期', week:17, status:'假期', detail:'周末休息',
    next:{name:'元旦节',start:'2027-01-01'},
  });
  assert.equal(day('2026-12-28').week, 18);
  assert.equal(day('2027-01-01').status, '假期');
  assert.equal(day('2027-04-05').status, '假期');
});
test('student vacations are inclusive and registration is outside teaching weeks', () => {
  for (const date of ['2027-01-16','2027-02-25','2027-07-10','2027-08-26']) {
    assert.equal(day(date).week, null);
    assert.equal(day(date).status, '假期');
  }
  assert.equal(day('2027-02-26').status, '学期外');
  assert.equal(day('2027-02-26').week, null);
  assert.throws(() => day('2027-02-29'), RangeError);
});
test('explicit adjustments override weekends and exam weeks (synthetic fixture)', () => {
  const copy = structuredClone(calendar);
  copy.semesters[0].exam_weeks = [17];
  copy.semesters[0].adjustments = [{date:'2026-12-27',status:'上课日'}];
  assert.equal(campusDay('2026-12-27',copy).status,'上课日');
  assert.equal(campusDay('2026-12-24',copy).status,'考试周');
});
test('dates inherit the verified resource and the corresponding PDF page', () => {
  const resource = read('gdut-resources').find(r => r.id === 'calendar-2026');
  assert.equal(calendar.source_url, resource.official_url);
  assert.equal(calendar.verified, resource.verified);
  assert.ok(parseCalendarDate(calendar.verified));
  for (const [i,term] of calendar.semesters.entries()) {
    assert.equal(term.source_page, i+1);
    for (const event of [term,...term.holidays,...term.events]) {
      assert.ok(parseCalendarDate(event.start));
      if (event.end) assert.ok(parseCalendarDate(event.end) && event.end >= event.start);
    }
  }
});
