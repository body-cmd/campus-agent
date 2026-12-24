import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { mountScauFoodCard, hasForbiddenFields } from '../static/gdut-food.js';

const load = id => JSON.parse(readFileSync(new URL(`../static/data/${id}-food.json`, import.meta.url)));
const data = load('scau');

test('SCAU distances match OSM coordinates and strictly increase', () => {
  assert.equal(data.school_id, 'scau');
  assert.deepEqual([data.origin_lat, data.origin_lon], [23.1582, 113.3482]);
  assert.ok(data.items.length >= 20);
  let previous = 0;
  const rad = degrees => degrees * Math.PI / 180;
  for (const item of data.items) {
    const a = Math.sin(rad(item.lat - data.origin_lat) / 2) ** 2
      + Math.cos(rad(item.lat)) * Math.cos(rad(data.origin_lat))
      * Math.sin(rad(item.lon - data.origin_lon) / 2) ** 2;
    assert.equal(item.distance_m, Math.round(12742000 * Math.asin(Math.sqrt(a))));
    assert.ok(item.distance_m > previous && item.distance_m <= data.radius_m);
    previous = item.distance_m;
    assert.equal(item.walk_minutes, Math.round(previous / 80));
    assert.match(item.osm_url, /^https:\/\/www\.openstreetmap\.org\/(node|way|relation)\/\d+$/);
    assert.deepEqual(item.links.map(link => new URL(link.url).hostname),
      ['www.dianping.com', 'www.meituan.com', 'uri.amap.com']);
    assert.equal(hasForbiddenFields(item), false);
  }
  assert.equal(hasForbiddenFields(data), false);
});

test('SCAU rejects foreign containers, datasets and shared venues', async () => {
  for (const id of ['gdut', 'scut', 'sysu', 'gzhu']) {
    const other = load(id);
    for (const item of data.items) {
      assert.ok(!other.items.some(x => x.osm_url === item.osm_url || x.name === item.name));
    }
    const foreign = { dataset: { schoolId: id }, hidden: true };
    assert.equal(await mountScauFoodCard(foreign, { data }), null);
    assert.equal(foreign.hidden, true);
    const card = { dataset: { schoolId: 'scau' } };
    assert.equal(await mountScauFoodCard(card, { data: other }), null);
    assert.match(card.textContent, /暂无已核验/);
  }
});

test('SCAU displays an empty state for empty data and failed requests', async () => {
  for (const options of [{ data: { ...data, items: [] } }, { fetchImpl: async () => ({ ok: false }) }]) {
    const card = { dataset: { schoolId: 'scau' }, hidden: true };
    await mountScauFoodCard(card, options);
    assert.equal(card.hidden, false);
    assert.match(card.textContent, /暂无已核验的店铺/);
  }
});
