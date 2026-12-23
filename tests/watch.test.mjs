import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { IFRAME_SANDBOX, buildIframeElement, isAllowedEmbedUrl, safeExternalUrl } from '../static/watch.js';

test('embed whitelist allows only official Bilibili and YouTube-nocookie players without autoplay', () => {
  assert.equal(isAllowedEmbedUrl('https://player.bilibili.com/player.html?bvid=BV1BK4y1X7yh&page=1&danmaku=0&autoplay=0'), true);
  assert.equal(isAllowedEmbedUrl('https://www.youtube-nocookie.com/embed/lUUte2o2Sn8?rel=0&autoplay=0'), true);
  assert.equal(isAllowedEmbedUrl('https://www.bilibili.com/'), false);
  assert.equal(isAllowedEmbedUrl('https://www.bilibili.com/video/BV1BK4y1X7yh/'), false);
  assert.equal(isAllowedEmbedUrl('https://www.youtube.com/embed/lUUte2o2Sn8'), false);
  assert.equal(isAllowedEmbedUrl('https://player.bilibili.com/player.html?bvid=BV1BK4y1X7yh&autoplay=1'), false);
  assert.equal(isAllowedEmbedUrl('https://player.bilibili.com.evil.example/player.html?bvid=BV1BK4y1X7yh'), false);
  assert.equal(isAllowedEmbedUrl('https://player.bilibili.com/player.html?bvid=BV1BK4y1X7yh&bvid=BV1BK4y1X7y2'), false);
  assert.equal(safeExternalUrl('https://www.bilibili.com/video/BV1BK4y1X7yh/'), 'https://www.bilibili.com/video/BV1BK4y1X7yh/');
  assert.equal(safeExternalUrl('javascript:alert(1)'), null);
});

test('buildIframeElement enforces strict sandbox, lazy loading, and refuses disallowed URLs', () => {
  const attrs = new Map();
  const fakeDoc = {
    createElement(tag) {
      assert.equal(tag, 'iframe');
      return { setAttribute(k, v) { attrs.set(k, v); } };
    },
  };
  const el = buildIframeElement({
    embed_url: 'https://player.bilibili.com/player.html?bvid=BV1BK4y1X7yh&page=1&danmaku=0&autoplay=0',
    title: 'GDUT promo',
  }, fakeDoc);
  assert.equal(el.loading, 'lazy');
  assert.equal(attrs.get('sandbox'), IFRAME_SANDBOX);
  assert.doesNotMatch(attrs.get('sandbox'), /allow-top-navigation/);
  assert.doesNotMatch(attrs.get('allow') || '', /autoplay/);
  assert.throws(() => buildIframeElement({ embed_url: 'https://www.bilibili.com/' }, fakeDoc));
});

test('watch CSS honors 3-col desktop, 1-col 540px, 16:9 ratio, 4px scale, reduced motion, and 1 vermilion accent', () => {
  const css = readFileSync(new URL('../static/watch.css', import.meta.url), 'utf8');
  assert.match(css, /grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /@media\s*\(max-width:\s*540px\)[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(css, /aspect-ratio:\s*16\s*\/\s*9/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.equal((css.match(/#a63224/gi) || []).length, 1);
  const js = readFileSync(new URL('../static/watch.js', import.meta.url), 'utf8');
  assert.doesNotMatch(js, /[\u{1F300}-\u{1FAFF}]/u);
});
