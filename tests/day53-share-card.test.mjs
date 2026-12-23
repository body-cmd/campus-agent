import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  MAX_QUESTION_CHARS,
  MAX_SUMMARY_CHARS,
  SHARE_CARD_HEIGHT,
  SHARE_CARD_WIDTH,
  buildShareCardData,
  downloadShareCard,
  renderShareCardCanvas,
  sanitizeFilenamePart,
  truncateText,
} from '../static/qa-share-card.js';

test('Day 53 buildShareCardData keeps school name, question, answer summary and dated filename', () => {
  const card = buildShareCardData({
    schoolName: '广东工业大学',
    question: '图书馆开放时间是几点？',
    answer: '大学城校区图书馆 07:30–22:30 开放。',
    date: '2026-12-24',
    language: 'zh-CN',
  });
  assert.equal(card.schoolLabel, '广东工业大学');
  assert.equal(card.question, '图书馆开放时间是几点？');
  assert.equal(card.summary, '大学城校区图书馆 07:30–22:30 开放。');
  assert.equal(card.date, '2026-12-24');
  assert.equal(card.truncated, false);
  assert.equal(card.filename, '校园问答-广东工业大学-2026-12-24.png');

  const fallback = buildShareCardData({
    schoolName: '',
    question: '对比两校',
    answer: '示例摘要',
    date: '2026-12-24',
    language: 'zh-CN',
  });
  assert.equal(fallback.schoolLabel, '全部 100 校');
  assert.equal(fallback.filename, '校园问答-全部-100-校-2026-12-24.png');
  assert.equal(sanitizeFilenamePart('A/B:C?D'), 'A-B-C-D');
});

test('Day 53 truncates overly long question and answer summary with ellipsis', () => {
  const longQ = '问'.repeat(MAX_QUESTION_CHARS + 30);
  const longA = '答'.repeat(MAX_SUMMARY_CHARS + 80);
  const card = buildShareCardData({
    schoolName: '清华大学',
    question: longQ,
    answer: longA,
    date: '2026-12-24',
  });
  assert.equal(card.question.length, MAX_QUESTION_CHARS);
  assert.ok(card.question.endsWith('…'));
  assert.equal(card.summary.length, MAX_SUMMARY_CHARS);
  assert.ok(card.summary.endsWith('…'));
  assert.equal(card.truncated, true);
  assert.equal(truncateText('短文本', 20), '短文本');
});

test('Day 53 renders canvas with card dimensions and triggers PNG download via anchor click', () => {
  const drawnText = [];
  const fakeCtx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    font: '',
    textAlign: '',
    textBaseline: '',
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    save() {},
    restore() {},
    setLineDash() {},
    measureText(s) { return { width: s.length * 24 }; },
    fillText(t) { drawnText.push(String(t)); },
  };
  let clickedAnchor = null;
  const fakeDoc = {
    body: { append() {} },
    createElement(tag) {
      if (tag === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext() { return fakeCtx; },
          toDataURL(type) { return `data:${type};base64,AAAA`; },
        };
      }
      if (tag === 'a') {
        return {
          href: '',
          download: '',
          click() { clickedAnchor = { href: this.href, download: this.download }; },
          remove() {},
        };
      }
      return {};
    },
  };

  const card = buildShareCardData({
    schoolName: '清华大学',
    question: '校历什么时候放寒假？',
    answer: '2027-01-18 寒假开始。',
    date: '2026-12-24',
  });
  const canvas = renderShareCardCanvas(card, fakeDoc);
  assert.equal(canvas.width, SHARE_CARD_WIDTH);
  assert.equal(canvas.height, SHARE_CARD_HEIGHT);
  assert.ok(drawnText.some(t => t.includes('清华大学')));
  assert.ok(drawnText.some(t => t.includes('寒假')));

  const url = downloadShareCard(canvas, card.filename, fakeDoc);
  assert.equal(url, 'data:image/png;base64,AAAA');
  assert.deepEqual(clickedAnchor, {
    href: 'data:image/png;base64,AAAA',
    download: '校园问答-清华大学-2026-12-24.png',
  });
});

test('Day 53 wires share button beside feedback bar in index.html without new vermilion CSS or colors', () => {
  const html = readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.match(html, /mountShareButton/);
  assert.match(html, /const feedbackBar = mountFeedbackBar\(/);

  const css = readFileSync(new URL('../static/ink-entry.css', import.meta.url), 'utf8');
  const d53Css = css.slice(css.indexOf('/* Day 53'));
  assert.doesNotMatch(d53Css, /#a63224/i);
  assert.match(d53Css, /prefers-reduced-motion:reduce/);
});
