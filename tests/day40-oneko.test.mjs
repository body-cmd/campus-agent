import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const vendorDir = join(root, 'static/vendor/oneko');

test('Day 40 vendored oneko.js, oneko.gif, and MIT LICENSE are present locally', () => {
  for (const name of ['oneko.js', 'oneko.gif', 'LICENSE']) {
    const file = join(vendorDir, name);
    assert.ok(existsSync(file), `missing ${file}`);
    assert.ok(statSync(file).size > 0, `empty ${file}`);
  }
  const license = readFileSync(join(vendorDir, 'LICENSE'), 'utf8');
  assert.match(license, /Copyright © 2022 adryd/);
  assert.match(license, /Permission is hereby granted, free of charge/);

  const oneko = readFileSync(join(vendorDir, 'oneko.js'), 'utf8');
  assert.match(oneko, /prefers-reduced-motion:\s*reduce/);
  assert.match(oneko, /nekoEl\.style\.position\s*=\s*"fixed"/);
  assert.match(oneko, /nekoEl\.style\.pointerEvents\s*=\s*"none"/);
  // Zero runtime CDN fetches (ignore upstream repo URL comment on line 1).
  const codeWithoutComment = oneko.split('\n').slice(1).join('\n');
  assert.doesNotMatch(codeWithoutComment, /https?:\/\//i);
});

test('Day 40 mounts oneko-toggle.js across all static HTML entry pages with local vendored paths', () => {
  const htmlFiles = readdirSync(join(root, 'static')).filter(f => f.endsWith('.html')).sort();
  assert.ok(htmlFiles.length >= 13, `expected >=13 html files, got ${htmlFiles.length}`);
  for (const file of htmlFiles) {
    const html = readFileSync(join(root, 'static', file), 'utf8');
    const matches = html.match(/src="\/static\/oneko-toggle\.js"/g) || [];
    assert.equal(matches.length, 1, `${file} must include oneko-toggle.js once`);
    assert.match(html, /data-oneko-src="\/static\/vendor\/oneko\/oneko\.js"/, file);
    assert.match(html, /data-cat="\/static\/vendor\/oneko\/oneko\.gif"/, file);
    assert.doesNotMatch(html, /https?:\/\/[^"']*oneko/i, `${file} must not hotlink CDN oneko`);
  }
});

test('Day 40 oneko-toggle.js honors touch hide, reduced-motion, localStorage, and no vermilion/emoji', () => {
  const toggle = readFileSync(join(root, 'static/oneko-toggle.js'), 'utf8');
  assert.match(toggle, /prefers-reduced-motion:\s*reduce/);
  assert.match(toggle, /\(hover:\s*hover\)\s*and\s*\(pointer:\s*fine\)/);
  assert.match(toggle, /campus-agent:oneko/);
  assert.match(toggle, /localStorage/);
  assert.doesNotMatch(toggle, /#a63224/i);
  assert.doesNotMatch(toggle, /https?:\/\/(?!www\.w3\.org\/2000\/svg)/i);
});
