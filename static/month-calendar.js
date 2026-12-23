// Pure client-side month calendar view for /planner#timetable (Day 74).
// Reads local timetable courses and Day 73 custom important dates strictly from localStorage.
// Zero backend changes, zero new network requests.

import { readCustomDates } from './custom-dates.js';
import { localTodayIso } from './important-dates.js';

const SHORT_WEEKDAYS_ZH = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const SHORT_WEEKDAYS_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const FULL_WEEKDAYS_ZH = ['星期一', '星期二', '星期三', '星期四', '星期五', '星期六', '星期日'];
const FULL_WEEKDAYS_EN = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function isLeapYear(year) {
  const y = Number(year);
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(year, month) {
  const y = Number(year);
  const m = Number(month);
  if (m === 2) return isLeapYear(y) ? 29 : 28;
  if ([4, 6, 9, 11].includes(m)) return 30;
  return 31;
}

// Returns 1..7 where Monday = 1 and Sunday = 7.
export function firstWeekdayOfMonth(year, month) {
  const dt = new Date(Date.UTC(Number(year), Number(month) - 1, 1));
  return dt.getUTCDay() || 7;
}

export function shiftMonth(year, month, delta) {
  const total = Number(year) * 12 + (Number(month) - 1) + Number(delta);
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12 + 1;
  return { year: nextYear, month: nextMonth };
}

export function toIsoDate(year, month, day) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function buildMonthGrid({ year, month, courses = [], customDates = [], todayIso = localTodayIso() }) {
  const safeCourses = Array.isArray(courses) ? courses : [];
  const safeDates = Array.isArray(customDates) ? customDates : [];
  const count = daysInMonth(year, month);
  const firstWd = firstWeekdayOfMonth(year, month);
  const leadingBlanks = firstWd - 1;

  const days = [];
  for (let day = 1; day <= count; day += 1) {
    const iso = toIsoDate(year, month, day);
    const weekday = ((firstWd - 1 + (day - 1)) % 7) + 1;
    const dayCourses = safeCourses
      .filter(c => c && Number(c.weekday) === weekday)
      .sort((a, b) => String(a.start || '').localeCompare(String(b.start || '')) || String(a.name || '').localeCompare(String(b.name || '')));
    const dayDates = safeDates.filter(d => d && d.date === iso);
    days.push({
      day,
      iso,
      weekday,
      isToday: iso === todayIso,
      courses: dayCourses,
      courseCount: dayCourses.length,
      dates: dayDates,
      hasDate: dayDates.length > 0,
    });
  }

  return {
    year: Number(year),
    month: Number(month),
    firstWeekday: firstWd,
    leadingBlanks,
    totalDays: count,
    days,
  };
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function mountMonthCalendar(root, options = {}) {
  if (!root) return { refresh() {} };
  const language = options.language || 'zh-CN';
  const zh = String(language).toLowerCase().startsWith('zh');
  const getCourses = options.getCourses ?? (() => []);
  const storage = options.storage ?? globalThis.localStorage;
  const now = options.now ?? new Date();
  const todayIso = options.todayIso ?? localTodayIso(now);

  let viewYear = now.getFullYear();
  let viewMonth = now.getMonth() + 1;
  let selectedIso = todayIso;

  function render() {
    const courses = (() => {
      try {
        const list = getCourses();
        return Array.isArray(list) ? list : [];
      } catch {
        return [];
      }
    })();
    const customDates = readCustomDates(storage);
    const grid = buildMonthGrid({ year: viewYear, month: viewMonth, courses, customDates, todayIso });

    const head = el('div', 'mc-head');
    const title = el('h3', 'mc-title', zh ? `月历视图 · ${grid.year}年${grid.month}月` : `Calendar · ${grid.year}-${String(grid.month).padStart(2, '0')}`);
    title.id = 'timetable-month-heading';
    const nav = el('div', 'mc-nav');
    const prevBtn = el('button', 'secondary mc-nav-btn', zh ? '‹ 上月' : '‹ Prev');
    prevBtn.type = 'button';
    prevBtn.dataset.mcNav = 'prev';
    const todayBtn = el('button', 'secondary mc-nav-btn', zh ? '本月' : 'Today');
    todayBtn.type = 'button';
    todayBtn.dataset.mcNav = 'today';
    const nextBtn = el('button', 'secondary mc-nav-btn', zh ? '下月 ›' : 'Next ›');
    nextBtn.type = 'button';
    nextBtn.dataset.mcNav = 'next';

    prevBtn.addEventListener('click', () => {
      const next = shiftMonth(viewYear, viewMonth, -1);
      viewYear = next.year;
      viewMonth = next.month;
      selectedIso = toIsoDate(viewYear, viewMonth, 1);
      render();
    });
    todayBtn.addEventListener('click', () => {
      const [ty, tm] = todayIso.split('-').map(Number);
      viewYear = ty;
      viewMonth = tm;
      selectedIso = todayIso;
      render();
    });
    nextBtn.addEventListener('click', () => {
      const next = shiftMonth(viewYear, viewMonth, 1);
      viewYear = next.year;
      viewMonth = next.month;
      selectedIso = toIsoDate(viewYear, viewMonth, 1);
      render();
    });
    nav.append(prevBtn, todayBtn, nextBtn);
    head.append(title, nav);

    const wkRow = el('div', 'mc-weekdays');
    for (const label of (zh ? SHORT_WEEKDAYS_ZH : SHORT_WEEKDAYS_EN)) {
      wkRow.append(el('span', 'mc-weekday', label));
    }

    const cellsWrap = el('div', 'mc-grid');
    cellsWrap.setAttribute('role', 'grid');
    cellsWrap.setAttribute('aria-label', title.textContent);

    for (let i = 0; i < grid.leadingBlanks; i += 1) {
      const blank = el('div', 'mc-blank');
      blank.setAttribute('aria-hidden', 'true');
      cellsWrap.append(blank);
    }

    const activeDay = grid.days.find(d => d.iso === selectedIso) || grid.days[0];
    selectedIso = activeDay.iso;

    for (const d of grid.days) {
      const btn = el('button', 'mc-cell');
      btn.type = 'button';
      btn.dataset.iso = d.iso;
      if (d.isToday) btn.classList.add('is-today');
      if (d.iso === selectedIso) btn.classList.add('is-selected');
      if (d.hasDate) btn.classList.add('has-date');
      btn.setAttribute('aria-pressed', d.iso === selectedIso ? 'true' : 'false');
      const ariaParts = [d.iso];
      if (d.courseCount > 0) ariaParts.push(zh ? `${d.courseCount} 门课` : `${d.courseCount} course(s)`);
      if (d.hasDate) ariaParts.push(zh ? `${d.dates.length} 个重要日子` : `${d.dates.length} key date(s)`);
      btn.setAttribute('aria-label', ariaParts.join(' · '));

      const top = el('div', 'mc-cell-top');
      top.append(el('span', 'mc-day-num', String(d.day)));
      if (d.hasDate) {
        const dot = el('span', 'mc-date-dot');
        dot.setAttribute('aria-hidden', 'true');
        top.append(dot);
      }
      btn.append(top);
      if (d.courseCount > 0) {
        btn.append(el('span', 'mc-course-count', zh ? `${d.courseCount} 课` : `${d.courseCount}`));
      }
      btn.addEventListener('click', () => {
        selectedIso = d.iso;
        render();
      });
      cellsWrap.append(btn);
    }

    const detail = el('div', 'mc-detail');
    const wdLabel = zh ? FULL_WEEKDAYS_ZH[activeDay.weekday - 1] : FULL_WEEKDAYS_EN[activeDay.weekday - 1];
    detail.append(el('h4', 'mc-detail-title', `${activeDay.iso} · ${wdLabel}`));

    const cols = el('div', 'mc-detail-cols');
    const courseSec = el('div', 'mc-detail-sec');
    courseSec.append(el('strong', 'mc-detail-sub', zh ? '当天课程' : 'Courses'));
    if (!activeDay.courses.length) {
      courseSec.append(el('p', 'mc-empty', zh ? '当天没有课' : 'No classes'));
    } else {
      const ul = el('ul', 'mc-detail-list');
      for (const c of activeDay.courses) {
        const li = el('li', '');
        const meta = [`${c.start}–${c.end}`, c.location, c.weeks].filter(Boolean).join(' · ');
        li.textContent = `${c.name}（${meta}）`;
        ul.append(li);
      }
      courseSec.append(ul);
    }

    const dateSec = el('div', 'mc-detail-sec');
    dateSec.append(el('strong', 'mc-detail-sub', zh ? '自定义重要日子' : 'Custom key dates'));
    if (!activeDay.dates.length) {
      dateSec.append(el('p', 'mc-empty', zh ? '当天没有自定义重要日子' : 'No custom dates'));
    } else {
      const ul = el('ul', 'mc-detail-list');
      for (const item of activeDay.dates) {
        const li = el('li', '');
        li.textContent = item.note ? `${item.title} · ${item.note}` : item.title;
        ul.append(li);
      }
      dateSec.append(ul);
    }
    cols.append(courseSec, dateSec);
    detail.append(cols);

    const note = el('p', 'section-note mc-note', zh ? '仅读取本机课表与自定义重要日子（无课表时自动显示空态，标记圆点表示当天有重要日子）。' : 'Reads localStorage timetable and custom key dates only.');
    root.replaceChildren(head, note, wkRow, cellsWrap, detail);
  }

  render();
  return { refresh: render };
}
