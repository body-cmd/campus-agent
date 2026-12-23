import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { CHANGELOG_ENTRIES, sortChangelogEntries } from '../static/changelog.js';

test('Day 57 changelog entries include Day 50-56, key milestones, and valid dates', () => {
  const days = new Set(CHANGELOG_ENTRIES.map(e => e.day));
  for (const d of [39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57]) {
    assert.ok(days.has(d), `missing Day ${d}`);
  }
  for (const entry of CHANGELOG_ENTRIES) {
    assert.match(entry.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(entry.title.length > 0);
    assert.ok(entry.summary.length > 0);
  }
});

test('Day 57 sortChangelogEntries orders strictly newest-first without mutating input', () => {
  const shuffled = [
    { day: 39, date: '2026-12-23' },
    { day: 56, date: '2026-12-24' },
    { day: 50, date: '2026-12-24' },
    { day: 49, date: '2026-12-24' },
  ];
  const snapshot = JSON.stringify(shuffled);
  const sorted = sortChangelogEntries(shuffled);
  assert.equal(JSON.stringify(shuffled), snapshot);
  assert.deepEqual(sorted.map(e => e.day), [56, 50, 49, 39]);

  const allSorted = sortChangelogEntries(CHANGELOG_ENTRIES);
  for (let i = 1; i < allSorted.length; i += 1) {
    assert.ok(
      allSorted[i - 1].date > allSorted[i].date ||
      (allSorted[i - 1].date === allSorted[i].date && allSorted[i - 1].day >= allSorted[i].day),
    );
  }
});

test('Day 57 wires /changelog route, footer link in index.html, paper-ink CSS, and reduced-motion guard', () => {
  const mainPy = readFileSync(new URL('../app/main.py', import.meta.url), 'utf8');
  assert.match(mainPy, /@app\.get\("\/changelog"/);

  const html = readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.match(html, /<footer class="site-footer"/);
  assert.match(html, /<a href="\/changelog" id="footer-changelog">更新日志<\/a>/);

  const css = readFileSync(new URL('../static/changelog.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /#a63224/i);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});
