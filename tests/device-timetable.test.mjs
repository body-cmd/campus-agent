import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gdutCalendarFile, parseCourseWeeks, meetsInWeek } from '../static/timetable.js';
import { parseTimetableImport, parseIcsText, previewImportRows } from '../static/timetable-import.js';
import { parseSchedule } from '../static/timetable-parse.js';
import { plannerStore } from '../static/planner-store.js';

const data = file => JSON.parse(readFileSync(new URL('../static/data/' + file, import.meta.url)));
const calendar = data('gdut-calendar-2026-2027.json');
const periods = data('gdut-class-times.json').variants.find(v => v.id === 'standard').periods;
const context = { calendar, periods, parseWeeks: parseCourseWeeks };
const preset = { verified: true, periods: periods.map(p => [p.start, p.end]) };

function memory() {
  const db = new Map();
  return { getItem: k => db.get(k) ?? null, setItem: (k,v) => db.set(k,v), removeItem: k => db.delete(k) };
}

test('historic weekday, clock, period, room and alternating-week formats remain local', () => {
  const fixtures = [
    ['Mon. 8：30至10：05 数学 @A101 odd', 1, 'odd'],
    ['Tues 08:30–10:05 数学 地点：A101 even', 2, 'even'],
    ['Weds 第1、2节 数学 教室:A101 1～8周（ 单 ）', 3, 'odd'],
    ['Thurs 第1,2节 数学 A101 双周', 4, 'even'],
    ['星期五｜第1到2节｜数学｜A101', 5, 'all'],
    ['週六 数学 08:30—10:05 A101', 6, 'all'],
    ['周天 数学 8:30~10:05 A101', 7, 'all'],
    ...['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']
      .map((day,i) => [day + ' 1-2节 数学 @A101', i+1, 'all']),
  ];
  for (const [raw, weekday, parity] of fixtures) {
    const { candidates: [c] } = parseSchedule('# comment\n' + raw, preset);
    assert.deepEqual([c.name, c.location, c.start, c.end, c.weekday, c.parity],
      ['数学','A101','08:30','10:05',weekday,parity], raw);
  }
  const [c] = parseSchedule('周一 第1-2节 数学 教师：陈 校区：大学城 @A101', preset).candidates;
  assert.deepEqual([c.firstPeriod,c.lastPeriod,c.teacher,c.campus], [1,2,'陈','大学城']);
  for (const raw of ['截图里的课程','周一 第99节 数学','周一 23:00-01:00 数学']) {
    const result = parseSchedule(raw,preset);
    assert.equal(result.candidates.length,0);
    assert.match(result.warnings[0].message,/文件导入/);
  }
});

test('v1 migration is scoped, repeatable and retains the only copy on quota failure', () => {
  const storage = memory();
  const legacy = 'campus-agent:planner:v1:personal:timetable';
  const old = [{id:'old',name:'数学',weekday:1,start:'08:30',end:'10:05'}];
  storage.setItem(legacy,JSON.stringify(old));
  const limited = { ...storage, setItem() { throw Error('quota'); } };
  assert.deepEqual(plannerStore(limited,'','timetable').read(),old);
  assert.ok(storage.getItem(legacy));
  const store = plannerStore(storage,'','timetable');
  assert.deepEqual(store.read(),old);
  assert.equal(storage.getItem(legacy),null);
  assert.deepEqual(JSON.parse(storage.getItem(legacy.replace('v1','v2'))),old);
  assert.deepEqual(plannerStore(storage,'gdut','timetable').read(),[]);
  store.write([]);
  assert.deepEqual(store.read(),[]);
});

test('CSV → v2 → ICS → reimport preserves distinct meetings, exceptions and irregular weeks', () => {
  const csv = `name,weekday,start,end,location,weeks,teacher,campus
数学,周一,08:30,10:05,"教1,101","1,3,6,9",陈,大学城
数学,周三,10:25,12:00,教2,1-15周（单）,李,东风路`;
  const rows = parseTimetableImport('test.csv',Buffer.from(csv),context).rows;
  const courses = rows.map(r => r.course);
  courses[0].exdates = ['2026-09-14'];
  assert.equal(meetsInWeek(courses[0],calendar.semesters[0],3),false);
  assert.equal(meetsInWeek(courses[0],calendar.semesters[0],6),true);
  assert.equal(meetsInWeek(courses[1],calendar.semesters[0],2),false);
  const storage = memory();
  plannerStore(storage,'gdut','timetable').write(courses.map((c,i) => ({ ...c,id:'local-'+i })));
  const saved = plannerStore(storage,'gdut','timetable').read();
  const ics = gdutCalendarFile(saved,calendar.semesters[0],periods);
  assert.match(ics,/RDATE;/);
  assert.deepEqual(parseIcsText(ics,context).rows.map(r => r.course),courses);
});

test('disjoint teaching weeks of the same course are separately importable', () => {
  const base = { name:'数学', weekday:1, start:'08:30', end:'10:05', location:'A101' };
  const rows = ['1-4周','5-8周','第1-4周'].map(weeks => ({ course:{ ...base, weeks } }));
  assert.deepEqual(previewImportRows(rows,[]).map(r => r.state),['addable','addable','duplicate']);
});
