import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const vendorDir = join(root, 'static/vendor/xlegex');

test('Day 41 vendored xlegex dist/, sprites, audio, and MIT LICENSE exist locally with no external assets', () => {
  for (const rel of [
    'LICENSE',
    'index.html',
    'vite.svg',
    'assets/index.338b321b.css',
    'assets/index.b2b973cb.js',
    'audio/click.mp3',
    'audio/drop.mp3',
    'audio/lose.mp3',
    'audio/welcome.mp3',
    'audio/win.mp3',
  ]) {
    const file = join(vendorDir, rel);
    assert.ok(existsSync(file), `missing ${file}`);
    assert.ok(statSync(file).size > 0, `empty ${file}`);
  }
  const license = readFileSync(join(vendorDir, 'LICENSE'), 'utf8');
  assert.match(license, /MIT License/);
  assert.match(license, /Copyright \(c\) 2022 chenxch/);

  const html = readFileSync(join(vendorDir, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /hm\.baidu\.com/i);
  assert.doesNotMatch(html, /chenxch\.github\.io/i);
  assert.match(html, /\/static\/vendor\/xlegex\/assets\/index\.b2b973cb\.js/);
  assert.match(html, /\/static\/vendor\/xlegex\/assets\/index\.338b321b\.css/);
  assert.match(html, /prefers-reduced-motion:\s*reduce/);
  assert.match(html, /id="xlegex-shuffle"/);

  const js = readFileSync(join(vendorDir, 'assets/index.b2b973cb.js'), 'utf8');
  assert.doesNotMatch(js, /chenxch\.github\.io/i);
  assert.doesNotMatch(js, /"\.\/audio\//);
  assert.match(js, /\/static\/vendor\/xlegex\/audio\/click\.mp3/);

  const css = readFileSync(join(vendorDir, 'assets/index.338b321b.css'), 'utf8');
  assert.doesNotMatch(css, /fonts\.gstatic\.com/i);
});

test('Day 41 exposes /games/xlegex from the home fun row without adding top nav links', () => {
  const mainPy = readFileSync(join(root, 'app/main.py'), 'utf8');
  assert.match(mainPy, /@app\.get\("\/games\/xlegex"/);

  const bento = readFileSync(join(root, 'static/bento.js'), 'utf8');
  assert.match(bento, /qa-fun-xlegex/);
  assert.match(bento, /href:\s*'\/games\/xlegex'/);

  const indexHtml = readFileSync(join(root, 'static/index.html'), 'utf8');
  assert.doesNotMatch(indexHtml, /masthead-actions[\s\S]*?\/games\/xlegex/);
});
