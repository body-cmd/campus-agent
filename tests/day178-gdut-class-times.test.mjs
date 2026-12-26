import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { periodTimes } from '../static/timetable-gdut.js';
import { isTime } from '../static/timetable-import.js';
import { parseCalendarDate } from '../static/calendar.js';

const data = JSON.parse(readFileSync(new URL('../static/data/gdut-class-times.json', import.meta.url)));
const { periods } = data.variants.find(v => v.id === 'standard');

test('each variant inherits the dated official timetable source', () => {
  assert.equal(data.source_url, 'https://www.gdut.edu.cn/info/1900/8883.htm');
  assert.match(data.source_desc, /校长办公会议纪要/);
  assert.ok(parseCalendarDate(data.verified));
  assert.deepEqual(periods.map(p => p.session), [
    ...Array(4).fill('上午'), ...Array(5).fill('下午'), ...Array(3).fill('晚上'),
  ]);
});
test('periods are valid HH:MM intervals accepted by timetable import', () => {
  for (const { periods } of data.variants) {
    for (const { start, end } of periods) assert.ok(isTime(start) && isTime(end) && start < end);
  }
});
test('consecutive periods never overlap', () => {
  for (const { periods } of data.variants) {
    periods.forEach((p, i) => {
      assert.equal(p.n, i + 1);
      if (i) assert.ok(periods[i - 1].end <= p.start);
    });
  }
});
test('inclusive ranges return first start and last end without guessing invalid slots', () => {
  assert.deepEqual(periodTimes(periods, 1), { start:'08:30', end:'09:15' });
  assert.deepEqual(periodTimes(periods, 3, 4), { start:'10:25', end:'12:00' });
  assert.deepEqual(periodTimes(periods, 5, 9), { start:'13:50', end:'18:05' });
  assert.deepEqual(periodTimes(periods, 10, 12), { start:'18:30', end:'20:55' });
  for (const args of [[0],[13],[4,3],[1.5],[1,13]]) assert.equal(periodTimes(periods,...args), null);
});
