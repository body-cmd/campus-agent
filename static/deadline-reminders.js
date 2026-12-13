import { calendarText, calendarTimestamp, parseCalendarDate, serializeCalendar } from './calendar.js';

const DAY_MS = 86_400_000;
export const DEFAULT_REMINDER_LEAD = 1;
export const REMINDER_LEADS = [null, 0, DEFAULT_REMINDER_LEAD, 3, 7];

// A missing setting belongs to a task saved before per-task reminders.
export function reminderLead({ reminderLeadDays = DEFAULT_REMINDER_LEAD }) {
  return reminderLeadDays;
}

function pendingReminderDate(item) {
  return item.completed || item.reminderLeadDays === null ? null : parseCalendarDate(item.dueDate);
}

export function reminderOverview(items, today) {
  // Compare civil dates at UTC midnight so DST never changes the number of days between them.
  const todayTime = parseCalendarDate(today).getTime();
  const reminders = [];
  let exportable = false;
  for (const item of items) {
    const date = pendingReminderDate(item);
    if (!date) continue;
    exportable = true;
    const daysAhead = (date.getTime() - todayTime) / DAY_MS;
    if (daysAhead > reminderLead(item)) continue;
    const state = daysAhead < 0 ? 'overdue' : daysAhead === 0 ? 'due' : 'approaching';
    reminders.push({ item, state });
  }
  reminders.sort((left, right) => left.item.dueDate.localeCompare(right.item.dueDate));
  return { reminders, exportable };
}

export function deadlineCalendar(items, now = new Date()) {
  const timestamp = calendarTimestamp(now);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Campus Agent//Deadline Reminders//EN', 'CALSCALE:GREGORIAN'];
  for (const item of items) {
    if (!pendingReminderDate(item)) continue;
    const day = item.dueDate.replaceAll('-', '');
    const lead = reminderLead(item);
    const title = calendarText(item.title);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${calendarText(item.id)}@deadlines.campus-agent.local`,
      `DTSTAMP:${timestamp}`,
      `DTSTART:${day}T090000`,
      `SUMMARY:${title}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `TRIGGER:${lead === 0 ? 'PT0S' : `-P${lead}D`}`,
      `DESCRIPTION:${title}`,
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return serializeCalendar(lines);
}
