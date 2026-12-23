import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const read = name => readFileSync(new URL(`../static/${name}`, import.meta.url), 'utf8');

test('Day 39 homepage puts multi-school Q&A front door at top and removes stale photo placeholder', () => {
  const html = read('index.html');
  assert.match(html, /<form class="choose qa-frontdoor" id="entry-form"/);
  assert.match(html, /id="choose-school"/);
  assert.match(html, /id="entry-question"/);
  assert.match(html, /id="entry-chips"/);
  assert.match(html, /id="entry-trust-badge" href="\/trust">100 校已核实数据<\/a>/);
  assert.match(html, /全部 100 校/);
  assert.match(html, /广工和华工哪个食堂更好吃？/);
  assert.match(html, /回答附官方来源 · 查不到明确标「未核实」/);
  assert.match(html, /mountBento\(choice, enter, \{ mode: 'home'/);
  assert.doesNotMatch(html, /水墨占位图/);
  assert.doesNotMatch(html, /暂无经核实校园照片/);
  assert.doesNotMatch(html, /campus-photos-home/);
});

test('Day 39 home bento renders exactly 4 supporting cards with verified metrics and no nav bloat', () => {
  const bento = read('bento.js');
  const homeStart = bento.indexOf('function mountHomeBento(');
  const homeEnd = bento.indexOf('export function mountBento(');
  assert.ok(homeStart > 0 && homeEnd > homeStart);
  const homeBlock = bento.slice(homeStart, homeEnd);

  assert.equal((homeBlock.match(/document\.createElement\('section'\)/g) || []).length, 4);
  for (const needle of [
    'qa-fun-compare', '99/100 校已核实引用',
    'qa-fun-passport', '100/100 张校园照片',
    'qa-fun-lot', '5 校 111 处 OSM 地点',
    'qa-fun-watch', '10 校 32 条官方播放器',
    'qa-trust-card', 'qa-compare-card', 'qa-schools-card',
  ]) {
    assert.ok(homeBlock.includes(needle), needle);
  }
  assert.doesNotMatch(homeBlock, /宿舍合买分摊/);

  const css = read('bento.css');
  const d39Css = css.slice(css.indexOf('/* Day 39'));
  assert.equal((d39Css.match(/#a63224/gi) || []).length, 1);
  assert.match(d39Css, /@media\(prefers-reduced-motion:reduce\)/);
  assert.doesNotMatch(d39Css, /emoji/i);
});
