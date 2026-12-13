import assert from 'node:assert/strict';
import test from 'node:test';
import { plannerStore } from '../static/planner-store.js';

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
