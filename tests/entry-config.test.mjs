import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { entry, entrySchool, visibleSchools } from '../static/entry-config.js';

test('GDUT University Town is the default even with an old private preference', () => {
  assert.equal(entry.defaultCampus, '大学城');
  assert.equal(entrySchool('mit', ''), 'gdut');
  assert.equal(entrySchool('', '?school='), '');
  assert.equal(entrySchool('', '?draft=abc'), '');
  assert.equal(entrySchool('', '?school=mit'), 'mit');
  const rows = ['mit', 'gdut', 'pku'].map(id => ({ id }));
  assert.deepEqual(visibleSchools(rows), [rows[1]]);
  assert.deepEqual(visibleSchools(rows, 'mit'), rows.slice(0, 2));
  assert.equal(rows.length, 3);
});

test('public navigation no longer offers the directory', () => {
  for (const file of ['index.html','planner.html','campus-hub.html','changelog.html','trust.html','watch.html','bento.js','today-desk.js']) {
    const source = readFileSync(new URL('../static/' + file, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /["'](?:\/schools|\/?#directory)["']/, file);
  }
});
