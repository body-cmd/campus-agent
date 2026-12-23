import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const vendorDir = join(root, 'static/vendor/lunar-javascript');

test('Day 48 vendored lunar.js and MIT LICENSE exist locally with zero external URLs', () => {
  for (const rel of ['LICENSE', 'README.md', 'lunar.js']) {
    const file = join(vendorDir, rel);
    assert.ok(existsSync(file), `missing ${file}`);
    assert.ok(statSync(file).size > 0, `empty ${file}`);
  }
  const license = readFileSync(join(vendorDir, 'LICENSE'), 'utf8');
  assert.match(license, /MIT License/);
  assert.match(license, /Copyright \(c\) 2018 6tail/);

  const lunarJs = readFileSync(join(vendorDir, 'lunar.js'), 'utf8');
  assert.ok(lunarJs.length > 400000);
  assert.doesNotMatch(lunarJs, /https?:\/\//i);
});

test('Day 48 exposes /games/lunar from home fun row with paper-ink card, disclaimer, and no new nav links', () => {
  const mainPy = readFileSync(join(root, 'app/main.py'), 'utf8');
  assert.match(mainPy, /@app\.get\("\/games\/lunar"/);

  const html = readFileSync(join(root, 'static/games-lunar.html'), 'utf8');
  assert.match(html, /\/static\/vendor\/lunar-javascript\/lunar\.js/);
  assert.match(html, /娱乐，不作准/);
  assert.match(html, /id="yi-list"/);
  assert.match(html, /id="ji-list"/);
  assert.match(html, /id="lot-draw"/);
  assert.equal((html.match(/#a63224/gi) || []).length, 1);
  assert.match(html, /prefers-reduced-motion:\s*reduce/);
  assert.doesNotMatch(html, /https?:\/\//i);

  const bento = readFileSync(join(root, 'static/bento.js'), 'utf8');
  assert.match(bento, /qa-fun-lunar/);
  assert.match(bento, /href:\s*'\/games\/lunar'/);

  const indexHtml = readFileSync(join(root, 'static/index.html'), 'utf8');
  assert.doesNotMatch(indexHtml, /masthead-actions[\s\S]*?\/games\/lunar/);
});
