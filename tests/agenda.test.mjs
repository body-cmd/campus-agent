import test from 'node:test';
import assert from 'node:assert/strict';
import { agendaFor, weekFor } from '../static/agenda.js';
import { matchingTasks, offsetDate } from '../static/deadlines.js';

test('week starts on Monday, includes Sunday and shows only open deadlines on their day', () => {
  const courses = [{ weekday: 7, start: '14:00' }, { weekday: 7, start: '08:00' }];
  const tasks = [{ dueDate: '2027-01-03' }, { dueDate: '2027-01-03', completed: true }, { dueDate: '' }];
  const days = weekFor(courses, tasks, new Date(2027, 0, 3, 23, 59));
  assert.equal(days[0].iso, '2026-12-28');
  assert.equal(days[6].iso, '2027-01-03');
  assert.deepEqual(days[6].courses, [courses[1], courses[0]]);
  assert.deepEqual(days.flatMap(day => day.tasks), [tasks[0]]);
  assert.equal(courses[0].start, '14:00');
});

test('task dates use calendar days over leap day and year boundaries', () => {
  assert.equal(offsetDate('2028-02-28', 1), '2028-02-29');
  assert.equal(offsetDate('2026-12-28', 7), '2027-01-04');
});

test('search matches localized categories and normalized text alongside due filters', () => {
  const today = '2026-12-31';
  const items = ['2026-12-30', today, '2027-01-01', '2027-01-06', '2027-01-07', ''].map(
    dueDate => ({ dueDate, title: 'Ｍath', category: '考试' }));
  items.push({ ...items[0], completed: true });
  const matching = (range, text = '') => matchingTasks(items, text, range, today);
  assert.deepEqual(matching('late'), [items[0]]);
  assert.deepEqual(matching('today', ' math '), [items[1]]);
  assert.deepEqual(matching('tomorrow', '考试'), [items[2]]);
  assert.deepEqual(matching('week'), items.slice(1, 4));
  assert.deepEqual(matching('none'), [items[5]]);
  assert.deepEqual(matching('all', 'physics'), []);
});

test('Sunday schedule uses local time, exclusive end and one next class', () => {
  const course = (start, end, weekday = 7) => ({ start, end, weekday });
  const courses = [course('12:00','13:00'), course('09:00','10:00'), course('08:00','09:00'),
    course('11:00','12:00'), course('09:00','10:00',1)];
  const { classes } = agendaFor(courses, [], new Date(2026, 11, 27, 9, 0));
  assert.deepEqual(classes.map(x => x.state), ['ended','current','next','']);
  assert.equal(courses[0].start, '12:00');
});

test('seven local calendar days include overdue tasks and span New Year', () => {
  const tasks = ['2027-01-03','2027-01-02','2026-12-26','2026-12-27',''].map(dueDate => ({dueDate}));
  tasks.push({dueDate:'2026-12-27',completed:true});
  const { deadlines } = agendaFor([], tasks, new Date(2026,11,27,23,59));
  assert.deepEqual(deadlines.map(x => x.state), ['late','due','']);
  assert.equal(deadlines[2].task.dueDate, '2027-01-02');
});
