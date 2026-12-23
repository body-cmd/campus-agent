// Client-only "本校今日台 v1" section (Day 71).
// Brings today's date/weekday, weather (reusing Day 63 Open-Meteo direct cache),
// today's courses (localStorage timetable filtered by weekday + optional week number),
// and important dates (reusing Day 55 verified data) into one paper-ink overview card.
// Zero backend API changes, zero edu-system credentials/cookies.

import {
  addCustomDate,
  deleteCustomDate,
  mergeImportantDates,
  readCustomDates,
  updateCustomDate,
} from './custom-dates.js';
import { computeAllImportantDates, localTodayIso } from './important-dates.js';
import { fetchDirectWeather } from './morning-brief.js';
import { plannerStore } from './planner-store.js';
import { buildWeatherView, loadSchoolCoords } from './school-weather.js';
import { parseCourseWeeks } from './timetable.js';

export const CURRENT_WEEK_STORAGE_KEY = 'campus-agent:today-desk:current-week';
const WEEKDAY_NAMES_ZH = ['星期一', '星期二', '星期三', '星期四', '星期五', '星期六', '星期日'];
const WEEKDAY_NAMES_EN = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const SHORT_DAYS_ZH = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const SHORT_DAYS_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const activeObservers = new WeakMap();

export function getTomorrowTarget(now = new Date(), weekNumber = null, language = 'zh-CN') {
  const todayWeekday = now.getDay() || 7;
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const tomorrowWeekday = tomorrow.getDay() || 7;
  const crossedWeek = todayWeekday === 7;
  const validWeek = Number.isInteger(weekNumber) && weekNumber >= 1 ? weekNumber : null;
  const tomorrowWeekNumber = validWeek === null ? null : (crossedWeek ? validWeek + 1 : validWeek);
  return {
    date: tomorrow,
    weekday: tomorrowWeekday,
    weekNumber: tomorrowWeekNumber,
    crossedWeek,
    heading: formatTodayHeading(tomorrow, language),
  };
}

export function buildWeekOverview(entries, now = new Date(), weekNumber = null, language = 'zh-CN') {
  const zh = String(language || 'zh-CN').toLowerCase().startsWith('zh');
  const labels = zh ? SHORT_DAYS_ZH : SHORT_DAYS_EN;
  const todayWeekday = now.getDay() || 7;
  const validWeek = Number.isInteger(weekNumber) && weekNumber >= 1 ? weekNumber : null;
  return labels.map((shortLabel, idx) => {
    const weekday = idx + 1;
    const courses = filterTodayCourses(entries, { weekday, weekNumber: validWeek });
    return {
      weekday,
      shortLabel,
      isToday: weekday === todayWeekday,
      courses,
      count: courses.length,
    };
  });
}

