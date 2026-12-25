import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { NTU_SG_FOOD_DATA_URL, mountNtuSgFoodCard, hasForbiddenFields } from '../static/gdut-food.js';

const load = id => JSON.parse(readFileSync(new URL(`../static/data/${id}-food.json`, import.meta.url), 'utf8'));
const data = load('ntu-sg');

test('NTU Singapore distances match OSM coordinates, strictly increase, and forbid ratings/rankings/prices', () => {
  assert.equal(NTU_SG_FOOD_DATA_URL, '/static/data/ntu-sg-food.json');
  assert.equal(data.school_id, 'ntu-sg');
  assert.equal(data.campus, '南洋理工大学（裕廊西校区）');
  assert.equal(data.source, 'OpenStreetMap Overpass');
  assert.equal(data.license, 'ODbL');
  assert.equal(data.radius_m, 3000);
  assert.equal(data.uses_user_location, false);
  assert.deepEqual([data.origin_lat, data.origin_lon], [1.345833, 103.68]);
  assert.match(data.distance_method, /Haversine/);
  assert.match(data.distance_method, /80/);
  assert.ok(data.items.length >= 20, `expected >= 20 items, got ${data.items.length}`);

  let previous = 0;
  const seenNames = new Set();
  const rad = degrees => degrees * Math.PI / 180;
  for (const item of data.items) {
    assert.ok(item.name && item.category && item.category_label);
    assert.ok(!seenNames.has(item.name), `duplicate name within ntu-sg: ${item.name}`);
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
      ['sg.openrice.com', 'www.google.com', 'uri.amap.com']);
    assert.match(item.links[0].url, /\/zh\/singapore\/restaurants\?what=/);
    assert.match(new URL(item.links[1].url).searchParams.get('query'), /新加坡$/);
    assert.equal(new URL(item.links[2].url).searchParams.get('city'), '新加坡');
    assert.equal(hasForbiddenFields(item), false);
  }
  assert.equal(hasForbiddenFields(data), false);
});

test('NTU Singapore rejects foreign containers, datasets, and shared OSM URLs across all 46 other schools', async () => {
  for (const id of ['gdut', 'scut', 'sysu', 'gzhu', 'scau', 'gdufs', 'jnu', 'scnu', 'szu', 'sustech', 'zju', 'nju', 'whu', 'ustc', 'hust', 'fudan', 'sjtu', 'tongji', 'ecnu', 'pku', 'tsinghua', 'ruc', 'buaa', 'bnu', 'bit-cn', 'cau', 'xjtu', 'hit', 'nankai', 'tju', 'xmu', 'scu', 'sdu', 'jlu', 'lzu', 'cqu', 'dlut', 'nwpu', 'uestc', 'cuhk', 'hku', 'hkust', 'polyu', 'umacau', 'ntu-taiwan', 'nus']) {
    const other = load(id);
    for (const item of data.items) {
      assert.ok(!other.items.some(x => x.osm_url === item.osm_url),
        `OSM URL overlap with ${id}: ${item.name} (${item.osm_url})`);
    }
    const foreign = { dataset: { schoolId: id }, hidden: true };
    assert.equal(await mountNtuSgFoodCard(foreign, { data }), null);
    assert.equal(foreign.hidden, true);
    const card = { dataset: { schoolId: 'ntu-sg' } };
    assert.equal(await mountNtuSgFoodCard(card, { data: other }), null);
    assert.match(card.textContent, /暂无已核验/);
  }
});

test('NTU Singapore renders empty state and wires scoped campus-hub section cleanly', async () => {
  for (const options of [{ data: { ...data, items: [] } }, { fetchImpl: async () => ({ ok: false }) }]) {
    const card = { dataset: { schoolId: 'ntu-sg' }, hidden: true };
    await mountNtuSgFoodCard(card, options);
    assert.equal(card.hidden, false);
    assert.match(card.textContent, /暂无已核验的店铺/);
  }
  const html = readFileSync(new URL('../static/campus-hub.html', import.meta.url), 'utf8');
  const js = readFileSync(new URL('../static/campus-hub.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../static/campus-hub.css', import.meta.url), 'utf8');
  assert.match(html, /id="ntu-sg-food"[^>]*data-school-id="ntu-sg"/);
  assert.match(js, /if \(id === 'ntu-sg'\) mountNtuSgFoodCard\(\$\('ntu-sg-food'\)\);/);
  assert.match(css, /#ntu-sg-food \.gf-grid/);
});
