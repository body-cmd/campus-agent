import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

test('Day 38 moment 1: passport stamp press uses 180ms pure transform/opacity with reduced-motion guard', () => {
  const css = readFileSync(new URL('../static/bento.css', import.meta.url), 'utf8');
  assert.match(css, /#board \.pp-opt,#board \.pp-download,\.pp-canvas\{transition:transform 180ms cubic-bezier\(\.22,1,\.36,1\),opacity 180ms ease\}/);
  assert.match(css, /transform:scale\(\.96\);opacity:\.88/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)\{\.passport-card,#board \.pp-opt,#board \.pp-download,\.pp-canvas\{transition:none;animation:none;transform:none\}\}/);
});

test('Day 38 moment 2: bento and hub card ink-fade entrance uses 240ms transform/opacity with reduced-motion guard', () => {
  const bentoCss = readFileSync(new URL('../static/bento.css', import.meta.url), 'utf8');
  assert.match(bentoCss, /#board>section\{animation:inkFadeIn 240ms ease-out both\}/);
  assert.match(bentoCss, /@keyframes inkFadeIn\{from\{opacity:\.01;transform:translateY\(8px\)\}to\{opacity:1;transform:translateY\(0\)\}\}/);
  assert.match(bentoCss, /@media\(prefers-reduced-motion:reduce\)\{#board>section,\.today-seal-card,\.timetable-today\{animation:none;opacity:1;transform:none\}\}/);

  const hubCss = readFileSync(new URL('../static/campus-hub.css', import.meta.url), 'utf8');
  assert.match(hubCss, /\.hub-grid > section \{[\s\S]*?animation: hubInkFadeIn 240ms ease-out both/);
  assert.match(hubCss, /@keyframes hubInkFadeIn \{[\s\S]*?opacity: \.01; transform: translateY\(8px\);[\s\S]*?opacity: 1; transform: translateY\(0\);/);
  assert.match(hubCss, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.hub-grid > section \{[\s\S]*?animation: none;[\s\S]*?opacity: 1;[\s\S]*?transform: none;/);
});

test('Day 38 keeps vermilion count strictly unchanged and zero layout props in keyframes', () => {
  const bentoCss = readFileSync(new URL('../static/bento.css', import.meta.url), 'utf8');
  // Existing 5 vermilion occurrences: #days current, #popular counter, today-seal mark, tt-row.is-next, morning-brief, cmp-verdict (6 total)
  assert.equal((bentoCss.match(/#a63224/gi) || []).length, 6);
  const kf = bentoCss.match(/@keyframes inkFadeIn\{[^}]*\{[^}]*\}[^}]*\{[^}]*\}\}/)?.[0] || '';
  assert.ok(kf);
  assert.doesNotMatch(kf, /\b(width|height|padding|margin|top|left|right|bottom)\s*:/);
});
