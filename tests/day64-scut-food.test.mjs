import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  SCUT_FOOD_DATA_URL,
  hasForbiddenFields,
  mountNearbyFoodCard,
  mountScutFoodCard,
} from '../static/gdut-food.js';

const gdutData = JSON.parse(readFileSync(new URL('../static/data/gdut-food.json', import.meta.url), 'utf8'));
const scutData = JSON.parse(readFileSync(new URL('../static/data/scut-food.json', import.meta.url), 'utf8'));

test('Day 64 static scut-food.json is sorted by distance ascending with external links and zero ratings or rankings', () => {
  assert.equal(SCUT_FOOD_DATA_URL, '/static/data/scut-food.json');
  assert.equal(scutData.school_id, 'scut');
  assert.match(scutData.campus, /华南理工大学.*五山/);
  assert.equal(scutData.ratings_included, false);
  assert.equal(scutData.ranking_algorithm, null);
  assert.equal(scutData.uses_user_location, false);
  assert.match(scutData.distance_method, /直线距离/);
  assert.match(scutData.distance_method, /Haversine/);
  assert.match(scutData.distance_method, /23\.1513, 113\.3446/);
  assert.match(scutData.distance_method, /80 米\/分钟/);
  assert.ok(scutData.items.length >= 15);

  for (let i = 1; i < scutData.items.length; i += 1) {
    assert.ok(
      scutData.items[i].distance_m >= scutData.items[i - 1].distance_m,
      `out of order at index ${i}: ${scutData.items[i - 1].distance_m} -> ${scutData.items[i].distance_m}`,
    );
  }

  for (const item of scutData.items) {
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

test('Day 64 SCUT data is completely disjoint from GDUT data and mount rejects school mismatch', async () => {
  assert.notEqual(scutData.school_id, gdutData.school_id);
  assert.notEqual(scutData.origin_lat, gdutData.origin_lat);
  assert.notEqual(scutData.origin_lon, gdutData.origin_lon);

  const gdutOsm = new Set(gdutData.items.map(item => item.osm_url));
  for (const item of scutData.items) {
    assert.equal(gdutOsm.has(item.osm_url), false, `overlapping OSM venue with GDUT: ${item.name} (${item.osm_url})`);
  }

  const fakeContainer = { hidden: true, dataset: {}, replaceChildren() {} };
  const mismatch = await mountScutFoodCard(fakeContainer, { data: gdutData });
  assert.equal(mismatch, null);
  assert.equal(fakeContainer.hidden, true);
  assert.equal(fakeContainer.dataset.schoolId, undefined);

  const genericMismatch = await mountNearbyFoodCard(fakeContainer, {
    expectedSchoolId: 'scut',
    data: gdutData,
  });
  assert.equal(genericMismatch, null);
});

test('Day 64 wires scut-food entry on homepage reusing Day 62 module with paper-ink CSS and reduced-motion guard', () => {
  const html = readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="scut-food"/);
  assert.match(html, /id="gdut-food"/);
  assert.match(html, /mountScutFoodCard/);
  assert.match(html, /mountGdutFoodCard/);

  const css = readFileSync(new URL('../static/ink-entry.css', import.meta.url), 'utf8');
  const d64Css = css.slice(css.indexOf('/* Day 64'));
  assert.ok(css.includes('/* Day 64'));
  assert.doesNotMatch(d64Css, /#a63224/i);
  assert.match(d64Css, /body\.aux-hidden #scut-food/);
  assert.match(d64Css, /prefers-reduced-motion:reduce/);
});
