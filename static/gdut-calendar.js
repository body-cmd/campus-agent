import { parseCalendarDate } from './calendar.js';

export function campusDay(date, calendar) {
  const day = parseCalendarDate(date);
  if (!day) throw new RangeError('Expected YYYY-MM-DD');
  const terms = calendar.semesters;
  const covers = item => item.start <= date && date <= (item.end ?? item.start);
  const term = terms.find(covers);
  const start = term && parseCalendarDate(term.start);
  // Count Monday-based calendar weeks, including partial first and last weeks.
  const week = term ? 1 + Math.floor(((day - start) / 86400000 + (start.getUTCDay() + 6) % 7) / 7) : null;
  const holidays = terms.flatMap(t => t.holidays);
  const holiday = holidays.find(h => h.start === date) ?? holidays.find(covers);
  const adjustment = term?.adjustments.find(a => a.date === date);
  const weekend = [0, 6].includes(day.getUTCDay());
  let status = '学期外';
  let detail = '';
  if (adjustment) {
    status = adjustment.status;
    detail = '调休';
  } else if (holiday) {
    status = '假期';
    detail = holiday.name;
  } else if (term) {
    status = term.exam_weeks.includes(week) ? '考试周' : weekend ? '假期' : '上课日';
    if (status === '假期') detail = '周末休息';
  }
  const events = terms.flatMap(t => [
    ...t.events, ...t.holidays,
    { start: t.start, name: t.name + '开始' },
    { start: t.end, name: t.name + '结束' },
  ]);
  const next = events.filter(e => e.start > date).sort((a,b) => a.start.localeCompare(b.start))[0] ?? null;
  return { semester: term?.name ?? null, week, status, detail, next };
}

export async function mountGdutCalendar(root) {
  if (!root) return;
  try {
    const response = await fetch('/static/data/gdut-calendar-2026-2027.json');
    if (!response.ok) return;
    const calendar = await response.json();
    const date = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
    const { semester, week, status, detail, next } = campusDay(date, calendar);
    root.querySelector('time').textContent = date;
    root.querySelector('[data-week]').textContent = week ? semester + ' · 第 ' + week + ' 教学周' : '非教学周';
    root.querySelector('[data-day]').textContent = status + (detail ? ' · ' + detail : '');
    root.querySelector('[data-next]').textContent = next ? next.start + ' · ' + next.name : '本学年暂无后续事件';
    const source = root.querySelector('small a');
    source.href = calendar.source_url;
    source.textContent = '教务处校历 ↗ · 核实 ' + calendar.verified;
    root.hidden = false;
  } catch {
    root.hidden = true;
  }
}
