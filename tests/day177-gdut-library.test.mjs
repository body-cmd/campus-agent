import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderLibrary } from '../static/gdut-library.js';

const read = name => JSON.parse(readFileSync(new URL('../static/data/gdut-' + name + '.json', import.meta.url)));
const data = read('library');
const resources = read('resources');
const notices = data.campuses.flatMap(c => c.exceptions);

test('five campus schedules match the verified resource', () => {
  const regular = resources.find(r => r.id === 'library-hours');
  assert.equal(new Set(data.campuses.map(c => c.name)).size, 5);
  for (const c of data.campuses) {
    assert.equal(c.source_url, regular.official_url);
    assert.equal(c.verified, regular.verified);
    assert.equal(c.next_review, regular.next_review);
    assert.deepEqual(c.regular_hours, regular.hours.filter(h => h.campuses.includes(c.name))
      .map(({days,start,end}) => ({days,start,end})));
  }
});
test('every archived exception identifies a dated library notice', () => {
  assert.equal(notices.length, 15);
  for (const e of notices) {
    assert.equal(resources.find(r => r.official_url === e.source_url)?.status, 'stale');
    assert.equal(e.published, e.source_url.endsWith('/1953.htm') ? '2026-01-21' : '2026-07-09');
    assert.ok(e.source_desc && e.hours);
  }
});
test('2026 exceptions never extend into the 2027 student vacations', () => {
  const vacations = read('calendar-2026-2027').semesters.flatMap(t => t.holidays).filter(h => h.end);
  assert.equal(vacations.length, 2);
  for (const {date_range:r,status} of notices) {
    assert.equal(status, 'stale');
    if (!r.start) {
      assert.match(r.period, /^2026 年/);
      assert.equal(r.end, null);
    } else {
      assert.deepEqual([r.start,r.end], ['2026-02-14','2026-02-23']);
      assert.ok(vacations.every(h => r.end < h.start));
    }
  }
});
test('no live availability service, and overdue schedules hide times', t => {
  assert.equal(data.seats_status, 'deferred');
  const createElement = tag => ({tag,children:[],append(...x){this.children.push(...x);},
    replaceChildren(...x){this.children=x;}});
  globalThis.document = { createElement };
  t.after(() => { delete globalThis.document; });
  const root = createElement('section');
  renderLibrary(root,data,'2026-12-27');
  assert.doesNotMatch(JSON.stringify(root), /实时|空位/);
  assert.match(JSON.stringify(root), /07:30/);
  renderLibrary(root,data,'2027-01-16');
  assert.doesNotMatch(JSON.stringify(root), /07:30/);
  assert.equal(root.children.at(-1).tag,'details');
});
