import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PASSPORT_KEY, POSTCARD_HEIGHT, POSTCARD_WIDTH,
  buildFactQuestion, hasStamp, readPassport, recordStamp, stampCount,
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
