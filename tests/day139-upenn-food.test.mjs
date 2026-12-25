import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { UPENN_FOOD_DATA_URL, mountUPennFoodCard, hasForbiddenFields } from '../static/gdut-food.js';

const load = id => JSON.parse(readFileSync(new URL(`../static/data/${id}-food.json`, import.meta.url), 'utf8'));
const data = load('upenn');

test('UPenn distances match OSM coordinates, strictly increase, and forbid ratings/rankings/prices', () => {
  assert.equal(UPENN_FOOD_DATA_URL, '/static/data/upenn-food.json');
  assert.equal(data.school_id, 'upenn');
  assert.equal(data.campus, '宾夕法尼亚大学（大学城主校区 University City Campus）');
  assert.equal(data.source, 'OpenStreetMap Overpass');
  assert.equal(data.license, 'ODbL');
  assert.equal(data.radius_m, 3000);
  assert.equal(data.uses_user_location, false);
  assert.deepEqual([data.origin_lat, data.origin_lon], [39.951944, -75.193611]);
  assert.match(data.distance_method, /Haversine/);
  assert.match(data.distance_method, /80/);
  assert.ok(data.items.length >= 20, `expected >= 20 items, got ${data.items.length}`);

  let previous = 0;
  const seenNames = new Set();
  const rad = degrees => degrees * Math.PI / 180;
  for (const item of data.items) {
    assert.ok(item.name && item.category && item.category_label);
    assert.ok(!/[\u200b\ufeff\u3000]/.test(item.name), `invisible/fullwidth space in name: ${JSON.stringify(item.name)}`);
    assert.ok(!seenNames.has(item.name), `duplicate name within upenn: ${item.name}`);
    seenNames.add(item.name);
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
      ['www.google.com', 'www.tripadvisor.com', 'www.yelp.com']);
    assert.match(new URL(item.links[0].url).searchParams.get('query'), /Philadelphia PA$/);
    assert.match(new URL(item.links[1].url).searchParams.get('q'), /Philadelphia PA$/);
    assert.equal(new URL(item.links[2].url).searchParams.get('find_loc'), 'Philadelphia, PA');
    assert.equal(hasForbiddenFields(item), false);
  }
  assert.equal(hasForbiddenFields(data), false);
});

test('UPenn rejects foreign containers, datasets, and shared OSM URLs across all 65 other schools', async () => {
  for (const id of ['gdut', 'scut', 'sysu', 'gzhu', 'scau', 'gdufs', 'jnu', 'scnu', 'szu', 'sustech', 'zju', 'nju', 'whu', 'ustc', 'hust', 'fudan', 'sjtu', 'tongji', 'ecnu', 'pku', 'tsinghua', 'ruc', 'buaa', 'bnu', 'bit-cn', 'cau', 'xjtu', 'hit', 'nankai', 'tju', 'xmu', 'scu', 'sdu', 'jlu', 'lzu', 'cqu', 'dlut', 'nwpu', 'uestc', 'cuhk', 'hku', 'hkust', 'polyu', 'umacau', 'ntu-taiwan', 'nus', 'ntu-sg', 'oxford', 'cambridge', 'stanford', 'mit', 'harvard', 'caltech', 'columbia', 'cornell', 'princeton', 'yale', 'tokyo', 'kyoto-u', 'kaist', 'snu', 'yonsei', 'uchicago', 'berkeley', 'ucla']) {
    const other = load(id);
    for (const item of data.items) {
      assert.ok(!other.items.some(x => x.osm_url === item.osm_url),
        `OSM URL overlap with ${id}: ${item.name} (${item.osm_url})`);
    }
    const foreign = { dataset: { schoolId: id }, hidden: true };
    assert.equal(await mountUPennFoodCard(foreign, { data }), null);
    assert.equal(foreign.hidden, true);
    const card = { dataset: { schoolId: 'upenn' } };
    assert.equal(await mountUPennFoodCard(card, { data: other }), null);
    assert.match(card.textContent, /暂无已核验/);
  }
});

test('UPenn renders empty state and wires scoped campus-hub section cleanly', async () => {
  for (const options of [{ data: { ...data, items: [] } }, { fetchImpl: async () => ({ ok: false }) }]) {
    const card = { dataset: { schoolId: 'upenn' }, hidden: true };
    await mountUPennFoodCard(card, options);
    assert.equal(card.hidden, false);
    assert.match(card.textContent, /暂无已核验的店铺/);
  }
  const html = readFileSync(new URL('../static/campus-hub.html', import.meta.url), 'utf8');
  const js = readFileSync(new URL('../static/campus-hub.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../static/campus-hub.css', import.meta.url), 'utf8');
  assert.match(html, /id="upenn-food"[^>]*data-school-id="upenn"/);
  assert.match(js, /if \(id === 'upenn'\) mountUPennFoodCard\(\$\('upenn-food'\)\);/);
  assert.match(css, /#upenn-food \.gf-grid/);
});
