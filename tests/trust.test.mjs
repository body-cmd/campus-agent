import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = name => readFileSync(new URL(`../static/${name}`, import.meta.url), 'utf8');

test('trust page is reachable from the home page, directory and school pages', () => {
  for (const page of ['index.html', 'schools.html', 'campus-hub.html']) {
    assert.ok(read(page).includes('href="/trust"'), page);
  }
});

test('trust page copy has the same structure in Chinese and English', () => {
  const source = read('trust.js');
  const zh = source.slice(source.indexOf('  zh: {'), source.indexOf('  en: {'));
  const en = source.slice(source.indexOf('  en: {'), source.indexOf('const t = copy'));
  const keys = text => [...text.matchAll(/^    (\w+):/gm)].map(match => match[1]);
  assert.deepEqual(keys(zh), keys(en));
  const rules = text => text.slice(text.indexOf('rules: ['), text.indexOf('eval: {')).split('\n').filter(line => line.startsWith("      '")).length;
  assert.equal(rules(zh), rules(en));
  assert.ok(rules(zh) >= 6);
});

test('trust page renders data with textContent and opens source links safely', () => {
  const source = read('trust.js');
  assert.ok(!/innerHTML/.test(source));
  assert.ok(source.includes("rel: 'noopener'"));
});
