import assert from 'node:assert/strict';
import test from 'node:test';
import { checkSnapshot, deletionUndo, plannerStore } from '../static/planner-store.js';
import { undoCopy } from '../static/planner-copy.js';
import { languages } from '../static/i18n.js';
import { clearCompleted } from '../static/deadlines.js';
import { deadlineCopy } from '../static/deadline-copy.js';

test('batch clear preserves open tasks and undo restores the whole batch in order', () => {
  const { store, record, undo } = undoFixture();
  const tasks = [
    { id: 'done', completed: true, reminderLead: 3 },
    { id: 'open', completed: false },
    { id: 'legacy' },
    { id: 'done2', completed: true },
  ];
  store.write(tasks);
  const deleted = clearCompleted(tasks, store, count => count === 2, remaining => {
    store.write(remaining);
    record(tasks, remaining);
    return true;
  }, assert.fail);
  assert.equal(deleted, 2);
  assert.deepEqual(store.read(), tasks.slice(1, 3));
  undo();
  assert.deepEqual(store.read(), tasks);
});

test('batch clear skips empty lists, cancellation, failed saves and stale data', () => {
  const { store } = undoFixture();
  const tasks = [{ id: 'a', completed: true }];
  store.write(tasks);
  assert.equal(clearCompleted([], store, assert.fail, assert.fail, assert.fail), 0);
  assert.equal(clearCompleted(tasks, store, () => false, assert.fail, assert.fail), 0);
  assert.equal(clearCompleted(tasks, store, () => true, () => false, assert.fail), 0);
  const errors = [];
  const confirm = () => {
    store.write([{ id: 'a', completed: false }]);
    return true;
  };
  assert.equal(clearCompleted(tasks, store, confirm, assert.fail, error => errors.push(error)), 0);
  assert.deepEqual(errors, ['changed']);
  assert.equal(store.read()[0].completed, false);
});

test('batch actions include localized counts and draft protection', () => {
  for (const lang of Object.keys(languages)) {
    for (const key of ['clearCompleted', 'confirmCompleted', 'clearedCompleted']) {
      assert.ok(deadlineCopy[lang][key].includes('{count}'));
    }
    assert.ok(deadlineCopy[lang].finishEdit);
  }
});

test('deletion checks compare the displayed schedule and detect other tabs changing a course', () => {
  const store = plannerStore(browserStorage(), 'mit', 'timetable');
  const shown = [{ weekday: 1, name: 'Math' }, { weekday: 2, name: 'Art' }];
  const byDay = (a, b) => a.weekday - b.weekday;
  store.write([...shown].reverse());
  assert.equal(checkSnapshot(store, shown, byDay), null);
  store.write([shown[0], { ...shown[1], name: 'Physics' }]);
  assert.equal(checkSnapshot(store, shown, byDay), 'changed');
  assert.equal(store.read()[1].name, 'Physics');
});

function undoFixture() {
  const button = new EventTarget();
  const store = plannerStore(browserStorage(), 'mit', 'deadlines');
  const errors = [];
  const record = deletionUndo(store, button, previous => {
    const current = store.read();
    store.write(previous);
    record(current, previous);
  }, key => errors.push(key));
  return { button, store, errors, record, undo: () => button.dispatchEvent(new Event('click')) };
}

test('undo preserves task order, completion and reminders across reordered server keys', () => {
  const { button, store, record, undo } = undoFixture();
  const tasks = [{ id: 'a', completed: true, reminderLead: 3 }, { id: 'b', completed: false }];
  store.write([{ completed: false, id: 'b' }]);
  record(tasks, tasks.slice(1));
  assert.equal(button.hidden, false);
  undo();
  assert.deepEqual(store.read(), tasks);
  assert.equal(button.hidden, true);
  store.write([]);
  undo();
  assert.deepEqual(store.read(), []);
});

test('clearing a timetable can be undone, but a subsequent save cancels undo', () => {
  const { button, store, record, undo } = undoFixture();
  const courses = [{ id: 'a', location: 'A1' }, { id: 'b', location: 'B2' }];
  record(courses, []);
  undo();
  assert.deepEqual(store.read(), courses);
  record(courses, []);
  store.write([courses[1]]);
  record([], [courses[1]]);
  assert.equal(button.hidden, true);
  undo();
  assert.deepEqual(store.read(), [courses[1]]);
});

test('undo retries failed reads and refuses to overwrite another tab’s edits', () => {
  const { button, store, errors, record, undo } = undoFixture();
  const remaining = [{ id: 'a', title: 'draft' }];
  record([...remaining, { id: 'b' }], remaining);
  const read = store.read;
  store.read = () => { throw new Error('blocked'); };
  undo();
  assert.equal(button.hidden, false);
  store.read = read;
  store.write([{ id: 'a', title: 'changed' }]);
  undo();
  assert.deepEqual(errors, ['readFailed', 'changed']);
  assert.equal(button.hidden, true);
  assert.equal(store.read()[0].title, 'changed');
});

test('undo controls and notifications cover all interface languages', () => {
  for (const language of Object.keys(languages)) {
    for (const key of ['undo', 'done', 'readFailed', 'changed']) assert.ok(undoCopy[language][key]);
  }
});

function browserStorage() {
  const records = new Map();
  return { getItem: key => records.get(key) ?? null, setItem: (key, value) => records.set(key, String(value)) };
}

test('planner data persists across mounts and stays isolated by workspace and panel', () => {
  const storage = browserStorage();
  plannerStore(storage, 'mit', 'timetable').write([{ name: 'Linear algebra' }]);
  plannerStore(storage, 'mit', 'deadlines').write([{ title: 'Problem set' }]);
  plannerStore(storage, '', 'timetable').write([{ name: 'Personal course' }]);

  assert.deepEqual(plannerStore(storage, 'mit', 'timetable').read(), [{ name: 'Linear algebra' }]);
  assert.deepEqual(plannerStore(storage, 'mit', 'deadlines').read(), [{ title: 'Problem set' }]);
  assert.deepEqual(plannerStore(storage, '', 'timetable').read(), [{ name: 'Personal course' }]);
  assert.deepEqual(plannerStore(storage, 'oxford', 'timetable').read(), []);
});

test('new planner code can read data saved before import and reminders existed', () => {
  const storage = browserStorage();
  const oldTask = { id: 'task-1', title: 'Homework', dueDate: '2026-12-24', category: '作业', completed: false };
  storage.setItem('campus-agent:planner:v1:gdut:deadlines', JSON.stringify([oldTask]));
  assert.deepEqual(plannerStore(storage, 'gdut', 'deadlines').read(), [oldTask]);
});
