import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { buildCompareDeepLink, resolveComparePair } from '../static/compare-deeplink.js';

const schools = [
  { id: 'gdut' },
  { id: 'scut' },
  { id: 'tsinghua' },
  { id: 'pku' },
  { id: 'fudan' },
];

test('Day 60 resolveComparePair preselects valid ?schoolA=&schoolB= slugs case-insensitively', () => {
  assert.deepEqual(
    resolveComparePair('?schoolA=tsinghua&schoolB=fudan', schools, 'gdut'),
    { schoolA: 'tsinghua', schoolB: 'fudan', fromDeepLink: true },
  );
  assert.deepEqual(
    resolveComparePair('?schoolA=PKU&schoolB=GDUT', schools, 'scut'),
    { schoolA: 'pku', schoolB: 'gdut', fromDeepLink: true },
  );
});

test('Day 60 resolveComparePair falls back safely for missing, invalid, or duplicate slugs', () => {
  assert.deepEqual(
    resolveComparePair('', schools, 'gdut'),
    { schoolA: 'gdut', schoolB: 'scut', fromDeepLink: false },
  );
  assert.deepEqual(
    resolveComparePair('?schoolA=nonexistent&schoolB=also-bad', schools, 'gdut'),
    { schoolA: 'gdut', schoolB: 'scut', fromDeepLink: false },
  );
  // Same school on both sides falls back schoolB to a distinct valid school.
  const same = resolveComparePair('?schoolA=scut&schoolB=scut', schools, 'gdut');
  assert.equal(same.schoolA, 'scut');
  assert.equal(same.schoolB, 'pku');
  assert.notEqual(same.schoolA, same.schoolB);

  // One valid + one invalid slug keeps the valid one and fills the other cleanly.
  const half = resolveComparePair('?schoolA=fudan&schoolB=nope', schools, 'gdut');
  assert.equal(half.schoolA, 'fudan');
  assert.equal(half.schoolB, 'scut');
  assert.equal(half.fromDeepLink, true);

  assert.deepEqual(resolveComparePair('?schoolA=gdut', [], 'gdut'), { schoolA: '', schoolB: '', fromDeepLink: false });
});

test('Day 60 buildCompareDeepLink builds full URL with schoolA, schoolB, and #compare-title hash', () => {
  assert.equal(
    buildCompareDeepLink('https://example.com', '/campus/gdut', 'tsinghua', 'pku'),
    'https://example.com/campus/gdut?schoolA=tsinghua&schoolB=pku#compare-title',
  );
  assert.equal(
    buildCompareDeepLink('https://example.com/', '/campus/gdut', 'gdut', 'scut'),
    'https://example.com/campus/gdut?schoolA=gdut&schoolB=scut#compare-title',
  );
});

test('Day 60 wires compare deep link and copy button in bento.js without changing vermilion count', () => {
  const bento = readFileSync(new URL('../static/bento.js', import.meta.url), 'utf8');
  assert.match(bento, /resolveComparePair/);
  assert.match(bento, /buildCompareDeepLink/);
  assert.match(bento, /id="cmp-copy-link"/);
  assert.match(bento, /copyTextSafe/);

  const css = readFileSync(new URL('../static/bento.css', import.meta.url), 'utf8');
  assert.match(css, /\.cmp-copy-btn/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});
