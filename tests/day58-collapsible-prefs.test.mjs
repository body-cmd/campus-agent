import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  DEFAULT_UI_PREFS,
  UI_PREFS_KEY,
  readUiPrefs,
  setUiPref,
} from '../static/qa-prefs.js';

function memoryStorage() {
  const data = new Map();
  return {
    getItem(k) { return data.has(k) ? data.get(k) : null; },
    setItem(k, v) { data.set(k, String(v)); },
    removeItem(k) { data.delete(k); },
  };
}

test('Day 58 UI prefs default prompts collapsed, aux visible, and persist individual toggles', () => {
  assert.equal(DEFAULT_UI_PREFS.promptsOpen, false);
  assert.equal(DEFAULT_UI_PREFS.auxVisible, true);
  assert.equal(DEFAULT_UI_PREFS.historyOpen, true);
  assert.equal(DEFAULT_UI_PREFS.relatedOpen, true);
  assert.equal(DEFAULT_UI_PREFS.todayCampusOpen, true);
  assert.equal(DEFAULT_UI_PREFS.importantDatesOpen, true);

  const storage = memoryStorage();
  assert.deepEqual(readUiPrefs(storage), DEFAULT_UI_PREFS);

  setUiPref('promptsOpen', true, storage);
  setUiPref('historyOpen', false, storage);
  setUiPref('relatedOpen', false, storage);
  setUiPref('todayCampusOpen', false, storage);
  setUiPref('importantDatesOpen', false, storage);
  setUiPref('auxVisible', false, storage);

  const reloaded = readUiPrefs(storage);
  assert.equal(reloaded.promptsOpen, true);
  assert.equal(reloaded.historyOpen, false);
  assert.equal(reloaded.relatedOpen, false);
  assert.equal(reloaded.todayCampusOpen, false);
  assert.equal(reloaded.importantDatesOpen, false);
  assert.equal(reloaded.auxVisible, false);
  assert.ok(storage.getItem(UI_PREFS_KEY));

  // Corrupt JSON safely falls back to defaults.
  storage.setItem(UI_PREFS_KEY, '{broken');
  assert.deepEqual(readUiPrefs(storage), DEFAULT_UI_PREFS);
});

test('Day 58 places default prompts drawer outside #timeline so it cannot cover answers', () => {
  const html = readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  const timelineStart = html.indexOf('id="timeline"');
  const drawerStart = html.indexOf('id="prompts-drawer"');
  const suggestionsStart = html.indexOf('id="suggestions"');
  assert.ok(timelineStart > 0 && drawerStart > timelineStart && suggestionsStart > drawerStart);
  assert.match(html, /id="toggle-aux"/);
  assert.match(html, /id="prompts-toggle"/);
  assert.match(html, /id="prompts-drawer"/);
  assert.match(html, /class="suggestions" id="suggestions"[^>]*hidden/);

  // Ensure CSS keeps drawer in normal flex flow, supports aux-hidden master toggle, and reduced motion.
  const css = readFileSync(new URL('../static/ink-entry.css', import.meta.url), 'utf8');
  const d58Css = css.slice(css.indexOf('/* Day 58'));
  assert.doesNotMatch(d58Css, /position\s*:\s*(?:absolute|fixed)/i);
  assert.doesNotMatch(d58Css, /#a63224/i);
  assert.match(d58Css, /body\.aux-hidden/);
  assert.match(d58Css, /prefers-reduced-motion:reduce/);
});
