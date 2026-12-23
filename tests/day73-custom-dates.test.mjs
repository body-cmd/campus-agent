import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  CUSTOM_DATES_STORAGE_KEY,
  addCustomDate,
  deleteCustomDate,
  formatCountdownLabel,
  isValidIsoDate,
  mergeImportantDates,
  readCustomDates,
  updateCustomDate,
  validateCustomDate,
} from '../static/custom-dates.js';

function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k),
    dump: () => Object.fromEntries(map.entries()),
  };
}

test('Day 73 validation rejects empty title, empty date, and impossible calendar dates without writing storage', () => {
  assert.equal(isValidIsoDate('2026-12-24'), true);
  assert.equal(isValidIsoDate('2026-02-30'), false);
  assert.equal(isValidIsoDate('2026-13-01'), false);
  assert.equal(isValidIsoDate('not-a-date'), false);

  const storage = makeStorage();
  assert.equal(addCustomDate(storage, { title: '   ', date: '2026-12-30' }).ok, false);
  assert.equal(addCustomDate(storage, { title: '考试', date: '' }).ok, false);
  assert.equal(addCustomDate(storage, { title: '考试', date: '2026-02-30' }).ok, false);
  assert.deepEqual(readCustomDates(storage), []);
  assert.equal(validateCustomDate({ title: '高数期末', date: '2027-01-05', note: '教一201' }).ok, true);
});

test('Day 73 add, edit, delete, and reload persistence work strictly in localStorage', () => {
  const storage = makeStorage();
  const added = addCustomDate(storage, { title: '高数期中', date: '2026-12-25', note: '理教101' }, { idFactory: () => 'd1' });
  assert.equal(added.ok, true);
  assert.equal(readCustomDates(storage).length, 1);

  // Simulated reload
  const reloaded = makeStorage(storage.dump());
  assert.deepEqual(readCustomDates(reloaded), [
    { id: 'd1', title: '高数期中', date: '2026-12-25', note: '理教101' },
  ]);

  const edited = updateCustomDate(reloaded, 'd1', { title: '高数期末', date: '2027-01-06', note: '教二202' });
  assert.equal(edited.ok, true);
  assert.deepEqual(readCustomDates(reloaded), [
    { id: 'd1', title: '高数期末', date: '2027-01-06', note: '教二202' },
  ]);

  // Invalid update leaves existing item untouched
  assert.equal(updateCustomDate(reloaded, 'd1', { title: '', date: '2027-01-06' }).ok, false);
  assert.equal(readCustomDates(reloaded)[0].title, '高数期末');

  deleteCustomDate(reloaded, 'd1');
  assert.deepEqual(readCustomDates(reloaded), []);

  // Corrupt JSON recovers safely
  const bad = makeStorage({ [CUSTOM_DATES_STORAGE_KEY]: '{broken' });
  assert.deepEqual(readCustomDates(bad), []);
});

test('Day 73 countdown labels and mergeImportantDates sort upcoming, past, and TBD properly', () => {
  assert.equal(formatCountdownLabel(0, 'zh-CN'), '今天');
  assert.equal(formatCountdownLabel(1, 'zh-CN'), '还有 1 天');
  assert.equal(formatCountdownLabel(-3, 'zh-CN'), '已过 3 天');
  assert.equal(formatCountdownLabel(null, 'zh-CN'), '待公布');

  const presets = [
    { id: 'cet', label: '四六级笔试', status: 'tbd', date: null, daysLeft: null, displayDate: '2027 年 6 月中旬' },
    { id: 'wb', label: '寒假开始', status: 'confirmed', date: '2027-01-09', daysLeft: 16, displayDate: '2027-01-09' },
  ];
  const customs = [
    { id: 'c1', title: '昨天截止', date: '2026-12-23', note: '' },
    { id: 'c2', title: '今天汇报', date: '2026-12-24', note: '研讨室' },
    { id: 'c3', title: '明天测验', date: '2026-12-25', note: '' },
  ];
  const merged = mergeImportantDates(presets, customs, '2026-12-24', 'zh-CN');
  assert.deepEqual(merged.map(x => x.label), ['今天汇报', '明天测验', '寒假开始', '昨天截止', '四六级笔试']);
  assert.deepEqual(merged.map(x => x.countdownText), ['今天', '还有 1 天', '还有 16 天', '已过 1 天', '待公布']);
});

test('Day 73 wires add/edit/delete custom dates into Today Desk with paper-ink CSS without vermilion', () => {
  const js = readFileSync(new URL('../static/today-desk.js', import.meta.url), 'utf8');
  assert.match(js, /today-desk-add-date/);
  assert.match(js, /mergeImportantDates/);
  assert.match(js, /data-date-edit|dataset\.dateEdit/);
  assert.match(js, /data-date-delete|dataset\.dateDelete/);

  const css = readFileSync(new URL('../static/ink-entry.css', import.meta.url), 'utf8');
  const d73Css = css.slice(css.indexOf('/* Day 73'));
  assert.ok(css.includes('/* Day 73'));
  assert.doesNotMatch(d73Css, /#a63224/i);
  assert.match(d73Css, /prefers-reduced-motion:reduce/);
});
