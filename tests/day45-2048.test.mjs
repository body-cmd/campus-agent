import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const vendorDir = join(root, 'static/vendor/2048');

test('Day 45 vendored 2048 JS, CSS, local fonts, and MIT LICENSE exist with zero CDN URLs', () => {
  for (const rel of [
    'LICENSE.txt',
    'favicon.ico',
    'index.html',
    'style/main.css',
    'style/fonts/clear-sans.css',
    'style/fonts/ClearSans-Regular-webfont.woff',
    'style/fonts/ClearSans-Bold-webfont.woff',
    'style/fonts/ClearSans-Light-webfont.woff',
    'js/bind_polyfill.js',
    'js/classlist_polyfill.js',
    'js/animframe_polyfill.js',
    'js/keyboard_input_manager.js',
    'js/html_actuator.js',
    'js/grid.js',
    'js/tile.js',
    'js/local_storage_manager.js',
    'js/game_manager.js',
    'js/application.js',
  ]) {
    const file = join(vendorDir, rel);
    assert.ok(existsSync(file), `missing ${file}`);
    assert.ok(statSync(file).size > 0, `empty ${file}`);
  }
  const license = readFileSync(join(vendorDir, 'LICENSE.txt'), 'utf8');
  assert.match(license, /The MIT License \(MIT\)/);
  assert.match(license, /Copyright \(c\) 2014 Gabriele Cirulli/);

  const css = readFileSync(join(vendorDir, 'style/fonts/clear-sans.css'), 'utf8');
  assert.doesNotMatch(css, /\.eot|\.svg/);
  assert.match(css, /ClearSans-Regular-webfont\.woff/);
});

test('Day 45 exposes /games/2048 from home fun row with reduced-motion and no new nav links', () => {
  const mainPy = readFileSync(join(root, 'app/main.py'), 'utf8');
  assert.match(mainPy, /@app\.get\("\/games\/2048"/);

  const html = readFileSync(join(root, 'static/games-2048.html'), 'utf8');
  assert.match(html, /\/static\/vendor\/2048\/js\/game_manager\.js/);
  assert.match(html, /\/static\/vendor\/2048\/style\/main\.css/);
  assert.match(html, /prefers-reduced-motion:\s*reduce/);
  assert.doesNotMatch(html, /https?:\/\//i);

  const bento = readFileSync(join(root, 'static/bento.js'), 'utf8');
  assert.match(bento, /qa-fun-2048/);
  assert.match(bento, /href:\s*'\/games\/2048'/);

  const indexHtml = readFileSync(join(root, 'static/index.html'), 'utf8');
  assert.doesNotMatch(indexHtml, /masthead-actions[\s\S]*?\/games\/2048/);
});
