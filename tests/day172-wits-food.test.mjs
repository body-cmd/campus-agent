import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { WITS_FOOD_DATA_URL, mountWitsFoodCard, hasForbiddenFields } from '../static/gdut-food.js';

const load = id => JSON.parse(readFileSync(new URL(`../static/data/${id}-food.json`, import.meta.url), 'utf8'));
const data = load('wits');

test('University of the Witwatersrand distances match OSM coordinates, strictly increase, and forbid ratings/rankings/prices', () => {
  assert.equal(WITS_FOOD_DATA_URL, '/static/data/wits-food.json');
  assert.equal(data.school_id, 'wits');
  assert.equal(data.campus, '金山大学（Braamfontein 东校区 · Great Hall）');
  assert.equal(data.source, 'OpenStreetMap Overpass');
  assert.equal(data.license, 'ODbL');
  assert.equal(data.radius_m, 3000);
  assert.equal(data.uses_user_location, false);
  assert.deepEqual([data.origin_lat, data.origin_lon], [-26.1920468, 28.030375]);
  assert.match(data.distance_method, /Haversine/);
  assert.match(data.distance_method, /80/);
  assert.ok(data.items.length >= 20, `expected >= 20 items, got ${data.items.length}`);

  let previous = 0;
  const seenNames = new Set();
  const rad = degrees => degrees * Math.PI / 180;
  for (const item of data.items) {
    assert.equal(item.checked, data.checked);
    assert.ok(item.name && item.category && item.category_label);
    assert.ok(!/[\u200b\ufeff\u3000]/.test(item.name), `invisible/fullwidth space in name: ${JSON.stringify(item.name)}`);
    assert.ok(!/[£$¥€₹]\s*\d|\b\d+\s*(inr|zar|brl|kes|ksh|nzd|aud|chf|eur|gbp|cad|usd|yen)\b/i.test(item.name), `price text in name: ${item.name}`);
    assert.ok(!seenNames.has(item.name.toLowerCase()), `duplicate name within wits: ${item.name}`);
    seenNames.add(item.name.toLowerCase());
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
    assert.match(new URL(item.links[0].url).searchParams.get('query'), /Johannesburg South Africa$/);
    assert.match(new URL(item.links[1].url).searchParams.get('q'), /Johannesburg$/);
    assert.equal(new URL(item.links[2].url).searchParams.get('find_loc'), 'Johannesburg, South Africa');
    assert.equal(hasForbiddenFields(item), false);
  }
  assert.equal(hasForbiddenFields(data), false);
});

test('University of the Witwatersrand rejects foreign containers, datasets, and shared OSM URLs across all 98 other schools', async () => {
  for (const id of ['gdut', 'scut', 'sysu', 'gzhu', 'scau', 'gdufs', 'jnu', 'scnu', 'szu', 'sustech', 'zju', 'nju', 'whu', 'ustc', 'hust', 'fudan', 'sjtu', 'tongji', 'ecnu', 'pku', 'tsinghua', 'ruc', 'buaa', 'bnu', 'bit-cn', 'cau', 'xjtu', 'hit', 'nankai', 'tju', 'xmu', 'scu', 'sdu', 'jlu', 'lzu', 'cqu', 'dlut', 'nwpu', 'uestc', 'cuhk', 'hku', 'hkust', 'polyu', 'umacau', 'ntu-taiwan', 'nus', 'ntu-sg', 'oxford', 'cambridge', 'stanford', 'mit', 'harvard', 'caltech', 'columbia', 'cornell', 'princeton', 'yale', 'tokyo', 'kyoto-u', 'kaist', 'snu', 'yonsei', 'uchicago', 'berkeley', 'ucla', 'upenn', 'toronto', 'ubc', 'mcgill', 'uwaterloo', 'ucl', 'imperial', 'eth-zurich', 'melbourne', 'usyd', 'nyu', 'umich', 'edinburgh', 'brown', 'dartmouth', 'anu', 'lse', 'kcl', 'unsw', 'waseda', 'keio', 'tum', 'epfl', 'iit-bombay', 'sorbonne', 'tudelft', 'uba', 'uchile', 'um-my', 'unam', 'uoa-nz', 'uonbi', 'usp']) {
    const other = load(id);
    for (const item of data.items) {
      assert.ok(!other.items.some(x => x.osm_url === item.osm_url),
        `OSM URL overlap with ${id}: ${item.name} (${item.osm_url})`);
    }
    const foreign = { dataset: { schoolId: id }, hidden: true };
    assert.equal(await mountWitsFoodCard(foreign, { data }), null);
    assert.equal(foreign.hidden, true);
    const card = { dataset: { schoolId: 'wits' } };
    assert.equal(await mountWitsFoodCard(card, { data: other }), null);
    assert.match(card.textContent, /暂无已核验/);
  }
});

test('University of the Witwatersrand renders empty state and wires scoped campus-hub section cleanly', async () => {
  for (const options of [{ data: { ...data, items: [] } }, { fetchImpl: async () => ({ ok: false }) }]) {
    const card = { dataset: { schoolId: 'wits' }, hidden: true };
    await mountWitsFoodCard(card, options);
    assert.equal(card.hidden, false);
    assert.match(card.textContent, /暂无已核验的店铺/);
  }
  const html = readFileSync(new URL('../static/campus-hub.html', import.meta.url), 'utf8');
  const js = readFileSync(new URL('../static/campus-hub.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../static/campus-hub.css', import.meta.url), 'utf8');
  assert.match(html, /id="wits-food"[^>]*data-school-id="wits"/);
  assert.match(js, /if \(id === 'wits'\) mountWitsFoodCard\(\$\('wits-food'\)\);/);
  assert.match(css, /#wits-food \.gf-grid/);
});
