import assert from 'node:assert/strict';
import test from 'node:test';
import { localDateISO } from '../static/calendar.js';
import { deadlineCalendar, reminderOverview } from '../static/deadline-reminders.js';

function task(id, dueDate, fields = {}) {
  return { id, title: id, category: '作业', dueDate, completed: false, ...fields };
}

function reminderStates(items, today) {
  return reminderOverview(items, today).reminders.map(({ item, state }) => [item.id, state]);
}

test('uses the default for older dated tasks and advances at each civil date boundary', () => {
  const items = [task('assignment', '2027-01-01')];
  assert.deepEqual(reminderStates(items, '2026-12-30'), []);
  assert.deepEqual(reminderStates(items, '2026-12-31'), [['assignment', 'approaching']]);
  assert.deepEqual(reminderStates(items, '2027-01-01'), [['assignment', 'due']]);
  assert.deepEqual(reminderStates(items, '2027-01-02'), [['assignment', 'overdue']]);
});

test('applies each configured lead when a month ends', () => {
  const items = [
    task('same-day', '2028-02-29', { reminderLeadDays: 0 }),
    task('tomorrow', '2028-03-01', { reminderLeadDays: 1 }),
    task('three-days', '2028-03-03', { reminderLeadDays: 3 }),
    task('week', '2028-03-07', { reminderLeadDays: 7 }),
    task('beyond-week', '2028-03-08', { reminderLeadDays: 7 }),
  ];
  assert.deepEqual(reminderStates(items, '2028-02-28'), []);
  assert.deepEqual(reminderStates(items, '2028-02-29'), [
    ['same-day', 'due'], ['tomorrow', 'approaching'], ['three-days', 'approaching'], ['week', 'approaching'],
  ]);
});

test('uses local civil days across both daylight saving transitions', () => {
  const previousTimezone = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    const springToday = localDateISO(new Date('2026-03-09T02:00:00Z'));
    const springItems = [
      task('same-day', '2026-03-09', { reminderLeadDays: 0 }),
      task('one-day', '2026-03-09'),
    ];
    assert.deepEqual(reminderStates(springItems, springToday), [['one-day', 'approaching']]);

    const fallToday = localDateISO(new Date('2026-11-02T02:00:00Z'));
    assert.deepEqual(reminderStates([task('one-day', '2026-11-02')], fallToday), [['one-day', 'approaching']]);
  } finally {
    if (previousTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = previousTimezone;
  }
});

test('keeps completed, disabled, undated and invalid tasks out of reminders and export', () => {
  const items = [
    task('complete', '2027-01-01', { completed: true }),
    task('off', '2027-01-01', { reminderLeadDays: null }),
    task('undated', '', { reminderLeadDays: 7 }),
    task('invalid', '2026-02-30'),
  ];
  assert.deepEqual(reminderOverview(items, '2027-01-01'), { reminders: [], exportable: false });
  assert.doesNotMatch(deadlineCalendar(items), /BEGIN:VEVENT/);
  assert.deepEqual(reminderOverview([...items, task('future', '2027-01-15')], '2027-01-01'), {
    reminders: [], exportable: true,
  });
});

test('exports dated 09:00 local events with display alarms and safely folded task titles', () => {
  const prefix = '作業⭐'.repeat(18);
  const items = [
    task('same-day', '2027-01-02', { reminderLeadDays: 0, title: `${prefix},;\\\r\nBEGIN:VEVENT` }),
    task('legacy', '2027-01-04'),
    task('three-days', '2027-01-05', { reminderLeadDays: 3 }),
    task('week', '2027-01-16', { reminderLeadDays: 7 }),
  ];
  const file = deadlineCalendar(items, new Date('2027-01-01T04:05:06Z'));
  assert.ok(file.split('\r\n').every(line => Buffer.byteLength(line, 'utf8') <= 75));
  const unfolded = file.replaceAll('\r\n ', '');
  const events = [...unfolded.matchAll(/BEGIN:VEVENT\r\n(.*?)END:VEVENT\r\n/gs)].map(match => match[1]);
  assert.deepEqual(events.map(event => event.match(/^(?:DTSTART|TRIGGER):.*$/gm).map(line => line.trimEnd())), [
    ['DTSTART:20270102T090000', 'TRIGGER:PT0S'],
    ['DTSTART:20270104T090000', 'TRIGGER:-P1D'],
    ['DTSTART:20270105T090000', 'TRIGGER:-P3D'],
    ['DTSTART:20270116T090000', 'TRIGGER:-P7D'],
  ]);
  const escapedTitle = `${prefix}\\,\\;\\\\\\nBEGIN:VEVENT`;
  assert.ok(events[0].includes(`SUMMARY:${escapedTitle}\r\n`));
  assert.ok(events[0].includes(`DTSTAMP:20270101T040506Z\r\n`));
  assert.ok(events[0].includes(`BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:PT0S\r\nDESCRIPTION:${escapedTitle}\r\nEND:VALARM\r\n`));
});
