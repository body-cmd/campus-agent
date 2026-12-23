import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { filterAtlasSchools, listAtlasPlaces } from '../static/school-atlas-filter.js';

const sampleSchools = [
  { id: 'gdut', name: '广东工业大学', english_name: 'Guangdong University of Technology', region: '中国内地', area: { name: '广东' }, aliases: ['广工'] },
  { id: 'scut', name: '华南理工大学', english_name: 'South China University of Technology', region: '中国内地', area: { name: '广东' }, aliases: ['华工'] },
  { id: 'tsinghua', name: '清华大学', english_name: 'Tsinghua University', region: '中国内地', area: { name: '北京' }, aliases: ['清华'] },
  { id: 'mit', name: '麻省理工学院', english_name: 'Massachusetts Institute of Technology', region: '北美洲', area: { name: '美国' }, aliases: ['MIT'] },
];

test('Day 61 filterAtlasSchools matches Chinese and English substrings case-insensitively', () => {
  assert.deepEqual(
    filterAtlasSchools(sampleSchools, { query: '工业' }).map(s => s.id),
    ['gdut'],
  );
  assert.deepEqual(
    filterAtlasSchools(sampleSchools, { query: 'university of technology' }).map(s => s.id),
    ['gdut', 'scut'],
  );
  assert.deepEqual(
    filterAtlasSchools(sampleSchools, { query: 'TSINGHUA' }).map(s => s.id),
    ['tsinghua'],
  );
  assert.deepEqual(
    filterAtlasSchools(sampleSchools, { query: '广工' }).map(s => s.id),
    ['gdut'],
  );
});

test('Day 61 region/province filter and combined query+place work together cleanly', () => {
  assert.deepEqual(listAtlasPlaces(sampleSchools, '中国内地'), ['广东', '北京']);
  assert.deepEqual(
    filterAtlasSchools(sampleSchools, { place: '广东' }).map(s => s.id),
    ['gdut', 'scut'],
  );
  assert.deepEqual(
    filterAtlasSchools(sampleSchools, { region: '中国内地', place: '北京' }).map(s => s.id),
    ['tsinghua'],
  );
  // Combined query + province narrows results accurately.
  assert.deepEqual(
    filterAtlasSchools(sampleSchools, { query: '理工', place: '广东' }).map(s => s.id),
    ['scut'],
  );
  // Mismatched combination returns empty array.
  assert.deepEqual(
    filterAtlasSchools(sampleSchools, { query: '清华', place: '广东' }),
    [],
  );
});

test('Day 61 wires empty state message, clear-search button, and paper-ink CSS without new colors', () => {
  const js = readFileSync(new URL('../static/school-atlas.js', import.meta.url), 'utf8');
  assert.match(js, /filterAtlasSchools/);
  assert.match(js, /没有找到匹配的学校/);
  assert.match(js, /id = 'atlas-clear-search'/);
  assert.match(js, /清空搜索/);

  const css = readFileSync(new URL('../static/school-atlas.css', import.meta.url), 'utf8');
  const d61Css = css.slice(css.indexOf('/* Day 61'));
  assert.doesNotMatch(d61Css, /#a63224/i);
  assert.match(d61Css, /prefers-reduced-motion:reduce/);
});
