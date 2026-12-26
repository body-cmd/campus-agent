import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { mountFoodShelf, resolveHubFood } from '../static/food-shelf.js';
import { buildLotPool, drawLot } from '../static/food-lot.js';

const read = file => readFileSync(new URL('../static/' + file, import.meta.url), 'utf8');
const food = id => JSON.parse(read('data/' + id + '-food.json'));
const legacy = { verified: false, pilot_schools: ['gdut'] };

test('hub hides the obsolete pilot notice only with matching nearby items', async t => {
  const node = () => ({
    classList: { add() {} }, setAttribute() {}, append() {},
    replaceChildren(...children) { this.children = children; },
  });
  globalThis.document = { createElement: node, createElementNS: node, getElementById: node };
  t.after(() => { delete globalThis.document; });
  let local = food('uct');
  t.mock.method(globalThis, 'fetch', async url => ({
    ok: true, json: async () => url.startsWith('/static/') ? local : legacy,
  }));
  const card = node();
  await mountFoodShelf(card, 'uct');
  assert.equal(card.hidden, true);
  assert.deepEqual(card.children, []);
  const count = readdirSync(new URL('../static/data/', import.meta.url)).filter(f => f.endsWith('-food.json')).length;
  for (local of [food('mit'), { school_id: 'uct', items: [] }, null]) {
    await mountFoodShelf(card, 'uct');
    assert.equal(card.hidden, false);
    assert.ok(card.children.at(-1).textContent.includes('覆盖 ' + count + ' 所'));
  }
});

test('nearby pools partition all items, keep custom separate and allow draws', () => {
  for (const id of ['uct', 'mit', 'oxford', 'harvard']) {
    const data = food(id);
    const { lot, shelf } = resolveHubFood(id, legacy, data);
    assert.equal(shelf, null);
    const pool = filter => buildLotPool(lot, ['自存'], filter);
    assert.equal(pool('all').length, data.items.length);
    assert.deepEqual(['canteen', 'off_campus', 'cafe'].flatMap(pool).map(x => x.osm_url).sort(),
      data.items.map(x => x.osm_url).sort());
    assert.equal(pool('cafe').length, data.items.filter(x => x.category === 'cafe').length);
    assert.equal(pool('custom').length, 1);
    assert.ok(drawLot(pool('all')));
  }
  const pilot = { verified: true, categories: {} };
  for (const id of ['gdut', 'tsinghua']) assert.equal(resolveHubFood(id, pilot, food(id)).lot, pilot);
});

test('one menu controls the same nine masthead links in front and chat states', () => {
  const header = read('index.html').match(/<header class="masthead">([\s\S]*?)<\/header>/)[1];
  assert.match(header, /id="nav-toggle" aria-controls="home-nav" aria-expanded="false"/);
  const nav = header.match(/id="home-nav"[^>]*>([\s\S]*?)<\/div>/)[1];
  assert.equal((header.match(/class="planner-link/g) || []).length, 9);
  assert.deepEqual([...nav.matchAll(/href="([^"]+)"/g)].map(m => m[1]),
    ['/', '/campus', '/life', '/learn', '/studio', '/planner', '/degree', '/books', 'https://github.com/body-cmd/campus-agent/issues/new']);
  assert.match(read('ink-entry.css'), /@media \(max-width: 820px\)[\s\S]*#nav-toggle\[aria-expanded="true"\] \+ #home-nav/);
});
