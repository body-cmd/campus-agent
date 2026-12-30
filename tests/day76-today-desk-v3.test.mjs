import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  ACTIVE_SCHOOL_STORAGE_KEY,
  NEARBY_FOOD_CONFIG,
  getNearbyFoodConfig,
  readActiveSchool,
  resolveDeskSchool,
  writeActiveSchool,
} from '../static/today-desk.js';
import { FAVORITES_STORAGE_KEY, getFavoriteSchools, readFavorites } from '../static/school-favorites.js';

function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k),
    dump: () => Object.fromEntries(map.entries()),
  };
}

test('Day 76 resolveDeskSchool uses Day 65 favorites, persists active school, and survives empty favorites', () => {
  const allSchools = [
    { id: 'gdut', name: '广东工业大学' },
    { id: 'scut', name: '华南理工大学' },
    { id: 'sysu', name: '中山大学' },
    { id: 'gzhu', name: '广州大学' },
    { id: 'tsinghua', name: '清华大学' },
  ];

  // Empty favorites -> does not throw, falls back cleanly
  const emptyStorage = makeStorage();
  assert.deepEqual(readFavorites(emptyStorage), []);
  assert.equal(resolveDeskSchool([], readActiveSchool(emptyStorage), null), null);
  assert.deepEqual(resolveDeskSchool([], readActiveSchool(emptyStorage), allSchools[0]), allSchools[0]);

  // Saved favorites with persisted active school
  const storage = makeStorage({
    [FAVORITES_STORAGE_KEY]: JSON.stringify(['gdut', 'scut', 'tsinghua']),
  });
  const favs = getFavoriteSchools(allSchools, readFavorites(storage));
  assert.deepEqual(favs.map(s => s.id), ['gdut', 'scut', 'tsinghua']);

  // Persist switching to scut and simulate reload
  assert.equal(writeActiveSchool(storage, 'scut'), 'scut');
  const reloaded = makeStorage(storage.dump());
  assert.equal(readActiveSchool(reloaded), 'scut');
  assert.equal(resolveDeskSchool(favs, readActiveSchool(reloaded), allSchools[0])?.id, 'scut');

  // If persisted school is no longer favorited, fall back to fallback-in-favorites or first favorite
  const narrowedFavs = getFavoriteSchools(allSchools, ['gdut', 'tsinghua']);
  assert.equal(resolveDeskSchool(narrowedFavs, 'scut', allSchools[0])?.id, 'gdut');
  assert.equal(resolveDeskSchool(narrowedFavs, 'scut', allSchools[4])?.id, 'tsinghua');

  // Clearing active school removes storage key safely
  assert.equal(writeActiveSchool(reloaded, ''), null);
  assert.equal(readActiveSchool(reloaded), null);
});

test('Day 76 NEARBY_FOOD_CONFIG covers exactly the 4 verified Guangzhou schools and isolates missing schools', () => {
  assert.deepEqual(Object.keys(NEARBY_FOOD_CONFIG).sort(), ['gdut', 'gzhu', 'scut', 'sysu']);
  for (const sid of ['gdut', 'scut', 'sysu', 'gzhu']) {
    const cfg = getNearbyFoodConfig(sid);
    assert.ok(cfg, `expected config for ${sid}`);
    assert.equal(cfg.url, `/static/data/${sid}-food.json`);
    const data = JSON.parse(readFileSync(new URL(`../static/data/${sid}-food.json`, import.meta.url), 'utf8'));
    assert.equal(data.school_id, sid);
    assert.ok(Array.isArray(data.items) && data.items.length >= 19);
  }

  // Schools without nearby food data return null cleanly
  for (const missing of ['tsinghua', 'pku', 'fudan', '', null, 'toString']) {
    assert.equal(getNearbyFoodConfig(missing), null);
  }
});

test('Day 76 wires switcher, weather+food updates, empty-school hint, personal data isolation, and paper-ink CSS', () => {
  const js = readFileSync(new URL('../static/today-desk.js', import.meta.url), 'utf8');
  assert.match(js, /ACTIVE_SCHOOL_STORAGE_KEY/);
  assert.match(js, /today-desk-switcher/);
  assert.match(js, /today-desk-food/);
  assert.match(js, /该校暂无附近吃什么数据/);
  assert.doesNotMatch(js, /还没有收藏的学校/);
  assert.match(js, /readFavorites/);
  assert.match(js, /mountNearbyFoodCard/);
  assert.match(js, /myToken !== weatherToken/);
  assert.match(js, /myToken !== foodToken/);

  const html = readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.match(html, /mountTodayDesk\(byId\('today-desk'\)/);
  assert.match(html, /schools:\s*\[\.\.\.schools\.values\(\)\]/);

  const css = readFileSync(new URL('../static/ink-entry.css', import.meta.url), 'utf8');
  const d76Css = css.slice(css.indexOf('/* Day 76'));
  assert.ok(css.includes('/* Day 76'));
  assert.doesNotMatch(d76Css, /#a63224/i);
  assert.match(d76Css, /prefers-reduced-motion:reduce/);
});
