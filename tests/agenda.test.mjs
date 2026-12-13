import test from 'node:test';
import assert from 'node:assert/strict';
import { agendaFor } from '../static/agenda.js';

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
