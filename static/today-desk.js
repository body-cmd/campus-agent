// Client-only "本校今日台 v1–v3" section (Days 71, 72, 73, 76).
// Brings today's date/weekday, favorite-school switcher (Day 65 localStorage favorites),
// weather (reusing Day 63 Open-Meteo direct cache), nearby food (reusing Days 62/64/66/75 static JSONs),
// today's courses (localStorage timetable filtered by weekday + optional week number),
// and important dates (reusing Day 55 verified data + Day 73 custom dates) into one paper-ink overview card.
// Zero backend API changes, zero edu-system credentials/cookies.

import {
  addCustomDate,
  deleteCustomDate,
  mergeImportantDates,
  readCustomDates,
  updateCustomDate,
} from './custom-dates.js';
import {
  GDUT_FOOD_DATA_URL,
  GZHU_FOOD_DATA_URL,
  SCUT_FOOD_DATA_URL,
  SYSU_FOOD_DATA_URL,
  mountNearbyFoodCard,
} from './gdut-food.js';
import { computeAllImportantDates, localTodayIso } from './important-dates.js';
import { fetchDirectWeather } from './morning-brief.js';
import { plannerStore } from './planner-store.js';
import { getFavoriteSchools, readFavorites } from './school-favorites.js';
import { buildWeatherView, loadSchoolCoords } from './school-weather.js';
import { campusClock, gdutToday, loadGdutToday, localGdutCourses } from './gdut-today.js';
import { localDateISO } from './calendar.js';
import { parseCourseWeeks } from './timetable.js';

export const CURRENT_WEEK_STORAGE_KEY = 'campus-agent:today-desk:current-week';
export const ACTIVE_SCHOOL_STORAGE_KEY = 'campus-agent:today-desk:active-school';

export const NEARBY_FOOD_CONFIG = Object.freeze({
  gdut: Object.freeze({
    url: GDUT_FOOD_DATA_URL,
    titleZh: '广工大学城 · 附近吃什么',
    titleEn: 'GDUT University Town · Nearby food',
    hubHref: '/campus/gdut#hub-food-card',
    hubLabelZh: '校情页签筒 ↗',
    hubLabelEn: 'Campus hub ↗',
  }),
  scut: Object.freeze({
    url: SCUT_FOOD_DATA_URL,
    titleZh: '华工五山 · 附近吃什么',
    titleEn: 'SCUT Wushan · Nearby food',
    hubHref: '/campus/scut#hub-food-card',
    hubLabelZh: '校情页签筒 ↗',
    hubLabelEn: 'Campus hub ↗',
  }),
  sysu: Object.freeze({
    url: SYSU_FOOD_DATA_URL,
    titleZh: '中大南校园 · 附近吃什么',
    titleEn: 'SYSU South Campus · Nearby food',
    hubHref: '/campus/sysu',
    hubLabelZh: '学校主页 ↗',
    hubLabelEn: 'Campus hub ↗',
  }),
  gzhu: Object.freeze({
    url: GZHU_FOOD_DATA_URL,
    titleZh: '广大大学城 · 附近吃什么',
    titleEn: 'GZHU University Town · Nearby food',
    hubHref: '/campus/gzhu',
    hubLabelZh: '学校主页 ↗',
    hubLabelEn: 'Campus hub ↗',
  }),
});

export function getNearbyFoodConfig(schoolId) {
  const key = String(schoolId ?? '').trim().toLowerCase();
  return key && Object.prototype.hasOwnProperty.call(NEARBY_FOOD_CONFIG, key)
    ? NEARBY_FOOD_CONFIG[key]
    : null;
}

export function readActiveSchool(storage) {
  if (!storage || typeof storage.getItem !== 'function') return null;
  try {
    const raw = String(storage.getItem(ACTIVE_SCHOOL_STORAGE_KEY) ?? '').trim().toLowerCase();
    return raw || null;
  } catch {
    return null;
  }
}

export function writeActiveSchool(storage, schoolId) {
  if (!storage || typeof storage.setItem !== 'function') return null;
  const clean = String(schoolId ?? '').trim().toLowerCase();
  try {
    if (!clean) {
      if (typeof storage.removeItem === 'function') storage.removeItem(ACTIVE_SCHOOL_STORAGE_KEY);
      return null;
    }
    storage.setItem(ACTIVE_SCHOOL_STORAGE_KEY, clean);
    return clean;
  } catch {
    return null;
  }
}

