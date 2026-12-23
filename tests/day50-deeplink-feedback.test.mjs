import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  FEEDBACK_KEY,
  buildSchoolDeepLink,
  hashAnswerId,
  readFeedbackStore,
  recordAnswerFeedback,
  resolveDeepLinkSchool,
} from '../static/qa-share-feedback.js';

function memoryStorage() {
  const data = new Map();
  return {
    getItem(k) { return data.has(k) ? data.get(k) : null; },
    setItem(k, v) { data.set(k, String(v)); },
    removeItem(k) { data.delete(k); },
  };
}

test('Day 50 resolveDeepLinkSchool selects valid slugs and falls back to default for invalid slugs', () => {
  const schools = new Map([['gdut', {}], ['tsinghua', {}], ['mit', {}]]);
  assert.equal(resolveDeepLinkSchool('?school=tsinghua', schools), 'tsinghua');
  assert.equal(resolveDeepLinkSchool('?school=MIT', schools), 'mit');
  assert.equal(resolveDeepLinkSchool('?school=  gdut  ', schools), 'gdut');
  assert.equal(resolveDeepLinkSchool('?school=not-a-school', schools), '');
  assert.equal(resolveDeepLinkSchool('?school=', schools), '');
  assert.equal(resolveDeepLinkSchool('', schools), '');
  assert.equal(buildSchoolDeepLink('https://example.com', 'tsinghua'), 'https://example.com/?school=tsinghua');
  assert.equal(buildSchoolDeepLink('https://example.com/', ''), 'https://example.com/');
});

test('Day 50 localStorage answer feedback supports vote, change vote, toggle off, and counts', () => {
  const storage = memoryStorage();
  const id1 = hashAnswerId('q1', 'a1');
  const id2 = hashAnswerId('q2', 'a2');

  assert.deepEqual(readFeedbackStore(storage), { votes: {}, totals: { up: 0, down: 0 } });

  let s = recordAnswerFeedback(storage, id1, 'up');
  assert.equal(s.votes[id1], 'up');
  assert.deepEqual(s.totals, { up: 1, down: 0 });

  // Switching vote on the same answer moves count instead of double-counting.
  s = recordAnswerFeedback(storage, id1, 'down');
  assert.equal(s.votes[id1], 'down');
  assert.deepEqual(s.totals, { up: 0, down: 1 });

  // Voting on a second answer accumulates cleanly.
  s = recordAnswerFeedback(storage, id2, 'up');
  assert.deepEqual(s.totals, { up: 1, down: 1 });

  // Re-clicking active vote toggles it off.
  s = recordAnswerFeedback(storage, id1, 'down');
  assert.equal(s.votes[id1], undefined);
  assert.deepEqual(s.totals, { up: 1, down: 0 });

  // Stored strictly under FEEDBACK_KEY.
  assert.ok(storage.getItem(FEEDBACK_KEY));
});

test('Day 50 wires copy-link and feedback controls in index.html without new nav links or colors', () => {
  const html = readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="entry-copy-link"/);
  assert.match(html, /id="chat-copy-link"/);
  assert.match(html, /resolveDeepLinkSchool/);
  assert.match(html, /mountFeedbackBar/);

  const css = readFileSync(new URL('../static/ink-entry.css', import.meta.url), 'utf8');
  const d50Css = css.slice(css.indexOf('/* Day 50'));
  assert.doesNotMatch(d50Css, /#a63224/i);
  assert.match(d50Css, /prefers-reduced-motion:reduce/);
});
