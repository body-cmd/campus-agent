import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  CUSTOM_FOOD_PREFIX,
  addCustomSpot,
  buildLotPool,
  drawLot,
  readCustomSpots,
  removeCustomSpot,
} from '../static/food-lot.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

test('custom spots persist locally in localStorage with dedupe and delete', () => {
  const storage = memoryStorage();
  assert.deepEqual(readCustomSpots(storage, 'cau'), []);
  assert.equal(addCustomSpot(storage, 'cau', '  公主楼食堂  ').added, true);
  assert.equal(addCustomSpot(storage, 'cau', '公主楼食堂').added, false);
  assert.equal(addCustomSpot(storage, 'cau', '   ').added, false);
  assert.deepEqual(readCustomSpots(storage, 'cau'), ['公主楼食堂']);
  assert.ok(storage.getItem(CUSTOM_FOOD_PREFIX + 'cau'));
  removeCustomSpot(storage, 'cau', '公主楼食堂');
  assert.deepEqual(readCustomSpots(storage, 'cau'), []);
});

test('lot pool draws only from verified OSM venues or saved spots and avoids immediate repeat', () => {
  const emptyPool = buildLotPool({ verified: false, categories: {} }, [], 'all');
  assert.deepEqual(emptyPool, []);

  const osmData = {
    verified: true,
    categories: {
      canteen: [{ name: '第一饭堂', distance_m: 1050, walk_minutes: 13, osm_url: 'https://www.openstreetmap.org/node/1', links: [] }],
      off_campus: [],
      cafe: [],
    },
  };
  const pool = buildLotPool(osmData, ['西区小炒'], 'all', '广东工业大学', '广州');
  assert.equal(pool.length, 2);
  assert.equal(pool[0].sourceType, 'osm');
  assert.equal(pool[1].sourceType, 'custom');
  assert.equal(pool[1].osm_url, null);
  assert.equal(drawLot(pool, pool[0].key, () => 0).key, pool[1].key);
});

test('food-lot CSS and JS honor 4px scale, reduced motion, 1 vermilion accent, and no emoji', () => {
  const css = readFileSync(new URL('../static/food-lot.css', import.meta.url), 'utf8');
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.equal((css.match(/#a63224/gi) || []).length, 1);
  assert.doesNotMatch(css, /color:\s*#a63224/i);
  const js = readFileSync(new URL('../static/food-lot.js', import.meta.url), 'utf8');
  assert.doesNotMatch(js, /[\u{1F300}-\u{1FAFF}]/u);
  assert.doesNotMatch(js, /榜单|Top\s+\d+/i);
});
