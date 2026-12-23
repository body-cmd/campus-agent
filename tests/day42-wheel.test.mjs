import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const vendorDir = join(root, 'static/vendor/spin-wheel');

test('Day 42 vendored spin-wheel-iife.js and MIT LICENSE exist locally with no CDN URLs', () => {
  const jsFile = join(vendorDir, 'spin-wheel-iife.js');
  const licenseFile = join(vendorDir, 'LICENSE');
  assert.ok(existsSync(jsFile), 'missing spin-wheel-iife.js');
  assert.ok(existsSync(licenseFile), 'missing LICENSE');
  assert.ok(statSync(jsFile).size > 20000);

  const license = readFileSync(licenseFile, 'utf8');
  assert.match(license, /MIT License/);
  assert.match(license, /Copyright \(c\) 2020 CrazyTim/);

  const wheelSrc = readFileSync(jsFile, 'utf8');
  const withoutHeader = wheelSrc.replace(/^\/\*[\s\S]*?\*\//, '');
  assert.doesNotMatch(withoutHeader, /https?:\/\//i);
});

test('Day 42 wheel page uses local vendored bundle, paper-ink palette, reduced-motion, and no new nav links', () => {
  const mainPy = readFileSync(join(root, 'app/main.py'), 'utf8');
  assert.match(mainPy, /@app\.get\("\/games\/wheel"/);

  const html = readFileSync(join(root, 'static/games-wheel.html'), 'utf8');
  assert.match(html, /src="\/static\/vendor\/spin-wheel\/spin-wheel-iife\.js"/);
  assert.match(html, /娱乐，不作准/);
  assert.match(html, /prefers-reduced-motion:\s*reduce/);
  assert.equal((html.match(/#a63224/gi) || []).length, 1);
  assert.doesNotMatch(html, /https?:\/\//i);

  const bento = readFileSync(join(root, 'static/bento.js'), 'utf8');
  assert.match(bento, /qa-fun-wheel/);
  assert.match(bento, /href:\s*'\/games\/wheel'/);

  const indexHtml = readFileSync(join(root, 'static/index.html'), 'utf8');
  assert.doesNotMatch(indexHtml, /masthead-actions[\s\S]*?\/games\/wheel/);
});
