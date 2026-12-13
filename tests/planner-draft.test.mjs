import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDraft } from '../static/planner-draft.js';

const sunday = new Date(2026, 11, 27, 23, 55);

test('next week starts Monday even across year boundaries', () => {
  assert.deepEqual(parseDraft('帮我添加下周五截止的高数作业', sunday), {
    section: 'deadlines',
    fields: { title: '高数作业', dueDate: '2027-01-01', category: '作业' },
  });
  assert.equal(parseDraft('新增待办：明天英语考试', sunday).fields.dueDate, '2026-12-28');
  assert.equal(parseDraft('添加周天社团报名', sunday).fields.dueDate, '2026-12-27');
  assert.equal(parseDraft('添加下周一读书', new Date(2026,11,21)).fields.dueDate, '2026-12-28');
});

test('weekly classes accept full-width punctuation and normalise time', () => {
  assert.deepEqual(parseDraft('添加课程：每周天 8：00至09：30 英语口语 ＠ B202'), {
    section: 'timetable',
    fields: { name: '英语口语', weekday: 7, start: '08:00', end: '09:30', location: 'B202' },
  });
});

test('invalid or incomplete drafts stay local and ordinary questions pass through', () => {
  for (const input of ['添加2026-02-29作业', '添加明天截止的', '添加明天18:00交论文',
    '添加每周一 25:00-26:00 数学', '添加每周一 09:30-09:00 数学', '添加课程 下周一 高数']) {
    assert.ok(parseDraft(input).error, input);
  }
  assert.equal(parseDraft('如何添加课程？'), null);
  assert.equal(parseDraft('清华大学校历'), null);
});
