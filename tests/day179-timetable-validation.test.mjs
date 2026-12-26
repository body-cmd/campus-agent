import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseTimetableImport, previewImportRows } from '../static/timetable-import.js';
import { parseCourseWeeks } from '../static/timetable.js';
import { gdutPasteText, gdutSlot, gdutWarnings, periodTimes } from '../static/timetable-gdut.js';
import { timetableCopy } from '../static/timetable-copy.js';

const read = path => readFileSync(new URL(path, import.meta.url));
const sample = name => read('./fixtures/day179/' + name);
const periods = JSON.parse(read('../static/data/gdut-class-times.json')).variants[0].periods;
const calendar = JSON.parse(read('../static/data/gdut-calendar-2026-2027.json'));
const context = { calendar, parseWeeks: parseCourseWeeks };
const preview = file => previewImportRows(parseTimetableImport(file, sample(file), context).rows, []);

function checkCourses(rows) {
  assert.equal(rows.length, 3);
  const expected = [
    ['高等数学A', 1, 1, 2, 'all', [1,2,3,4,5,6,7,8]],
    ['大学英语', 3, 3, 4, 'odd', [1,3,5,7,9,11,13,15]],
    ['体育', 3, 3, 4, 'even', [2,4,6,8,10,12,14,16]],
  ];
  rows.forEach(({ course, state }, i) => {
    const [name, weekday, first, last, parity, weeks] = expected[i];
    assert.equal(state, 'addable');
    assert.equal(course.name, name);
    assert.equal(course.location, '教1-10' + (i + 1));
    assert.equal(course.weekday, weekday);
    assert.equal(course.parity ?? 'all', parity);
    assert.equal(gdutSlot(course, periods), '第' + first + '–' + last + '节');
    assert.deepEqual({start:course.start, end:course.end}, periodTimes(periods, first, last));
    const active = parseCourseWeeks(course.weeks).weeks.filter(w => parity === 'all' || w % 2 === Number(parity === 'odd'));
    assert.deepEqual(active, weeks);
  });
}
test('ICS COUNT and INTERVAL use GDUT teaching weeks, not ISO parity', () => checkCourses(preview('sample.ics')));
test('CSV weeks preserve partial terms and alternating classes', () => checkCourses(preview('sample.csv')));
test('mapped paste matches locally captured rules response and enters preview without saving', () => {
  const response = JSON.parse(sample('rules-response.json'));
  assert.equal(response.persisted, false);
  const lines = gdutPasteText(String(sample('sample.txt')), periods).trim().split('\n');
  assert.deepEqual(lines, response.candidates.map(c => c.source_line));
  checkCourses(previewImportRows(response.candidates.map((course,i) => ({number:i+1,course})), []));
  assert.equal(gdutPasteText('周五 第99节 残缺课程', periods), '周五 第99节 残缺课程');
  assert.equal(response.warnings[0].line, 4);
  assert.match(gdutWarnings(response.warnings, periods, true)[0].message, /节次无效/);
});
test('same-slot conflict identifies both affected rows', () => {
  const rows = preview('conflict.csv');
  assert.deepEqual(rows.map(r => r.state), ['conflict','conflict']);
  assert.deepEqual(rows.map(r => r.incomingClash.number), [3,2]);
});
test('broken rows show localized field errors', () => {
  const rows = preview('broken.csv');
  assert.deepEqual(rows.map(r => r.error), ['csvTime','csvColumns']);
  for (const row of rows) {
    assert.equal(row.state, 'invalid');
    assert.match(timetableCopy['zh-CN'][row.error], /HH:MM|字段数/);
  }
});
