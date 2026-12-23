import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  SYSU_FOOD_DATA_URL,
  hasForbiddenFields,
  mountNearbyFoodCard,
  mountSysuFoodCard,
} from '../static/gdut-food.js';

const gdutData = JSON.parse(readFileSync(new URL('../static/data/gdut-food.json', import.meta.url), 'utf8'));
const scutData = JSON.parse(readFileSync(new URL('../static/data/scut-food.json', import.meta.url), 'utf8'));
const sysuData = JSON.parse(readFileSync(new URL('../static/data/sysu-food.json', import.meta.url), 'utf8'));

test('Day 66 static sysu-food.json is sorted by distance ascending with external links and zero ratings or rankings', () => {
  assert.equal(SYSU_FOOD_DATA_URL, '/static/data/sysu-food.json');
  assert.equal(sysuData.school_id, 'sysu');
  assert.match(sysuData.campus, /中山大学.*南校园/);
  assert.equal(sysuData.ratings_included, false);
  assert.equal(sysuData.ranking_algorithm, null);
  assert.equal(sysuData.uses_user_location, false);
  assert.match(sysuData.distance_method, /直线距离/);
  assert.match(sysuData.distance_method, /Haversine/);
  assert.match(sysuData.distance_method, /23\.098278, 113\.292714/);
  assert.match(sysuData.distance_method, /80 米\/分钟/);
  assert.ok(sysuData.items.length >= 18);

  for (let i = 1; i < sysuData.items.length; i += 1) {
    assert.ok(
      sysuData.items[i].distance_m >= sysuData.items[i - 1].distance_m,
      `out of order at index ${i}: ${sysuData.items[i - 1].distance_m} -> ${sysuData.items[i].distance_m}`,
    );
  }

  for (const item of sysuData.items) {
    assert.equal(hasForbiddenFields(item), false, `forbidden field on ${item.name}`);
    assert.ok(item.name && item.category_label);
    assert.ok(Number.isFinite(item.distance_m) && item.distance_m > 0);
    assert.ok(Number.isFinite(item.walk_minutes) && item.walk_minutes > 0);
    assert.ok(Array.isArray(item.links) && item.links.length >= 2);
    for (const link of item.links) {
      assert.match(link.url, /^https:\/\//);
    }
    assert.match(item.osm_url, /^https:\/\/www\.openstreetmap\.org\//);
  }
});

test('Day 66 SYSU data is completely disjoint from GDUT and SCUT data and mount rejects school mismatch', async () => {
  assert.notEqual(sysuData.school_id, gdutData.school_id);
  assert.notEqual(sysuData.school_id, scutData.school_id);
  assert.notEqual(sysuData.origin_lat, gdutData.origin_lat);
  assert.notEqual(sysuData.origin_lat, scutData.origin_lat);

  const otherOsm = new Set([
    ...gdutData.items.map(item => item.osm_url),
    ...scutData.items.map(item => item.osm_url),
  ]);
  for (const item of sysuData.items) {
    assert.equal(otherOsm.has(item.osm_url), false, `overlapping OSM venue with GDUT/SCUT: ${item.name} (${item.osm_url})`);
  }

  const fakeContainer = { hidden: true, dataset: {}, replaceChildren() {} };
  for (const wrong of [gdutData, scutData]) {
    const mismatch = await mountSysuFoodCard(fakeContainer, { data: wrong });
    assert.equal(mismatch, null);
    assert.equal(fakeContainer.hidden, true);
    assert.equal(fakeContainer.dataset.schoolId, undefined);
  }

  const genericMismatch = await mountNearbyFoodCard(fakeContainer, {
    expectedSchoolId: 'sysu',
    data: scutData,
  });
  assert.equal(genericMismatch, null);
});

test('Day 66 wires sysu-food entry on homepage reusing Day 64 module with paper-ink CSS and reduced-motion guard', () => {
  const html = readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="sysu-food"/);
  assert.match(html, /id="scut-food"/);
  assert.match(html, /id="gdut-food"/);
  assert.match(html, /mountSysuFoodCard/);

  const css = readFileSync(new URL('../static/ink-entry.css', import.meta.url), 'utf8');
  const d66Css = css.slice(css.indexOf('/* Day 66'));
  assert.ok(css.includes('/* Day 66'));
  assert.doesNotMatch(d66Css, /#a63224/i);
  assert.match(d66Css, /body\.aux-hidden #sysu-food/);
  assert.match(d66Css, /prefers-reduced-motion:reduce/);
});
