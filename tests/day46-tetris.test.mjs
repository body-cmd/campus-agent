import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const vendorDir = join(root, 'static/vendor/canvas-tetris');

test('Day 46 vendored canvas-tetris files and MIT LICENSE.md exist locally', () => {
  for (const rel of [
    'LICENSE.md',
    'README.md',
    'index.html',
    'style.css',
    'js/tetris.js',
    'js/controller.js',
    'js/render.js',
    'sound/pop.ogg',
  ]) {
    const file = join(vendorDir, rel);
    assert.ok(existsSync(file), `missing ${file}`);
    assert.ok(statSync(file).size > 0, `empty ${file}`);
  }
  const license = readFileSync(join(vendorDir, 'LICENSE.md'), 'utf8');
  assert.match(license, /MIT License/);
  assert.match(license, /Dionysis "dionyziz" Zindros/);
  for (const rel of ['js/tetris.js', 'js/controller.js', 'js/render.js']) {
    assert.doesNotMatch(readFileSync(join(vendorDir, rel), 'utf8'), /https?:\/\//i);
  }
});

test('Day 46 exposes /games/tetris from home fun row with HUD, pause, reduced-motion, and no new nav links', () => {
  const mainPy = readFileSync(join(root, 'app/main.py'), 'utf8');
  assert.match(mainPy, /@app\.get\("\/games\/tetris"/);

  const html = readFileSync(join(root, 'static/games-tetris.html'), 'utf8');
  assert.match(html, /\/static\/vendor\/canvas-tetris\/js\/tetris\.js/);
  assert.match(html, /id="tet-score"/);
  assert.match(html, /id="tet-level"/);
  assert.match(html, /id="tet-pause"/);
  assert.match(html, /prefers-reduced-motion:\s*reduce/);
  assert.doesNotMatch(html, /https?:\/\//i);

  const bento = readFileSync(join(root, 'static/bento.js'), 'utf8');
  assert.match(bento, /qa-fun-tetris/);
  assert.match(bento, /href:\s*'\/games\/tetris'/);

  const indexHtml = readFileSync(join(root, 'static/index.html'), 'utf8');
  assert.doesNotMatch(indexHtml, /masthead-actions[\s\S]*?\/games\/tetris/);
});
