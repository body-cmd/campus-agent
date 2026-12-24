import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { SZU_FOOD_DATA_URL, mountSzuFoodCard, hasForbiddenFields } from '../static/gdut-food.js';

const load = id => JSON.parse(readFileSync(new URL(`../static/data/${id}-food.json`, import.meta.url), 'utf8'));
const data = load('szu');

test('SZU distances match OSM coordinates, strictly increase, and forbid ratings/rankings/prices', () => {
  assert.equal(SZU_FOOD_DATA_URL, '/static/data/szu-food.json');
  assert.equal(data.school_id, 'szu');
  assert.equal(data.campus, '深圳大学（沧海校区）');
  assert.equal(data.source, 'OpenStreetMap Overpass');
  assert.equal(data.license, 'ODbL');
  assert.equal(data.radius_m, 3000);
  assert.equal(data.uses_user_location, false);
  assert.deepEqual([data.origin_lat, data.origin_lon], [22.539256, 113.933684]);
  assert.match(data.distance_method, /Haversine/);
  assert.match(data.distance_method, /80/);
  assert.ok(data.items.length >= 20, `expected >= 20 items, got ${data.items.length}`);

  let previous = 0;
  const rad = degrees => degrees * Math.PI / 180;
  for (const item of data.items) {
    assert.ok(item.name && item.category && item.category_label);
    const a = Math.sin(rad(item.lat - data.origin_lat) / 2) ** 2
      + Math.cos(rad(item.lat)) * Math.cos(rad(data.origin_lat))
      * Math.sin(rad(item.lon - data.origin_lon) / 2) ** 2;
    assert.equal(item.distance_m, Math.round(12742000 * Math.asin(Math.sqrt(a))));
    assert.ok(item.distance_m > previous && item.distance_m <= data.radius_m,
      `distance not strictly ascending for ${item.name}: ${item.distance_m} vs ${previous}`);
    previous = item.distance_m;
    assert.equal(item.walk_minutes, Math.round(previous / 80));
    assert.match(item.osm_url, /^https:\/\/www\.openstreetmap\.org\/(node|way|relation)\/\d+$/);
    assert.deepEqual(item.links.map(link => new URL(link.url).hostname),
      ['www.dianping.com', 'www.meituan.com', 'uri.amap.com']);
    assert.match(item.links[0].url, /\/keyword\/7\//);
    assert.equal(new URL(item.links[2].url).searchParams.get('city'), '深圳');
    assert.equal(hasForbiddenFields(item), false);
  }
  assert.equal(hasForbiddenFields(data), false);
});

test('SZU rejects foreign containers, datasets, and shared venues across all other schools', async () => {
  for (const id of ['gdut', 'scut', 'sysu', 'gzhu', 'scau', 'gdufs', 'jnu', 'scnu']) {
    const other = load(id);
    for (const item of data.items) {
      assert.ok(!other.items.some(x => x.osm_url === item.osm_url || x.name === item.name),
        `venue overlap with ${id}: ${item.name} (${item.osm_url})`);
    }
    const foreign = { dataset: { schoolId: id }, hidden: true };
    assert.equal(await mountSzuFoodCard(foreign, { data }), null);
    assert.equal(foreign.hidden, true);
    const card = { dataset: { schoolId: 'szu' } };
    assert.equal(await mountSzuFoodCard(card, { data: other }), null);
    assert.match(card.textContent, /暂无已核验/);
  }
});

test('SZU renders empty state and wires scoped campus-hub section cleanly', async () => {
  for (const options of [{ data: { ...data, items: [] } }, { fetchImpl: async () => ({ ok: false }) }]) {
    const card = { dataset: { schoolId: 'szu' }, hidden: true };
    await mountSzuFoodCard(card, options);
    assert.equal(card.hidden, false);
    assert.match(card.textContent, /暂无已核验的店铺/);
  }
  const html = readFileSync(new URL('../static/campus-hub.html', import.meta.url), 'utf8');
  const js = readFileSync(new URL('../static/campus-hub.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../static/campus-hub.css', import.meta.url), 'utf8');
  assert.match(html, /id="szu-food"[^>]*data-school-id="szu"/);
  assert.match(js, /if \(id === 'szu'\) mountSzuFoodCard\(\$\('szu-food'\)\);/);
  assert.match(css, /#szu-food \.gf-grid/);
});
