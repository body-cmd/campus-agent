import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  FAVORITES_STORAGE_KEY,
  addFavorite,
  getFavoriteSchools,
  isFavorite,
  readFavorites,
  removeFavorite,
  toggleFavorite,
  writeFavorites,
} from '../static/school-favorites.js';

function makeStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
    dump: () => Object.fromEntries(store.entries()),
  };
}

test('Day 65 favorites storage toggles, persists, deduplicates, and handles corrupt data', () => {
  const storage = makeStorage();
  assert.deepEqual(readFavorites(storage), []);
  assert.equal(isFavorite(storage, 'gdut'), false);

  const first = toggleFavorite(storage, 'gdut');
  assert.equal(first.favorited, true);
  assert.deepEqual(first.ids, ['gdut']);
  assert.equal(isFavorite(storage, 'GDUT'), true);

  // Duplicate add does not duplicate
  assert.deepEqual(addFavorite(storage, 'gdut'), ['gdut']);
  assert.deepEqual(addFavorite(storage, '  GDUT '), ['gdut']);

  const second = toggleFavorite(storage, 'scut');
  assert.equal(second.favorited, true);
  assert.deepEqual(second.ids, ['gdut', 'scut']);

  // Simulated refresh via new read on same storage backing
  const reloaded = makeStorage(storage.dump());
  assert.deepEqual(readFavorites(reloaded), ['gdut', 'scut']);

  // Toggle off
  const unfav = toggleFavorite(reloaded, 'gdut');
  assert.equal(unfav.favorited, false);
  assert.deepEqual(unfav.ids, ['scut']);
  assert.equal(isFavorite(reloaded, 'gdut'), false);

  // Remove non-existent id is safe no-op
  assert.deepEqual(removeFavorite(reloaded, 'unknown'), ['scut']);

  // Corrupted JSON and duplicates recover safely
  const bad = makeStorage({ [FAVORITES_STORAGE_KEY]: '{not-json' });
  assert.deepEqual(readFavorites(bad), []);
  assert.deepEqual(writeFavorites(bad, ['pku', 'PKU', '', 'tsinghua', 'pku']), ['pku', 'tsinghua']);
  assert.deepEqual(readFavorites(bad), ['pku', 'tsinghua']);
});

test('Day 65 getFavoriteSchools resolves known schools in saved order without duplicates', () => {
  const schools = [
    { id: 'gdut', name: '广东工业大学' },
    { id: 'scut', name: '华南理工大学' },
    { id: 'sysu', name: '中山大学' },
  ];
  const resolved = getFavoriteSchools(schools, ['scut', 'missing', 'SCUT', 'gdut']);
  assert.deepEqual(resolved.map(s => s.id), ['scut', 'gdut']);
});

test('Day 65 wires favorites UI on /schools and /campus/{id} with paper-ink CSS and no vermilion', () => {
  const schoolsHtml = readFileSync(new URL('../static/schools.html', import.meta.url), 'utf8');
  assert.match(schoolsHtml, /id="my-schools"/);

  const atlasJs = readFileSync(new URL('../static/school-atlas.js', import.meta.url), 'utf8');
  assert.match(atlasJs, /还没有收藏的学校/);
  assert.match(atlasJs, /school-favorites\.js/);
  assert.match(atlasJs, /toggleFavorite/);

  const hubHtml = readFileSync(new URL('../static/campus-hub.html', import.meta.url), 'utf8');
  assert.match(hubHtml, /id="hub-fav-btn"/);

  const hubJs = readFileSync(new URL('../static/campus-hub.js', import.meta.url), 'utf8');
  assert.match(hubJs, /school-favorites\.js/);
  assert.match(hubJs, /toggleFavorite/);

  const css = readFileSync(new URL('../static/school-atlas.css', import.meta.url), 'utf8');
  const d65Css = css.slice(css.indexOf('/* Day 65'));
  assert.ok(css.includes('/* Day 65'));
  assert.doesNotMatch(d65Css, /#a63224/i);
  assert.match(d65Css, /prefers-reduced-motion:reduce/);
});
