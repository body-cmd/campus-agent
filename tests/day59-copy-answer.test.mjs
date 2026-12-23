import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  extractAnswerPlainText,
  mountCopyAnswerButton,
} from '../static/qa-share-feedback.js';

function makeFakeElement(tag) {
  const listeners = new Map();
  const attrs = new Map();
  const classes = new Set();
  return {
    tagName: tag.toUpperCase(),
    type: '',
    className: '',
    textContent: '',
    dataset: {},
    classList: {
      toggle(cls, force) {
        const add = force === undefined ? !classes.has(cls) : Boolean(force);
        if (add) classes.add(cls);
        else classes.delete(cls);
      },
      remove(...cls) { for (const c of cls) classes.delete(c); },
      contains(cls) { return classes.has(cls); },
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k); },
    removeAttribute(k) { attrs.delete(k); },
    addEventListener(type, fn) { listeners.set(type, fn); },
    async click() {
      const fn = listeners.get('click');
      if (fn) await fn();
    },
  };
}

function makeFakeBar() {
  const children = [];
  const note = { className: 'fb-note' };
  children.push(note);
  return {
    children,
    querySelector(sel) { return sel === '.fb-note' ? note : null; },
    insertBefore(el, ref) {
      const idx = children.indexOf(ref);
      if (idx >= 0) children.splice(idx, 0, el);
      else children.push(el);
    },
    append(el) { children.push(el); },
  };
}

test('Day 59 extractAnswerPlainText prefers rendered message-body plain text over raw markdown', () => {
  const fakeItem = {
    querySelector(sel) {
      if (sel === '.message-body') return { innerText: '图书馆 07:30–22:30 开放。' };
      return null;
    },
  };
  assert.equal(extractAnswerPlainText(fakeItem, '**图书馆** 07:30–22:30 开放。'), '图书馆 07:30–22:30 开放。');
  assert.equal(extractAnswerPlainText(null, '  备用文本  '), '备用文本');
});

test('Day 59 mountCopyAnswerButton writes plain text via clipboard mock and shows 已复制 / failure feedback', async () => {
  const copied = [];
  const doc = { createElement: makeFakeElement };
  const bar = makeFakeBar();
  const navOk = { clipboard: { async writeText(text) { copied.push(text); } } };

  const btn = mountCopyAnswerButton(bar, '模拟回答正文', {
    language: 'zh-CN',
    document: doc,
    navigator: navOk,
    answerItem: { querySelector: () => ({ innerText: '纯文本回答正文' }) },
  });

  assert.equal(btn.textContent, '复制');
  assert.equal(btn.className, 'copy-answer-btn');
  assert.equal(bar.children[0], btn);
  assert.equal(bar.children[1].className, 'fb-note');

  await btn.click();
  assert.deepEqual(copied, ['纯文本回答正文']);
  assert.equal(btn.textContent, '已复制');
  assert.equal(btn.dataset.copyState, 'copied');
  assert.equal(btn.classList.contains('is-copied'), true);

  // Failure path: must show clear message, never fail silently.
  const barFail = makeFakeBar();
  const navFail = { clipboard: { async writeText() { throw new Error('denied'); } } };
  const btnFail = mountCopyAnswerButton(barFail, '回答内容', {
    language: 'zh-CN',
    document: doc,
    navigator: navFail,
  });
  await btnFail.click();
  assert.equal(btnFail.textContent, '复制失败，请手动复制');
  assert.equal(btnFail.dataset.copyState, 'failed');
  assert.equal(btnFail.classList.contains('is-failed'), true);
  assert.ok(btnFail.getAttribute('title'));
});

test('Day 59 wires copy button beside feedback and share without new colors or touching existing flows', () => {
  const html = readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.match(html, /mountFeedbackBar/);
  assert.match(html, /mountShareButton/);
  assert.match(html, /mountCopyAnswerButton/);

  const css = readFileSync(new URL('../static/ink-entry.css', import.meta.url), 'utf8');
  const d59Css = css.slice(css.indexOf('/* Day 59'));
  assert.doesNotMatch(d59Css, /#a63224/i);
  assert.match(d59Css, /prefers-reduced-motion:reduce/);
});
