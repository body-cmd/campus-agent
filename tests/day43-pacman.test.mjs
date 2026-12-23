import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const vendorDir = join(root, 'static/vendor/pacman');

test('Day 43 vendored pacman assets, font, audio, and MIT LICENSE exist locally with no hijack or trackers', () => {
  for (const rel of [
    'LICENSE',
    'die.mp3',
    'eat.mp3',
    'favicon.png',
    'index.html',
    'static/font/PressStart2P.ttf',
    'static/script/game.js',
    'static/script/index.js',
    'static/style/index.css',
  ]) {
    const file = join(vendorDir, rel);
    assert.ok(existsSync(file), `missing ${file}`);
    assert.ok(statSync(file).size > 0, `empty ${file}`);
  }
  const license = readFileSync(join(vendorDir, 'LICENSE'), 'utf8');
  assert.match(license, /The MIT License \(MIT\)/);
  assert.match(license, /Copyright \(c\) 2016 Haole Zheng/);

  const vendoredHtml = readFileSync(join(vendorDir, 'index.html'), 'utf8');
  assert.doesNotMatch(vendoredHtml, /location\.href\s*=/);
  assert.doesNotMatch(vendoredHtml, /passer-by\.com/);
  assert.doesNotMatch(vendoredHtml, /stat\.js|buttons\.github\.io/);

  const js = readFileSync(join(vendorDir, 'static/script/index.js'), 'utf8');
  assert.match(js, /\/static\/vendor\/pacman\/eat\.mp3/);
  assert.match(js, /\/static\/vendor\/pacman\/die\.mp3/);
  assert.match(js, /\/static\/vendor\/pacman\/static\/font\/PressStart2P\.ttf/);
});

test('Day 43 exposes /games/pacman from the home fun row with controls, reduced-motion, and no new nav links', () => {
  const mainPy = readFileSync(join(root, 'app/main.py'), 'utf8');
  assert.match(mainPy, /@app\.get\("\/games\/pacman"/);

  const html = readFileSync(join(root, 'static/games-pacman.html'), 'utf8');
  assert.match(html, /id="canvas"/);
  assert.match(html, /\/static\/vendor\/pacman\/static\/script\/game\.js/);
  assert.match(html, /\/static\/vendor\/pacman\/static\/script\/index\.js/);
  assert.match(html, /prefers-reduced-motion:\s*reduce/);
  assert.doesNotMatch(html, /https?:\/\//i);

  const bento = readFileSync(join(root, 'static/bento.js'), 'utf8');
  assert.match(bento, /qa-fun-pacman/);
  assert.match(bento, /href:\s*'\/games\/pacman'/);

  const indexHtml = readFileSync(join(root, 'static/index.html'), 'utf8');
  assert.doesNotMatch(indexHtml, /masthead-actions[\s\S]*?\/games\/pacman/);
});
