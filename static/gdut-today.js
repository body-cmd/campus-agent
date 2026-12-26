import { campusDay } from './gdut-calendar.js';
import { activeWeeks, gdutContext } from './timetable.js';
import { periodTimes } from './timetable-gdut.js';
import { plannerStore } from './planner-store.js';

let pending;
export function loadGdutToday() {
  return pending ??= Promise.all([
    gdutContext(),
    fetch('/static/data/gdut-library.json').then(r => r.ok ? r.json() : null).catch(() => null),
  ]).then(([context, library]) => {
    if (!context || !library) pending = null;
    return context && { ...context, library };
  });
}

export function campusClock(now = new Date()) {
  return new Date(now.toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' }).replace(' ', 'T'));
}

export function localGdutCourses(storage) {
  try { return plannerStore(storage ?? localStorage, 'gdut', 'timetable').read(); }
  catch { return []; }
}

export function gdutToday(date, entries, { calendar, periods, library }) {
  const day = campusDay(date, calendar);
  const term = calendar.semesters.find(t => t.name === day.semester);
  const weekday = new Date(date + 'T00:00:00Z').getUTCDay() || 7;
  const courses = day.status !== '上课日' ? [] : entries.filter(c => {
    if (c?.weekday !== weekday || c.exdates?.includes(date)) return false;
    try { return activeWeeks(c, term.teaching_weeks).includes(day.week); }
    catch { return false; }
  }).map(c => {
    const first = periods.find(p => p.start === c.start);
    const last = periods.find(p => p.end === c.end);
    const times = first && last && periodTimes(periods, first.n, last.n);
    return times ? { ...c, ...times } : c;
  }).sort((a,b) => a.start.localeCompare(b.start));

  const groups = new Map();
  for (const campus of library?.campuses ?? []) {
    const special = campus.exceptions.find(e => e.status === 'verified' &&
      e.date_range.start && e.date_range.start <= date && date <= e.date_range.end);
    const normal = campus.regular_hours.find(h => h.days === '每天' ||
      h.days === (weekday > 5 ? '周六、周日' : '周一至周五'));
    const holiday = day.status === '假期' && day.detail !== '周末休息';
    const hours = special ? special.hours : holiday ? '假期安排待馆方通知'
      : date >= campus.next_review || !normal ? '开放时间待复核' : normal.start + '–' + normal.end;
    if (!groups.has(hours)) groups.set(hours, []);
    groups.get(hours).push(campus.name);
  }
  return {
    ...day, courses, needsImport: !entries.length,
    label: [day.week ? '第 ' + day.week + ' 教学周' : '非教学周', day.status, day.detail].filter(Boolean).join(' · '),
    hours: [...groups].map(([hours,names]) => names.join('、') + ' ' + hours).join('；') || '开放时间暂不可用',
  };
}
