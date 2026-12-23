import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PASSPORT_KEY, POSTCARD_HEIGHT, POSTCARD_WIDTH,
  buildFactQuestion, hasStamp, isSameOriginPhoto, readPassport,
  recordStamp, renderPostcardCanvas, stampCount,
} from '../static/passport.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: key => map.has(key) ? map.get(key) : null,
    setItem: (key, val) => map.set(key, String(val)),
  };
}

test('passport stores stamps in localStorage idempotently', () => {
  const storage = memoryStorage();
  assert.equal(POSTCARD_WIDTH, 1080);
  assert.equal(POSTCARD_HEIGHT, 1350);
  assert.equal(stampCount(readPassport(storage)), 0);

  const first = recordStamp(storage, 'gdut', { via: 'hub', name: '广东工业大学', date: '2026-12-23' });
  assert.equal(first.added, true);
  assert.equal(hasStamp(first.passport, 'gdut'), true);
  assert.equal(stampCount(first.passport), 1);

  const dup = recordStamp(storage, 'gdut', { via: 'quiz', name: '广东工业大学', date: '2026-12-24' });
  assert.equal(dup.added, false);
  assert.equal(dup.passport.stamps.gdut.via, 'hub');
  assert.equal(dup.passport.stamps.gdut.stampedAt, '2026-12-23');

  const second = recordStamp(storage, 'pku', { via: 'quiz', name: '北京大学', date: '2026-12-23' });
  assert.equal(second.added, true);
  assert.equal(stampCount(JSON.parse(storage.getItem(PASSPORT_KEY))), 2);
  assert.equal(stampCount(readPassport(storage)), 2);
});

test('buildFactQuestion uses verified dashboard dates or library hours, never inventing data', () => {
  const cal = buildFactQuestion('广东工业大学', {
    remaining: { date: '2027-01-16', name: '寒假开始' },
    source: 'https://jwc.gdut.edu.cn/info/1199/4396.htm',
  });
  assert.equal(cal.answer, '2027-01-16');
  assert.equal(cal.options.length, 3);
  assert.ok(cal.options.includes('2027-01-16'));

  const lib = buildFactQuestion('复旦大学', {
    remaining: null,
    libraries: [{ label: '文科图书馆', span: '08:00–22:00', url: 'https://library.fudan.edu.cn/' }],
  });
  assert.equal(lib.answer, '08:00–22:00');
  assert.equal(lib.options.length, 3);
  assert.ok(lib.options.includes('08:00–22:00'));

  assert.equal(buildFactQuestion('中国农业大学', { remaining: null, libraries: [] }), null);
});

test('postcard uses same-origin campus photos without tainting canvas and falls back cleanly', () => {
  assert.equal(isSameOriginPhoto('/static/campuses/gdut.jpg'), true);
  assert.equal(isSameOriginPhoto('/static/campuses/mit.webp'), true);
  assert.equal(isSameOriginPhoto('https://evil.example/gdut.jpg'), false);
  assert.equal(isSameOriginPhoto('/static/campuses/../secret.jpg'), false);
  assert.equal(isSameOriginPhoto('javascript:alert(1)'), false);

  let drewImage = 0;
  const noop = () => {};
  const fakeCtx = {
    fillRect: noop, strokeRect: noop, beginPath: noop, moveTo: noop, lineTo: noop,
    stroke: noop, save: noop, restore: noop, translate: noop, rotate: noop,
    fillText: noop, rect: noop, clip: noop,
    drawImage: () => { drewImage += 1; },
  };
  const fakeCanvas = { width: 0, height: 0, getContext: () => fakeCtx };

  renderPostcardCanvas(fakeCanvas, {
    schoolId: 'gdut', name: '广东工业大学', stamped: true, stampedAt: '2026-12-23',
    totalStamps: 1, photoImage: { naturalWidth: 1200, naturalHeight: 800 },
    photoCredit: 'Photo: Lhzss8 · CC BY-SA 4.0',
  });
  assert.equal(fakeCanvas.width, 1080);
  assert.equal(fakeCanvas.height, 1350);
  assert.equal(drewImage, 1);

  renderPostcardCanvas(fakeCanvas, {
    schoolId: 'harvard', name: '哈佛大学', stamped: false, totalStamps: 1,
  });
  assert.equal(drewImage, 1, 'fallback must draw vector mountains without drawImage');

  const css = readFileSync(new URL('../static/bento.css', import.meta.url), 'utf8');
  assert.match(css, /#passport-body\{[^}]*gap:24px/);
  assert.match(css, /prefers-reduced-motion:reduce\)\{\.passport-card/);
  const js = readFileSync(new URL('../static/passport.js', import.meta.url), 'utf8');
  assert.doesNotMatch(js, /[\u{1F300}-\u{1FAFF}]/u);
});
