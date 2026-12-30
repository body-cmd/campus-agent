import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = name => readFileSync(new URL(`../static/${name}`, import.meta.url), 'utf8');

test('Day 25 bento preserves required IDs, single vermilion accents, and reduced-motion guard', () => {
  const bento = read('bento.js');
  const css = read('bento.css');
  for (const id of ['id="board"', 'id="days"', 'id="popular"', 'id="today-seal-body"', 'id="timetable-today-list"']) {
    assert.ok(bento.includes(id), id);
  }
  assert.ok(css.includes('aspect-ratio:3/4'));
  assert.ok(css.includes('prefers-reduced-motion:reduce'));
  assert.ok(css.includes('border-left:3px solid #a63224'));
});

test('Day 25 planner keeps 48px/30min week view, 44px mobile chips, and no password/cookie fields', () => {
  const timetable = read('timetable.js');
  const plannerCss = read('planner.css');
  const plannerHtml = read('planner.html');
  assert.ok(timetable.includes('pxPer30 = 48'));
  assert.ok(!timetable.includes('/planner/parse-schedule'));
  assert.ok(plannerCss.includes('min-height: 44px'));
  assert.ok(plannerCss.includes('prefers-reduced-motion: reduce'));
  const navLinks = plannerHtml.match(/<nav[\s\S]*?<\/nav>/)[0].match(/<a /g).length;
  assert.equal(navLinks, 9);
  assert.ok(!/教务.*密码.*<input|<input[^>]*name=["'](?:sso|cookie)/i.test(timetable));
});
