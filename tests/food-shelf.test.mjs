import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { FOOD_CATEGORIES, MAX_VISIBLE_ROWS, pickRandomItem, safeHttpsUrl, visibleRows } from '../static/food-shelf.js';

const SAMPLE = [
  { name: '食堂A', distance_m: 120, walk_minutes: 2, osm_url: 'https://www.openstreetmap.org/node/1' },
  { name: '食堂B', distance_m: 260, walk_minutes: 3, osm_url: 'https://www.openstreetmap.org/node/2' },
  { name: '食堂C', distance_m: 410, walk_minutes: 5, osm_url: 'https://www.openstreetmap.org/node/3' },
  { name: '食堂D', distance_m: 580, walk_minutes: 7, osm_url: 'https://www.openstreetmap.org/node/4' },
  { name: '食堂E', distance_m: 720, walk_minutes: 9, osm_url: 'https://www.openstreetmap.org/node/5' },
  { name: '食堂F', distance_m: 960, walk_minutes: 12, osm_url: 'https://www.openstreetmap.org/node/6' },
];

test('food shelf exports 3 categories and caps visible rows at 5 sorted by distance', () => {
  assert.deepEqual(FOOD_CATEGORIES, ['canteen', 'off_campus', 'cafe']);
  assert.equal(MAX_VISIBLE_ROWS, 5);
  const rows = visibleRows([...SAMPLE].reverse());
  assert.equal(rows.length, 5);
  assert.deepEqual(rows.map(r => r.name), ['食堂A', '食堂B', '食堂C', '食堂D', '食堂E']);
});

test('random pick avoids immediate repeat and promotes out-of-slice pick into view', () => {
  const picked = pickRandomItem(SAMPLE, SAMPLE[0].osm_url, () => 0);
  assert.equal(picked.osm_url, SAMPLE[1].osm_url);
  const promoted = visibleRows(SAMPLE, SAMPLE[5].osm_url, 5);
  assert.equal(promoted.length, 5);
  assert.equal(promoted[0].osm_url, SAMPLE[5].osm_url);
});

test('safeHttpsUrl rejects non-https URLs and food-shelf CSS honors 44px chips and reduced motion', () => {
  assert.equal(safeHttpsUrl('https://www.openstreetmap.org/node/1'), 'https://www.openstreetmap.org/node/1');
  assert.equal(safeHttpsUrl('javascript:alert(1)'), null);
  assert.equal(safeHttpsUrl('http://example.com'), null);
  const css = readFileSync(new URL('../static/food-shelf.css', import.meta.url), 'utf8');
  assert.match(css, /\.fs-chip[\s\S]*?min-height:\s*44px/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.equal((css.match(/#a63224/gi) || []).length, 1);
  assert.doesNotMatch(css, /color:\s*#a63224/i);
  const js = readFileSync(new URL('../static/food-shelf.js', import.meta.url), 'utf8');
  assert.doesNotMatch(js, /榜单/);
  assert.doesNotMatch(js, /[\u{1F300}-\u{1FAFF}]/u);
  assert.match(js, /不采集用户定位/);
  assert.match(js, /data\.pilot_schools/);
});
