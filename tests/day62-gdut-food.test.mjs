import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { formatDistanceLabel, hasForbiddenFields, sortByDistanceAsc } from '../static/gdut-food.js';

const gdutData = JSON.parse(readFileSync(new URL('../static/data/gdut-food.json', import.meta.url), 'utf8'));

test('Day 62 static gdut-food.json is sorted by distance ascending with zero ratings or rankings', () => {
  assert.equal(gdutData.school_id, 'gdut');
  assert.equal(gdutData.ratings_included, false);
  assert.equal(gdutData.ranking_algorithm, null);
  assert.equal(gdutData.uses_user_location, false);
  assert.match(gdutData.distance_method, /直线距离/);
  assert.ok(gdutData.items.length >= 10);

  for (let i = 1; i < gdutData.items.length; i += 1) {
    assert.ok(
      gdutData.items[i].distance_m >= gdutData.items[i - 1].distance_m,
      `out of order at index ${i}: ${gdutData.items[i - 1].distance_m} -> ${gdutData.items[i].distance_m}`,
    );
  }

  for (const item of gdutData.items) {
    assert.equal(hasForbiddenFields(item), false, `forbidden field on ${item.name}`);
    assert.ok(item.name && item.category_label);
    assert.ok(Number.isFinite(item.distance_m) && item.distance_m > 0);
    assert.ok(Array.isArray(item.links) && item.links.length >= 2);
    for (const link of item.links) {
      assert.match(link.url, /^https:\/\//);
    }
    assert.match(item.osm_url, /^https:\/\/www\.openstreetmap\.org\//);
  }
});

test('Day 62 helpers sort ascending, format distance labels, and reject forbidden fields', () => {
  const sorted = sortByDistanceAsc([
    { name: 'B', distance_m: 1200 },
    { name: 'A', distance_m: 800 },
    { name: 'C', distance_m: 1000 },
  ]);
  assert.deepEqual(sorted.map(x => x.name), ['A', 'C', 'B']);
  assert.equal(formatDistanceLabel({ distance_m: 1013, walk_minutes: 13 }), '直线约 1013 米 · 步行约 13 分钟');
  assert.equal(hasForbiddenFields({ name: 'X', rating: 4.5 }), true);
  assert.equal(hasForbiddenFields({ name: 'X', rank: 1 }), true);
  assert.equal(hasForbiddenFields({ name: 'X', distance_m: 500 }), false);
});

test('Day 62 wires gdut-food entry on homepage with paper-ink CSS and reduced-motion guard', () => {
  const html = readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="gdut-food"/);
  assert.match(html, /mountGdutFoodCard/);

  const css = readFileSync(new URL('../static/ink-entry.css', import.meta.url), 'utf8');
  const d62Css = css.slice(css.indexOf('/* Day 62'));
  assert.doesNotMatch(d62Css, /#a63224/i);
  assert.match(d62Css, /prefers-reduced-motion:reduce/);
});