export function formatTodayHeading(now = new Date(), language = 'zh-CN') {
  const zh = String(language || 'zh-CN').toLowerCase().startsWith('zh');
  const weekday = now.getDay() || 7;
  if (zh) {
    return `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 · ${WEEKDAY_NAMES_ZH[weekday - 1]}`;
  }
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} · ${WEEKDAY_NAMES_EN[weekday - 1]}`;
}

export function readCurrentWeek(storage) {
  if (!storage || typeof storage.getItem !== 'function') return null;
  try {
    const raw = storage.getItem(CURRENT_WEEK_STORAGE_KEY);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isInteger(n) && n >= 1 && n <= 52 ? n : null;
  } catch {
    return null;
  }
}

export function writeCurrentWeek(storage, weekNumber) {
  if (!storage || typeof storage.setItem !== 'function') return null;
  const n = Number(weekNumber);
  try {
    if (!Number.isInteger(n) || n < 1 || n > 52) {
      if (typeof storage.removeItem === 'function') storage.removeItem(CURRENT_WEEK_STORAGE_KEY);
      return null;
    }
    storage.setItem(CURRENT_WEEK_STORAGE_KEY, String(n));
    return n;
  } catch {
    return null;
  }
}

export function readTimetableEntries(storage, schoolId = null) {
  if (!storage || typeof storage.getItem !== 'function') return [];
  const scopes = schoolId ? [schoolId, 'personal'] : ['personal'];
  for (const scope of scopes) {
    try {
      const entries = plannerStore(storage, scope, 'timetable').read();
      if (Array.isArray(entries) && entries.length) return entries;
    } catch {
      // Ignore corrupt or unavailable localStorage gracefully.
    }
  }
  return [];
}

export function courseMatchesWeek(course, weekNumber) {
  if (!Number.isInteger(weekNumber) || weekNumber < 1) return true;
  if (course?.weeks) {
    try {
      const parsed = parseCourseWeeks(course.weeks);
      if (parsed && Array.isArray(parsed.weeks)) {
        return parsed.weeks.includes(weekNumber);
      }
    } catch {
      // Fallback to parity check below if stored weeks text is non-standard.
    }
  }
  if (course?.parity === 'odd' && weekNumber % 2 === 0) return false;
  if (course?.parity === 'even' && weekNumber % 2 === 1) return false;
  return true;
}

export function filterTodayCourses(entries, options = {}) {
  if (!Array.isArray(entries) || !entries.length) return [];
  const now = options.now ?? new Date();
  const weekday = Number.isInteger(options.weekday) ? options.weekday : (now.getDay() || 7);
  const weekNumber = Number.isInteger(options.weekNumber) && options.weekNumber >= 1 ? options.weekNumber : null;
  return entries
    .filter(course => course && Number(course.weekday) === weekday && courseMatchesWeek(course, weekNumber))
    .sort((a, b) => String(a.start || '').localeCompare(String(b.start || '')) || String(a.name || '').localeCompare(String(b.name || '')));
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderWeatherColumn(slot, school, weatherData, language, zh) {
  const head = el('h4', 'td-col-title', zh ? '今日天气' : 'Weather');
  if (!school?.id) {
    slot.replaceChildren(
      head,
      el('p', 'td-empty', zh ? '在上方选择学校后显示今日天气' : 'Select a school above to load weather'),
    );
    return;
  }
  if (weatherData === undefined) {
    slot.replaceChildren(head, el('p', 'td-empty', zh ? '正在获取天气…' : 'Loading weather…'));
    return;
  }
  const view = buildWeatherView(weatherData, language);
  if (view.unavailable) {
    slot.replaceChildren(head, el('p', 'td-empty', view.message));
    return;
  }
  const body = el('div', 'td-weather-body');
  const main = el('div', 'td-weather-main');
  main.append(el('strong', 'td-temp', view.tempText), el('span', 'td-cond', view.conditionText));
  const detail = el('p', 'td-meta', zh ? `风力 ${view.windText} · 今 ${view.todayRange}` : `Wind ${view.windText} · ${view.todayRange}`);
  const attr = el('a', 'td-link', view.attribution);
  attr.href = 'https://open-meteo.com/';
  attr.target = '_blank';
  attr.rel = 'noopener noreferrer';
  body.append(main, detail, attr);
  slot.replaceChildren(head, body);
}

export function mountTodayDesk(container, options = {}) {
  if (!container) return null;
  const prevObs = activeObservers.get(container);
  if (prevObs) {
    prevObs.disconnect();
    activeObservers.delete(container);
  }

  const language = options.language || 'zh-CN';
  const zh = String(language).toLowerCase().startsWith('zh');
  const now = options.now ?? new Date();
  const school = options.school || null;
  const storage = options.storage ?? globalThis.localStorage;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const entries = options.entries ?? readTimetableEntries(storage, school?.id || null);
  let weekNumber = options.weekNumber !== undefined ? options.weekNumber : readCurrentWeek(storage);

  const head = el('div', 'td-head');
  const titleWrap = el('div', 'td-title-wrap');
  const title = el('h3', 'td-title', zh ? '本校今日台' : 'Today Desk');
  const sub = el(
    'p',
    'td-date',
    `${formatTodayHeading(now, language)}${school?.name ? ` · ${school.name}` : ''}`,
  );
  titleWrap.append(title, sub);

  const weekWrap = el('label', 'td-week-ctrl');
  weekWrap.append(el('span', '', zh ? '当前周次' : 'Week'));
  const weekSel = el('select', 'td-week-select');
  weekSel.id = 'today-desk-week';
  weekSel.setAttribute('aria-label', zh ? '当前教学周次' : 'Current teaching week');
  weekSel.append(new Option(zh ? '全部周次' : 'All weeks', ''));
  for (let w = 1; w <= 25; w += 1) {
    weekSel.append(new Option(zh ? `第 ${w} 周` : `Week ${w}`, String(w)));
  }
  weekSel.value = weekNumber ? String(weekNumber) : '';
  weekWrap.append(weekSel);
  head.append(titleWrap, weekWrap);

  const grid = el('div', 'td-grid');
  const weatherCol = el('div', 'td-col td-weather');
  const coursesCol = el('div', 'td-col td-courses');
  const datesCol = el('div', 'td-col td-dates');
  const tomorrowBox = el('div', 'td-col td-tomorrow');
  const weekBox = el('div', 'td-col td-week-overview');
  let selectedWeekday = now.getDay() || 7;

  function renderCourseList(listItems) {
    const ul = el('ul', 'td-list');
    ul.setAttribute('role', 'list');
    for (const c of listItems) {
      const li = el('li', 'td-item');
      li.append(el('strong', 'td-item-name', c.name));
      const meta = [
        `${c.start}–${c.end}`,
        c.location,
        c.weeks,
      ].filter(Boolean).join(' · ');
      li.append(el('span', 'td-meta', meta));
      ul.append(li);
    }
    return ul;
  }

  function renderCourses() {
    const todayList = filterTodayCourses(entries, { now, weekNumber });
    const colHead = el('div', 'td-col-head');
    colHead.append(el('h4', 'td-col-title', zh ? '今日课程' : "Today's courses"));
    const manage = el('a', 'td-link', zh ? '课表 ↗' : 'Timetable ↗');
    manage.href = school?.id ? `/planner?school=${encodeURIComponent(school.id)}#timetable` : '/planner#timetable';
    colHead.append(manage);

    if (!todayList.length) {
      const empty = el('p', 'td-empty', zh ? '今天没有课' : 'No classes today');
      coursesCol.replaceChildren(colHead, empty);
      return;
    }

    coursesCol.replaceChildren(colHead, renderCourseList(todayList));
  }

  function renderTomorrow() {
    const target = getTomorrowTarget(now, weekNumber, language);
    const listItems = filterTodayCourses(entries, {
      weekday: target.weekday,
      weekNumber: target.weekNumber,
    });
    const colHead = el('div', 'td-col-head');
    colHead.append(el('h4', 'td-col-title', zh ? '明天课程' : "Tomorrow's courses"));
    const dateLabel = target.heading + (target.weekNumber ? (zh ? ` · 第 ${target.weekNumber} 周` : ` · W${target.weekNumber}`) : '');
    colHead.append(el('span', 'td-meta', dateLabel));
    if (!listItems.length) {
      tomorrowBox.replaceChildren(colHead, el('p', 'td-empty', zh ? '明天没有课' : 'No classes tomorrow'));
      return;
    }
    tomorrowBox.replaceChildren(colHead, renderCourseList(listItems));
  }

  function renderWeekOverview() {
    const days = buildWeekOverview(entries, now, weekNumber, language);
    const colHead = el('div', 'td-col-head');
    colHead.append(el('h4', 'td-col-title', zh ? '本周一览' : 'This week'));
    if (weekNumber) {
      colHead.append(el('span', 'td-meta', zh ? `第 ${weekNumber} 周` : `Week ${weekNumber}`));
    }
    const strip = el('div', 'td-week-strip');
    strip.setAttribute('role', 'group');
    strip.setAttribute('aria-label', zh ? '本周每天课程数' : 'Course count by day');
    const detail = el('div', 'td-day-detail');

    function updateDetail() {
      const active = days.find(d => d.weekday === selectedWeekday) || days[0];
      const dayTitle = zh ? WEEKDAY_NAMES_ZH[active.weekday - 1] : WEEKDAY_NAMES_EN[active.weekday - 1];
      const hdr = el('p', 'td-detail-title', zh ? `${dayTitle}课程` : `${dayTitle}`);
      if (!active.courses.length) {
        detail.replaceChildren(hdr, el('p', 'td-empty', zh ? '当天没有课' : 'No classes'));
      } else {
        detail.replaceChildren(hdr, renderCourseList(active.courses));
      }
      for (const btn of strip.querySelectorAll('button.td-week-day')) {
        const isSel = Number(btn.dataset.weekday) === selectedWeekday;
        btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
        btn.classList.toggle('is-selected', isSel);
      }
    }

    for (const day of days) {
      const btn = el('button', 'td-week-day');
      btn.type = 'button';
      btn.dataset.weekday = String(day.weekday);
      if (day.isToday) btn.classList.add('is-today');
      const countText = day.count > 0 ? (zh ? `${day.count} 门` : `${day.count}`) : (zh ? '无课' : '0');
      btn.append(el('span', 'td-wd-name', day.shortLabel), el('span', 'td-wd-count', countText));
      btn.addEventListener('click', () => {
        selectedWeekday = day.weekday;
        updateDetail();
      });
      strip.append(btn);
    }

    weekBox.replaceChildren(colHead, strip, detail);
    updateDetail();
  }

  let editingDateId = null;
  let dateFormOpen = false;
  let dateError = '';
  let dateDraft = { title: '', date: '', note: '' };

  function renderDates() {
    const colHead = el('div', 'td-col-head');
    colHead.append(el('h4', 'td-col-title', zh ? '重要日子' : 'Key dates'));
    const addBtn = el('button', 'td-mini-btn', dateFormOpen ? (zh ? '收起' : 'Close') : (zh ? '添加重要日子' : 'Add date'));
    addBtn.type = 'button';
    addBtn.id = 'today-desk-add-date';
    addBtn.addEventListener('click', () => {
      if (dateFormOpen) {
        dateFormOpen = false;
        editingDateId = null;
        dateError = '';
        dateDraft = { title: '', date: '', note: '' };
      } else {
        dateFormOpen = true;
        editingDateId = null;
        dateError = '';
        dateDraft = { title: '', date: '', note: '' };
      }
      renderDates();
    });
    colHead.append(addBtn);

    const nodes = [colHead];

    if (dateFormOpen) {
      const form = el('form', 'td-date-form');
      form.noValidate = true;

      const titleInput = el('input', 'td-date-input');
      titleInput.type = 'text';
      titleInput.name = 'title';
      titleInput.placeholder = zh ? '名称（如：高数期中）' : 'Title (e.g. Midterm)';
      titleInput.setAttribute('aria-label', zh ? '重要日子名称' : 'Date title');
      titleInput.value = dateDraft.title;

      const dateInput = el('input', 'td-date-input');
      dateInput.type = 'date';
      dateInput.name = 'date';
      dateInput.setAttribute('aria-label', zh ? '重要日子日期' : 'Date value');
      dateInput.value = dateDraft.date;

      const noteInput = el('input', 'td-date-input');
      noteInput.type = 'text';
      noteInput.name = 'note';
      noteInput.placeholder = zh ? '备注（选填）' : 'Note (optional)';
      noteInput.setAttribute('aria-label', zh ? '备注' : 'Note');
      noteInput.value = dateDraft.note;

      const errEl = el('p', 'td-date-error', dateError);
      errEl.setAttribute('role', 'status');
      errEl.hidden = !dateError;

      const actions = el('div', 'td-date-actions');
      const saveBtn = el('button', 'td-mini-btn td-mini-primary', editingDateId ? (zh ? '保存修改' : 'Save') : (zh ? '保存' : 'Save'));
      saveBtn.type = 'submit';
      const cancelBtn = el('button', 'td-mini-btn', zh ? '取消' : 'Cancel');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', () => {
        dateFormOpen = false;
        editingDateId = null;
        dateError = '';
        dateDraft = { title: '', date: '', note: '' };
        renderDates();
      });
      actions.append(saveBtn, cancelBtn);

      form.append(titleInput, dateInput, noteInput, errEl, actions);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        dateDraft = {
          title: titleInput.value,
          date: dateInput.value,
          note: noteInput.value,
        };
        const res = editingDateId
          ? updateCustomDate(storage, editingDateId, dateDraft, { language })
          : addCustomDate(storage, dateDraft, { language });
        if (!res.ok) {
          dateError = res.error;
          errEl.textContent = res.error;
          errEl.hidden = false;
          return;
        }
        dateFormOpen = false;
        editingDateId = null;
        dateError = '';
        dateDraft = { title: '', date: '', note: '' };
        renderDates();
      });
      nodes.push(form);
    }

    const presetItems = options.dates ?? computeAllImportantDates(localTodayIso(now), language);
    const customItems = readCustomDates(storage);
    const items = mergeImportantDates(presetItems, customItems, localTodayIso(now), language);
    if (!items.length) {
      nodes.push(el('p', 'td-empty', zh ? '暂无重要日期' : 'No upcoming dates'));
      datesCol.replaceChildren(...nodes);
      return;
    }

    const ul = el('ul', 'td-list');
    ul.setAttribute('role', 'list');
    for (const item of items) {
      const li = el('li', 'td-item' + (item.isCustom ? ' td-item-custom' : ''));
      const row = el('div', 'td-date-row');
      row.append(el('strong', 'td-item-name', item.label), el('span', 'td-pill', item.countdownText));
      li.append(row);
      const subParts = [item.displayDate];
      if (item.isCustom && item.note) subParts.push(item.note);
      li.append(el('span', 'td-meta', subParts.filter(Boolean).join(' · ')));

      if (item.isCustom) {
        const ops = el('div', 'td-item-ops');
        const editBtn = el('button', 'td-mini-link', zh ? '编辑' : 'Edit');
        editBtn.type = 'button';
        editBtn.dataset.dateEdit = item.id;
        editBtn.addEventListener('click', () => {
          dateFormOpen = true;
          editingDateId = item.id;
          dateError = '';
          dateDraft = { title: item.label, date: item.date, note: item.note || '' };
          renderDates();
        });
        const delBtn = el('button', 'td-mini-link', zh ? '删除' : 'Delete');
        delBtn.type = 'button';
        delBtn.dataset.dateDelete = item.id;
        delBtn.addEventListener('click', () => {
          deleteCustomDate(storage, item.id);
          if (editingDateId === item.id) {
            dateFormOpen = false;
            editingDateId = null;
            dateError = '';
            dateDraft = { title: '', date: '', note: '' };
          }
          renderDates();
        });
        ops.append(editBtn, delBtn);
        li.append(ops);
      }
      ul.append(li);
    }
    nodes.push(ul);
    datesCol.replaceChildren(...nodes);
  }

  weekSel.addEventListener('change', () => {
    weekNumber = writeCurrentWeek(storage, weekSel.value);
    renderCourses();
    renderTomorrow();
    renderWeekOverview();
  });

  renderWeatherColumn(weatherCol, school, school?.id ? undefined : null, language, zh);
  renderCourses();
  renderDates();
  renderTomorrow();
  renderWeekOverview();

  grid.append(weatherCol, coursesCol, datesCol);
  const subGrid = el('div', 'td-subgrid');
  subGrid.append(tomorrowBox, weekBox);
  container.dataset.schoolId = school?.id || '';
  container.replaceChildren(head, grid, subGrid);
  container.hidden = false;

  if (school?.id) {
    let loaded = false;
    const loadWeather = async () => {
      if (loaded) return;
      loaded = true;
      const coordsMap = options.coordsMap ?? await loadSchoolCoords(fetchImpl);
      const coords = coordsMap?.[school.id] || null;
      const data = await fetchDirectWeather(school.id, coords, { storage, fetchImpl });
      if (container.dataset.schoolId !== school.id) return;
      renderWeatherColumn(weatherCol, school, data, language, zh);
    };
    if (typeof globalThis.IntersectionObserver === 'function' && options.lazy !== false) {
      const obs = new globalThis.IntersectionObserver((records) => {
        if (records.some(r => r.isIntersecting)) {
          obs.disconnect();
          activeObservers.delete(container);
          loadWeather();
        }
      }, { rootMargin: '80px' });
      activeObservers.set(container, obs);
      obs.observe(container);
    } else {
      loadWeather();
    }
  }

  return { schoolId: school?.id || null, weekNumber, todayCoursesCount: filterTodayCourses(entries, { now, weekNumber }).length };
}