export function resolveDeskSchool(favoriteSchools, storedSchoolId, fallbackSchool = null) {
  const favs = Array.isArray(favoriteSchools) ? favoriteSchools.filter(s => s?.id) : [];
  const stored = String(storedSchoolId ?? '').trim().toLowerCase();
  if (favs.length) {
    if (stored) {
      const hit = favs.find(s => String(s.id).toLowerCase() === stored);
      if (hit) return hit;
    }
    if (fallbackSchool?.id) {
      const fbHit = favs.find(s => String(s.id).toLowerCase() === String(fallbackSchool.id).toLowerCase());
      if (fbHit) return fbHit;
    }
    return favs[0];
  }
  return fallbackSchool?.id ? fallbackSchool : null;
}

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
  const originalNow = options.now ?? new Date();
  let now = originalNow;
  const storage = options.storage ?? globalThis.localStorage;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const allSchools = Array.isArray(options.schools) ? options.schools : [];
  const favoriteIds = options.favoriteIds ?? readFavorites(storage);
  const favoriteSchools = getFavoriteSchools(allSchools, favoriteIds);
  const fallbackSchool = options.school || null;
  let activeSchool = resolveDeskSchool(favoriteSchools, readActiveSchool(storage), fallbackSchool);
  const initialTimetableScope = fallbackSchool?.id === 'gdut' ? activeSchool?.id : fallbackSchool?.id || activeSchool?.id || null;
  let entries = options.entries ?? readTimetableEntries(storage, initialTimetableScope);
  let gdut = null;
  function viewFor(date) {
    return gdut && gdutToday(localDateISO(date), entries, gdut);
  }
  let weekNumber = options.weekNumber !== undefined ? options.weekNumber : readCurrentWeek(storage);
  let deskVisible = typeof globalThis.IntersectionObserver !== 'function' || options.lazy === false;
  let weatherToken = 0;
  let foodToken = 0;

  const head = el('div', 'td-head');
  const titleWrap = el('div', 'td-title-wrap');
  const title = el('h3', 'td-title', zh ? '本校今日台' : 'Today Desk');
  const sub = el('p', 'td-date', '');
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

  const switcherRow = el('div', 'td-switcher');
  switcherRow.id = 'today-desk-switcher';
  switcherRow.setAttribute('aria-label', zh ? '我的学校切换' : 'Switch saved schools');

  const grid = el('div', 'td-grid');
  const weatherCol = el('div', 'td-col td-weather');
  const coursesCol = el('div', 'td-col td-courses');
  const datesCol = el('div', 'td-col td-dates');
  const tomorrowBox = el('div', 'td-col td-tomorrow');
  const weekBox = el('div', 'td-col td-week-overview');
  const foodPanel = el('div', 'td-col td-food-panel');
  foodPanel.id = 'today-desk-food';
  let selectedWeekday = now.getDay() || 7;

  function renderSubtitle() {
    sub.textContent = `${formatTodayHeading(now, language)}${activeSchool?.name ? ` · ${activeSchool.name}` : ''}`;
  }

  function renderSwitcher() {
    if (!favoriteSchools.length) {
      const hint = el(
        'p',
        'td-empty td-switcher-empty',
        zh ? '还没有收藏的学校，去' : 'No saved schools yet. Star schools in ',
      );
      const dirLink = el('a', 'td-link', zh ? '学校名录' : 'the directory');
      dirLink.href = '/schools';
      hint.append(dirLink, zh ? '收藏后可在此一键切换' : ' to switch here.');
      switcherRow.replaceChildren(hint);
      return;
    }

    const label = el('span', 'td-switcher-label', zh ? '我的学校' : 'Saved schools');
    const group = el('div', 'td-switcher-group');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', zh ? '切换收藏的学校' : 'Switch favorite school');

    const activeId = String(activeSchool?.id || '').toLowerCase();
    for (const fav of favoriteSchools) {
      const btn = el('button', 'td-school-chip', fav.name || fav.id);
      btn.type = 'button';
      btn.dataset.schoolSwitch = fav.id;
      const isActive = String(fav.id).toLowerCase() === activeId;
      btn.classList.toggle('is-selected', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      btn.addEventListener('click', () => {
        if (String(activeSchool?.id || '').toLowerCase() === String(fav.id).toLowerCase()) return;
        activeSchool = fav;
        writeActiveSchool(storage, fav.id);
        deskVisible = true;
        applyActiveSchool();
      });
      group.append(btn);
    }
    switcherRow.replaceChildren(label, group);
  }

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
    const view = viewFor(now);
    const todayList = view?.courses ?? filterTodayCourses(entries, { now, weekNumber });
    const colHead = el('div', 'td-col-head');
    colHead.append(el('h4', 'td-col-title', zh ? '今日课程' : "Today's courses"));
    const manage = el('a', 'td-link', zh ? '课表 ↗' : 'Timetable ↗');
    const scope = fallbackSchool?.id === 'gdut' || activeSchool?.id === 'gdut' ? activeSchool?.id : initialTimetableScope;
    manage.href = scope ? `/planner?school=${encodeURIComponent(scope)}#timetable` : '/planner#timetable';
    colHead.append(manage);

    if (view) {
      manage.href = view.needsImport ? '/planner?school=gdut#timetable-import-heading' : '/planner?school=gdut#agenda';
      if (view.needsImport) manage.textContent = '导入课表 ↗';
      coursesCol.replaceChildren(colHead, el('p', 'td-meta', view.label));
      if (todayList.length) coursesCol.append(renderCourseList(todayList));
      else coursesCol.append(el('p', 'td-empty', view.needsImport ? '尚未保存广工课表' : '今天没有课'));
      const link = el('a', 'td-link', '作息时间 ↗');
      link.href = '/campus/gdut#gdut-class-times';
      coursesCol.append(el('p', 'td-meta', '图书馆 · ' + view.hours), link);
      return;
    }
    if (!todayList.length) {
      const empty = el('p', 'td-empty', zh ? '今天没有课' : 'No classes today');
      coursesCol.replaceChildren(colHead, empty);
      return;
    }

    coursesCol.replaceChildren(colHead, renderCourseList(todayList));
  }

  function renderTomorrow() {
    const target = getTomorrowTarget(now, weekNumber, language);
    const tomorrow = viewFor(target.date);
    if (tomorrow) target.weekNumber = tomorrow.week;
    const listItems = tomorrow?.courses ?? filterTodayCourses(entries, {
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
    if (gdut) for (const day of days) {
      const date = new Date(now);
      date.setDate(date.getDate() + day.weekday - (now.getDay() || 7));
      day.courses = viewFor(date).courses;
      day.count = day.courses.length;
    }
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

  function renderFoodEmpty(targetSchool, message) {
    const label = targetSchool?.name || targetSchool?.id || '';
    const headEl = el('div', 'td-col-head');
    headEl.append(
      el('h4', 'td-col-title', label ? (zh ? `附近吃什么 · ${label}` : `Nearby food · ${label}`) : (zh ? '附近吃什么' : 'Nearby food')),
    );
    const empty = el('p', 'td-empty', message);
    empty.setAttribute('role', 'status');
    foodPanel.dataset.schoolId = targetSchool?.id || '';
    foodPanel.replaceChildren(headEl, empty);
    foodPanel.hidden = false;
  }

  async function loadNearbyFood(targetSchool) {
    const myToken = ++foodToken;
    if (!targetSchool?.id) {
      renderFoodEmpty(null, zh ? '选择学校后显示附近吃什么' : 'Select a school to see nearby food');
      return;
    }
    const cfg = getNearbyFoodConfig(targetSchool.id);
    if (!cfg) {
      renderFoodEmpty(targetSchool, zh ? '该校暂无附近吃什么数据' : 'No nearby food data for this school yet');
      return;
    }
    renderFoodEmpty(targetSchool, zh ? '正在加载附近吃什么…' : 'Loading nearby food…');
    try {
      let data = null;
      if (typeof options.foodDataMap === 'object' && options.foodDataMap !== null) {
        data = options.foodDataMap[targetSchool.id] ?? null;
      } else if (typeof fetchImpl === 'function') {
        const res = await fetchImpl(cfg.url);
        if (!res?.ok) throw new Error(`HTTP ${res?.status || 0}`);
        data = await res.json();
      }
      if (myToken !== foodToken || container.dataset.schoolId !== targetSchool.id) return;
      if (!data || data.school_id !== targetSchool.id || !Array.isArray(data.items) || !data.items.length) {
        renderFoodEmpty(targetSchool, zh ? '该校暂无附近吃什么数据' : 'No nearby food data for this school yet');
        return;
      }
      const mounted = await mountNearbyFoodCard(foodPanel, {
        data,
        expectedSchoolId: targetSchool.id,
        initialVisible: 3,
        title: zh ? cfg.titleZh : cfg.titleEn,
        moreBtnId: 'today-desk-food-more',
        hubHref: cfg.hubHref,
        hubLabel: zh ? cfg.hubLabelZh : cfg.hubLabelEn,
      });
      if (!mounted && myToken === foodToken && container.dataset.schoolId === targetSchool.id) {
        renderFoodEmpty(targetSchool, zh ? '该校暂无附近吃什么数据' : 'No nearby food data for this school yet');
      }
    } catch {
      if (myToken !== foodToken || container.dataset.schoolId !== targetSchool.id) return;
      renderFoodEmpty(targetSchool, zh ? '该校暂无附近吃什么数据' : 'No nearby food data for this school yet');
    }
  }

  async function loadWeather(targetSchool) {
    const myToken = ++weatherToken;
    if (!targetSchool?.id) {
      renderWeatherColumn(weatherCol, null, null, language, zh);
      return;
    }
    renderWeatherColumn(weatherCol, targetSchool, undefined, language, zh);
    const coordsMap = options.coordsMap ?? await loadSchoolCoords(fetchImpl);
    const coords = coordsMap?.[targetSchool.id] || null;
    const data = await fetchDirectWeather(targetSchool.id, coords, { storage, fetchImpl });
    if (myToken !== weatherToken || container.dataset.schoolId !== targetSchool.id) return;
    renderWeatherColumn(weatherCol, targetSchool, data, language, zh);
  }

  function applyActiveSchool() {
    const isGdut = activeSchool?.id === 'gdut';
    if (isGdut || container.dataset.schoolId === 'gdut') {
      gdut = null;
      now = isGdut ? campusClock(originalNow) : originalNow;
      selectedWeekday = now.getDay() || 7;
      weekWrap.hidden = isGdut;
      weekNumber = isGdut ? null : (Number(weekSel.value) || null);
      entries = isGdut ? [] : readTimetableEntries(storage, activeSchool?.id);
      renderCourses();
      renderTomorrow();
      renderWeekOverview();
      if (isGdut) loadGdutToday().then(context => {
        if (!context || activeSchool?.id !== 'gdut' || !container.contains(coursesCol)) return;
        gdut = context;
        entries = options.entries ?? localGdutCourses(storage);
        weekNumber = viewFor(now).week;
        renderCourses();
        renderTomorrow();
        renderWeekOverview();
      });
    }
    container.dataset.schoolId = activeSchool?.id || '';
    renderSubtitle();
    renderSwitcher();
    loadNearbyFood(activeSchool);
    if (deskVisible) {
      loadWeather(activeSchool);
    } else {
      renderWeatherColumn(weatherCol, activeSchool, activeSchool?.id ? undefined : null, language, zh);
    }
  }

  weekSel.addEventListener('change', () => {
    weekNumber = writeCurrentWeek(storage, weekSel.value);
    renderCourses();
    renderTomorrow();
    renderWeekOverview();
  });

  renderCourses();
  renderDates();
  renderTomorrow();
  renderWeekOverview();

  grid.append(weatherCol, coursesCol, datesCol);
  const subGrid = el('div', 'td-subgrid');
  subGrid.append(tomorrowBox, weekBox);
  container.replaceChildren(head, switcherRow, grid, subGrid, foodPanel);
  container.hidden = false;

  applyActiveSchool();

  if (activeSchool?.id && !deskVisible && typeof globalThis.IntersectionObserver === 'function') {
    const obs = new globalThis.IntersectionObserver((records) => {
      if (records.some(r => r.isIntersecting)) {
        obs.disconnect();
        activeObservers.delete(container);
        deskVisible = true;
        loadWeather(activeSchool);
      }
    }, { rootMargin: '80px' });
    activeObservers.set(container, obs);
    obs.observe(container);
  }

  return {
    schoolId: activeSchool?.id || null,
    favoriteIds: favoriteSchools.map(s => s.id),
    weekNumber,
    todayCoursesCount: filterTodayCourses(entries, { now, weekNumber }).length,
  };
}
