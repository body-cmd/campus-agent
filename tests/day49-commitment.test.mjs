import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const vendorDir = join(root, 'static/vendor/commitment');

test('Day 49 vendored commitment wordlist and MIT LICENSE exist locally', () => {
  for (const rel of ['LICENSE', 'README.markdown', 'commit_messages.txt']) {
    const file = join(vendorDir, rel);
    assert.ok(existsSync(file), `missing ${file}`);
    assert.ok(statSync(file).size > 0, `empty ${file}`);
  }
  const license = readFileSync(join(vendorDir, 'LICENSE'), 'utf8');
  assert.match(license, /MIT License/);
  assert.match(license, /Nick Gerakines/);

  const words = readFileSync(join(vendorDir, 'commit_messages.txt'), 'utf8').split(/\r?\n/).filter(Boolean);
  assert.ok(words.length >= 500, `expected >=500 commit messages, got ${words.length}`);
});

test('Day 49 exposes /games/commitment from home fun row with reduced-motion and no new nav links', () => {
  const mainPy = readFileSync(join(root, 'app/main.py'), 'utf8');
  assert.match(mainPy, /@app\.get\("\/games\/commitment"/);

  const html = readFileSync(join(root, 'static/games-commitment.html'), 'utf8');
  assert.match(html, /\/static\/games-commitment\.js/);
  assert.match(html, /娱乐，不作准/);
  assert.match(html, /id="cmt-spin"/);
  assert.match(html, /id="commit-output"/);
  assert.equal((html.match(/#a63224/gi) || []).length, 1);
  assert.match(html, /prefers-reduced-motion:\s*reduce/);
  assert.doesNotMatch(html, /https?:\/\//i);

  const js = readFileSync(join(root, 'static/games-commitment.js'), 'utf8');
  assert.match(js, /\/static\/vendor\/commitment\/commit_messages\.txt/);
  assert.match(js, /prefers-reduced-motion:\s*reduce/);

  const bento = readFileSync(join(root, 'static/bento.js'), 'utf8');
  assert.match(bento, /qa-fun-commitment/);
  assert.match(bento, /href:\s*'\/games\/commitment'/);

  const indexHtml = readFileSync(join(root, 'static/index.html'), 'utf8');
  assert.doesNotMatch(indexHtml, /masthead-actions[\s\S]*?\/games\/commitment/);
});
