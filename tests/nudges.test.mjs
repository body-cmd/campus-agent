import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  computeNudges,
  daysBetween,
  formatCountdown,
  formatExamCountdown,
  nudgeCopy,
  readAllPlannerDeadlines,
} from '../static/nudges.js';
import { languages } from '../static/i18n.js';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('daysBetween handles month, year, leap day, and invalid dates accurately', () => {
  assert.equal(daysBetween('2026-12-20', '2026-12-20'), 0);
  assert.equal(daysBetween('2026-12-20', '2026-12-23'), 3);
  assert.equal(daysBetween('2026-12-20', '2026-12-18'), -2);
  assert.equal(daysBetween('2024-02-28', '2024-03-01'), 2);
  assert.equal(daysBetween('2025-02-28', '2025-03-01'), 1);
  assert.equal(daysBetween('2026-12-30', '2027-01-02'), 3);
  // DST transition boundary dates must still be exact integer civil days
  assert.equal(daysBetween('2026-03-07', '2026-03-09'), 2);
  assert.equal(daysBetween('2026-10-31', '2026-11-02'), 2);
  // Invalid dates return null
  assert.equal(daysBetween('2026-02-30', '2026-03-01'), null);
  assert.equal(daysBetween('', '2026-03-01'), null);
  assert.equal(daysBetween('2026-12-20', null), null);
});

test('computeNudges buckets overdue, due within 3 days, and exam countdowns without counting completed or invalid items', () => {
  const items = [
    { id: '1', title: 'Overdue essay', dueDate: '2026-12-18', category: '作业', completed: false },
    { id: '2', title: 'Due today', dueDate: '2026-12-20', category: '作业', completed: false },
    { id: '3', title: 'Due in 3 days', dueDate: '2026-12-23', category: '报名', completed: false },
    { id: '4', title: 'Due in 4 days', dueDate: '2026-12-24', category: '作业', completed: false },
    { id: '5', title: 'Final exam soon', dueDate: '2026-12-22', category: '考试', completed: false },
    { id: '6', title: 'Final exam later', dueDate: '2027-01-05', category: '考试', completed: false },
    { id: '7', title: 'Overdue exam', dueDate: '2026-12-19', category: '考试', completed: false },
    { id: '8', title: 'Done task', dueDate: '2026-12-20', category: '作业', completed: true },
    { id: '9', title: 'Undated task', dueDate: '', category: '其他', completed: false },
    { id: '10', title: 'Bad date', dueDate: 'not-a-date', category: '考试', completed: false },
    null,
  ];

  const nudges = computeNudges(items, '2026-12-20');
  assert.deepEqual(nudges.overdue.map(e => [e.item.id, e.daysOverdue]), [['1', 2], ['7', 1]]);
  assert.deepEqual(nudges.dueSoon.map(e => [e.item.id, e.daysLeft]), [['2', 0], ['5', 2], ['3', 3]]);
  assert.deepEqual(nudges.exams.map(e => [e.item.id, e.daysLeft]), [['5', 2], ['6', 16]]);
  // Unique count: overdue (1,7) + dueSoon (2,5,3) + exam-only (6) = 6
  assert.equal(nudges.total, 6);
});

test('readAllPlannerDeadlines reads across scopes and skips corrupt entries', () => {
  const map = new Map([
    ['campus-agent:planner:v1:personal:deadlines', JSON.stringify([{ id: 'p1', title: 'P', dueDate: '2026-12-21' }])],
    ['campus-agent:planner:v1:mit:deadlines', JSON.stringify([{ id: 'm1', title: 'M', dueDate: '2026-12-22' }])],
    ['campus-agent:planner:v1:gdut:deadlines', '{broken json'],
    ['campus-agent:planner:v1:pku:timetable', JSON.stringify([{ id: 't1', name: 'Class' }])],
    ['campus-agent:language', 'en'],
  ]);
  const storage = {
    get length() { return map.size; },
    key: i => [...map.keys()][i] ?? null,
    getItem: k => map.get(k) ?? null,
  };
  const collected = readAllPlannerDeadlines(storage);
  assert.deepEqual(collected.map(item => [item.id, item.scope]), [['p1', 'personal'], ['m1', 'mit']]);
});

test('nudgeCopy and countdown formatters cover all 7 languages', () => {
  const requiredKeys = [
    'comingUp', 'dueSoonHeading', 'openPlanner', 'overdueGroup', 'dueSoonGroup',
    'examsGroup', 'overdueCount', 'dueSoonCount', 'examCount', 'overdueDays',
    'today', 'tomorrow', 'inDays', 'examToday', 'examDays', 'empty', 'viewAll', 'ariaStrip',
  ];
  for (const lang of Object.keys(languages)) {
    assert.ok(nudgeCopy[lang], `missing nudgeCopy for ${lang}`);
    for (const key of requiredKeys) {
      assert.ok(nudgeCopy[lang][key]?.trim(), `missing nudgeCopy.${lang}.${key}`);
    }
    assert.ok(formatCountdown(-2, lang).includes('2'));
    assert.ok(formatCountdown(0, lang).length > 0);
    assert.ok(formatCountdown(1, lang).length > 0);
    assert.ok(formatCountdown(3, lang).includes('3'));
    assert.ok(formatExamCountdown(0, lang).length > 0);
    assert.ok(formatExamCountdown(5, lang).includes('5'));
  }
});

test('homepage and planner wire up proactive nudge containers and stylesheet', async () => {
  const indexHtml = await read('static/index.html');
  assert.match(indexHtml, /nudges\.css/);
  assert.match(indexHtml, /id="coming-up"/);
  assert.match(indexHtml, /renderNudgeStrip/);

  const plannerHtml = await read('static/planner.html');
  assert.match(plannerHtml, /nudges\.css/);
  assert.match(plannerHtml, /id="due-soon"/);
  const plannerJs = await read('static/planner.js');
  assert.match(plannerJs, /renderDueSoonSection/);
});
