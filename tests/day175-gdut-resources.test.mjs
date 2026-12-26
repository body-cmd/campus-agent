import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resourceRows } from '../static/gdut-resources.js';

const data = JSON.parse(readFileSync(new URL('../static/data/gdut-resources.json', import.meta.url)));
const rows = resourceRows(data, '2026-12-27');
test('official inventory has dated reviews, priorities and unique IDs', () => {
  assert.equal(new Set(data.map(r => r.id)).size, data.length);
  for (const r of data) {
    assert.match(r.official_url, /^https:\/\/[\w.-]+\.gdut\.edu\.cn\//);
    assert.ok(Date.parse(r.verified) < Date.parse(r.next_review));
    assert.ok(['verified','link-only','stale','deferred'].includes(r.status));
    assert.ok(r.category && ['P0','P1','P2','暂缓'].includes(r.priority));
  }
});
test('verified entries record successful retrieval and specific evidence', () => {
  for (const r of data.filter(r => r.status === 'verified')) {
    assert.equal(r.http_status, 200);
    assert.ok(r.source_desc.trim() && r.notes.trim());
  }
  assert.match(rows.find(r => r.id === 'library-hours').details.join(' '), /番禺.*09:30–21:00/);
});
test('expired notices are labelled and due reviews hide operational details', () => {
  const bus = rows.find(r => r.id === 'shuttle');
  assert.match(bus.details[0], /2021.*非当前班次/);
  for (const r of rows.filter(r => r.status === 'stale')) assert.equal(r.label, '已过期');
  const due = resourceRows(data, '2027-01-03').find(r => r.id === 'library-hours');
  assert.equal(due.label, '待复核');
  assert.deepEqual(due.details, []);
});
test('deferred resources stay off the page and link-only rows omit details', () => {
  for (const id of ['menu', 'seats', 'personal-exam']) {
    assert.equal(data.find(r => r.id === id).status, 'deferred');
    assert.ok(!rows.some(r => r.id === id));
  }
  for (const r of rows.filter(r => r.status === 'link-only')) assert.deepEqual(r.details, []);
});
