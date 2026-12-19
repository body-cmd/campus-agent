import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const expected = '`/campus/schools?lang=${encodeURIComponent(language)}`';

for (const page of ['index.html', 'campus.js', 'learn.js', 'life.js', 'planner.js']) {
  test(`${page} sends the current language when fetching /campus/schools`, () => {
    const source = readFileSync(new URL(`../static/${page}`, import.meta.url), 'utf8');
    assert.ok(source.includes(expected), 'missing ?lang= on the schools fetch');
    assert.ok(!/fetch\([^)]*'\/campus\/schools'/.test(source), 'bare /campus/schools fetch remains');
  });
}
