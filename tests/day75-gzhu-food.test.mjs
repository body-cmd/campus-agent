import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  GZHU_FOOD_DATA_URL,
  hasForbiddenFields,
  mountGzhuFoodCard,
  mountNearbyFoodCard,
} from '../static/gdut-food.js';

const gdutData = JSON.parse(readFileSync(new URL('../static/data/gdut-food.json', import.meta.url), 'utf8'));
const scutData = JSON.parse(readFileSync(new URL('../static/data/scut-food.json', import.meta.url), 'utf8'));
const sysuData = JSON.parse(readFileSync(new URL('../static/data/sysu-food.json', import.meta.url), 'utf8'));
const gzhuData = JSON.parse(readFileSync(new URL('../static/data/gzhu-food.json', import.meta.url), 'utf8'));

test('Day 75 static gzhu-food.json is sorted by distance ascending with external links and zero ratings or rankings', () => {
  assert.equal(GZHU_FOOD_DATA_URL, '/static/data/gzhu-food.json');
  assert.equal(gzhuData.school_id, 'gzhu');
  assert.match(gzhuData.campus, /广州大学.*大学城/);
  assert.equal(gzhuData.ratings_included, false);
  assert.equal(gzhuData.ranking_algorithm, null);
  assert.equal(gzhuData.uses_user_location, false);
  assert.equal(gzhuData.radius_m, 2100);
  assert.match(gzhuData.distance_method, /直线距离/);
  assert.match(gzhuData.distance_method, /Haversine/);
  assert.match(gzhuData.distance_method, /23\.0388, 113\.3692/);
  assert.match(gzhuData.distance_method, /80 米\/分钟/);
  assert.equal(gzhuData.items.length, 19);

  for (let i = 1; i < gzhuData.items.length; i += 1) {
    assert.ok(
      gzhuData.items[i].distance_m >= gzhuData.items[i - 1].distance_m,
      `out of order at index ${i}: ${gzhuData.items[i - 1].distance_m} -> ${gzhuData.items[i].distance_m}`,
    );
  }

  for (const item of gzhuData.items) {
    assert.equal(hasForbiddenFields(item), false, `forbidden field on ${item.name}`);
    assert.ok(item.name && item.category_label);
    assert.ok(Number.isFinite(item.distance_m) && item.distance_m > 0 && item.distance_m <= gzhuData.radius_m);
    assert.ok(Number.isFinite(item.walk_minutes) && item.walk_minutes > 0);
    assert.ok(Array.isArray(item.links) && item.links.length === 3);
    const labels = item.links.map(link => link.label);
    assert.deepEqual(labels, ['大众点评', '美团', '高德']);
    for (const link of item.links) {
      assert.match(link.url, /^https:\/\//);
    }
    assert.match(item.osm_url, /^https:\/\/www\.openstreetmap\.org\//);
  }
});

test('Day 75 GZHU data is completely disjoint from GDUT, SCUT, and SYSU data and mount guards mismatch or empty data', async () => {
  for (const other of [gdutData, scutData, sysuData]) {
    assert.notEqual(gzhuData.school_id, other.school_id);
    assert.notEqual(gzhuData.origin_lat, other.origin_lat);
  }

  const otherOsm = new Set([
    ...gdutData.items.map(item => item.osm_url),
    ...scutData.items.map(item => item.osm_url),
    ...sysuData.items.map(item => item.osm_url),
  ]);
  for (const item of gzhuData.items) {
    assert.equal(otherOsm.has(item.osm_url), false, `overlapping OSM venue with GDUT/SCUT/SYSU: ${item.name} (${item.osm_url})`);
  }

  const fakeContainer = { hidden: true, dataset: {}, replaceChildren() {} };
  for (const wrong of [gdutData, scutData, sysuData]) {
    const mismatch = await mountGzhuFoodCard(fakeContainer, { data: wrong });
    assert.equal(mismatch, null);
    assert.equal(fakeContainer.hidden, true);
    assert.equal(fakeContainer.dataset.schoolId, undefined);
  }

  const emptyResult = await mountGzhuFoodCard(fakeContainer, { data: { ...gzhuData, items: [] } });
  assert.equal(emptyResult, null);
  assert.equal(fakeContainer.hidden, true);

  const fetchFail = await mountGzhuFoodCard(fakeContainer, {
    fetchImpl: async () => ({ ok: false, json: async () => ({}) }),
  });
  assert.equal(fetchFail, null);
  assert.equal(fakeContainer.hidden, true);

  const genericMismatch = await mountNearbyFoodCard(fakeContainer, {
    expectedSchoolId: 'gzhu',
    data: gdutData,
  });
  assert.equal(genericMismatch, null);
});

test('Day 75 wires gzhu-food entry on homepage reusing Day 64 module with paper-ink CSS and reduced-motion guard', () => {
  const html = readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="gzhu-food"/);
  assert.match(html, /id="sysu-food"/);
  assert.match(html, /id="scut-food"/);
  assert.match(html, /id="gdut-food"/);
  assert.match(html, /mountGzhuFoodCard/);

  const css = readFileSync(new URL('../static/ink-entry.css', import.meta.url), 'utf8');
  const d75Css = css.slice(css.indexOf('/* Day 75'));
  assert.ok(css.includes('/* Day 75'));
  assert.doesNotMatch(d75Css, /#a63224/i);
  assert.match(d75Css, /body\.aux-hidden #gzhu-food/);
  assert.match(d75Css, /prefers-reduced-motion:reduce/);
});
