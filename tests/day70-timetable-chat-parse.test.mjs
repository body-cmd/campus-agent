import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
test('Day 70 local parse, editable preview, privacy note, and paper-ink CSS', () => {
  const src = readFileSync(new URL('../static/timetable.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /parse-chat-preview/);
  assert.doesNotMatch(src, /parseScheduleViaChat/);
  assert.match(src, /tt-parse-edit-grid/);
  assert.match(src, /不索要教务密码或 Cookie/);

  const css = readFileSync(new URL('../static/planner.css', import.meta.url), 'utf8');
  const d70Css = css.slice(css.indexOf('/* Day 70'));
  assert.ok(css.includes('/* Day 70'));
  assert.doesNotMatch(d70Css, /#a63224/i);
  assert.match(d70Css, /prefers-reduced-motion: reduce/);
});

import { parseSchedule } from '../static/timetable-parse.js';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const presets = JSON.parse(read('static/data/bell-schedules.json'));
for (const row of read('eval/schedule_parse_cases.jsonl').trim().split('\n')) {
  const c = JSON.parse(row);
  test(c.id, () => {
    const { candidates, warnings } = parseSchedule(c.text, presets[c.school], c.existing);
    assert.equal(candidates.length, c.expect_count);
    const codes = warnings.map(w => w.code);
    for (const code of c.expect_warnings) assert.ok(codes.includes(code));
    for (const code of c.forbid_warnings) assert.ok(!codes.includes(code));
    if (c.expect_times) assert.deepEqual(candidates.map(x => [x.start, x.end]), c.expect_times);
    if (c.expect_parities) assert.deepEqual(candidates.map(x => x.parity), c.expect_parities);
  });
}
test('paste stays local including invalid rows', () => {
  assert.doesNotMatch(read('static/timetable-parse.js'), /fetch|XMLHttpRequest|sendBeacon/);
  assert.doesNotMatch(read('static/timetable.js'), /\/chat|parse-schedule|POST/);
  const result = parseSchedule('Mon 8:00-09:00 Physics (odd) @Lab 301\n未知格式');
  assert.equal(result.candidates[0].name, 'Physics');
  assert.match(result.warnings.at(-1).message, /文件导入/);
});

import { plannerStore } from '../static/planner-store.js';
import { isDuplicateCourse } from '../static/timetable-parse.js';
test('local candidates deduplicate and persist after confirmation', () => {
  const result = parseSchedule('周一 08:30-10:05 高等数学 @教一201\n周二 09:00-10:00 操作系统 1-16周');
  // Dedupe & persistence check
  const backing = new Map();
  const storage = {
    getItem: k => (backing.has(k) ? backing.get(k) : null),
    setItem: (k, v) => backing.set(k, String(v)),
  };
  const store = plannerStore(storage, 'personal', 'timetable');
  store.write([{ id: 'e1', name: '高等数学', weekday: 1, start: '08:30', end: '10:05', location: '教一201', weeks: '3-12周' }]);

  assert.equal(isDuplicateCourse(store.read(), result.candidates[0]), true);
  assert.equal(isDuplicateCourse(store.read(), result.candidates[1]), false);

  const additions = result.candidates.filter(c => !isDuplicateCourse(store.read(), c)).map(c => ({ id: 'n1', ...c }));
  store.write(store.read().concat(additions));
  const reloaded = plannerStore(storage, 'personal', 'timetable');
  assert.equal(reloaded.read().length, 2);
  assert.equal(reloaded.read()[1].name, '操作系统');
  assert.equal(reloaded.read()[1].weeks, '1-16周');
});
