import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const vendorDir = join(root, 'static/vendor/emoji-minesweeper');

test('Day 47 vendored emoji-minesweeper core files and MIT LICENSE exist without PWA/analytics/CDN', () => {
  for (const rel of ['LICENSE', 'README.md', 'game.js', 'index.html']) {
    const file = join(vendorDir, rel);
    assert.ok(existsSync(file), `missing ${file}`);
    assert.ok(statSync(file).size > 0, `empty ${file}`);
  }
  for (const stripped of ['sw.js', 'manifest.json', 'icon-192.png', 'twemoji.js']) {
    assert.ok(!existsSync(join(vendorDir, stripped)), `should strip ${stripped}`);
  }
  const license = readFileSync(join(vendorDir, 'LICENSE'), 'utf8');
  assert.match(license, /MIT License/);
  assert.match(license, /Mu-An Chiou/);

  const gameJs = readFileSync(join(vendorDir, 'game.js'), 'utf8');
  assert.doesNotMatch(gameJs, /https?:\/\//i);
});

test('Day 47 exposes /games/minesweeper from home fun row with reduced-motion and no new nav links', () => {
  const mainPy = readFileSync(join(root, 'app/main.py'), 'utf8');
  assert.match(mainPy, /@app\.get\("\/games\/minesweeper"/);

  const html = readFileSync(join(root, 'static/games-minesweeper.html'), 'utf8');
  assert.match(html, /\/static\/vendor\/emoji-minesweeper\/game\.js/);
  assert.match(html, /id="bombs-left"/);
  assert.match(html, /prefers-reduced-motion:\s*reduce/);
  assert.doesNotMatch(html, /google-analytics|serviceWorker|twemoji\.js|fonts\.googleapis/i);

  const bento = readFileSync(join(root, 'static/bento.js'), 'utf8');
  assert.match(bento, /qa-fun-minesweeper/);
  assert.match(bento, /href:\s*'\/games\/minesweeper'/);

  const indexHtml = readFileSync(join(root, 'static/index.html'), 'utf8');
  assert.doesNotMatch(indexHtml, /masthead-actions[\s\S]*?\/games\/minesweeper/);
});
