// Client-only "今日天气" card for the currently selected school (Day 63).
// Reuses static/morning-brief.js direct Open-Meteo fetcher (free, no key, 45-min cache)
// and static/data/school-coords.json. GDUT retries through the same-origin weather service.

import { WEATHER_ATTRIBUTION, beaufortLevel, fetchDirectWeather, weatherTime } from './morning-brief.js';

export const SCHOOL_COORDS_URL = '/static/data/school-coords.json';

let coordsPromise = null;
const activeObservers = new WeakMap();

export function loadSchoolCoords(fetchImpl = globalThis.fetch) {
  if (coordsPromise) return coordsPromise;
  if (typeof fetchImpl !== 'function') return Promise.resolve({});
  coordsPromise = fetchImpl(SCHOOL_COORDS_URL)
    .then(r => {
      if (!r.ok) throw new Error('Coordinates unavailable');
      return r.json();
    })
    .catch(() => {
      coordsPromise = null;
      return {};
    });
  return coordsPromise;
}

function fmtTemp(value) {
  return typeof value === 'number' && Number.isFinite(value) ? `${Math.round(value)}°` : '—';
}

export function buildWeatherView(data, language = 'zh-CN') {
  const zh = String(language || 'zh-CN').toLowerCase().startsWith('zh');
  if (!data || data.status !== 'ok') {
    return {
      unavailable: true,
      message: zh ? '天气暂不可用' : 'Weather unavailable',
      attribution: WEATHER_ATTRIBUTION,
    };
  }
  const level = beaufortLevel(data.wind_speed_kmh);
  const windText = level === null
    ? '—'
    : (zh ? `${level} 级 · ${data.wind_speed_kmh.toFixed(1)} km/h` : `Bft ${level} · ${data.wind_speed_kmh.toFixed(1)} km/h`);
  const todayRange = (typeof data.today_low_c === 'number' || typeof data.today_high_c === 'number')
    ? `${fmtTemp(data.today_low_c)} / ${fmtTemp(data.today_high_c)}`
    : '—';
  const tomorrowRange = (typeof data.tomorrow_low_c === 'number' || typeof data.tomorrow_high_c === 'number')
    ? `${fmtTemp(data.tomorrow_low_c)} / ${fmtTemp(data.tomorrow_high_c)}`
    : '—';
  return {
    unavailable: false,
    timeText: weatherTime(data,zh),
    tempText: typeof data.temperature_c === 'number' && Number.isFinite(data.temperature_c)
      ? `${data.temperature_c.toFixed(1)}°C`
      : '—',
    conditionText: zh ? (data.label_zh || '未知') : (data.label_en || 'Unknown'),
    windText,
    todayRange,
    tomorrowRange,
    attribution: data.attribution || WEATHER_ATTRIBUTION,
  };
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderCard(container, schoolName, view, zh) {
  const head = el('div', 'sw-head');
  head.append(
    el('h3', 'sw-title', zh ? `今日天气 · ${schoolName}` : `Weather · ${schoolName}`),
    el('a', 'sw-attr', view.attribution),
  );
  head.lastChild.href = 'https://open-meteo.com/';
  head.lastChild.target = '_blank';
  head.lastChild.rel = 'noopener noreferrer';

  if (view.unavailable) {
    const fallback = el('p', 'sw-fallback', view.message);
    fallback.setAttribute('role', 'status');
    container.replaceChildren(head, fallback);
    return;
  }

  const grid = el('div', 'sw-grid');
  const current = el('div', 'sw-current');
  current.append(
    el('strong', 'sw-temp', view.tempText),
    el('span', 'sw-cond', view.conditionText),
    el('span', 'sw-wind', zh ? `风力 ${view.windText}` : `Wind ${view.windText}`),
  );

  const forecast = el('dl', 'sw-forecast');
  forecast.append(
    el('dt', '', zh ? '今日高低温' : 'Today L / H'),
    el('dd', '', view.todayRange),
    el('dt', '', zh ? '明日高低温' : 'Tomorrow L / H'),
    el('dd', '', view.tomorrowRange),
  );

  grid.append(current, forecast);
  container.replaceChildren(head, grid, el('small','sw-time',view.timeText));
}

export function mountSchoolWeatherCard(container, school, options = {}) {
  if (!container) return;
  const prevObs = activeObservers.get(container);
  if (prevObs) {
    prevObs.disconnect();
    activeObservers.delete(container);
  }
  if (!school?.id) {
    container.hidden = true;
    container.replaceChildren();
    return;
  }

  const language = options.language || 'zh-CN';
  const zh = String(language).toLowerCase().startsWith('zh');
  const schoolName = school.name || school.id;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const storage = options.storage ?? globalThis.localStorage;
  container.dataset.schoolId = school.id;
  container.hidden = false;

  const loadingHead = el('div', 'sw-head');
  loadingHead.append(el('h3', 'sw-title', zh ? `今日天气 · ${schoolName}` : `Weather · ${schoolName}`));
  container.replaceChildren(loadingHead, el('p', 'sw-loading', zh ? '正在获取天气…' : 'Loading weather…'));

  let started = false;
  async function loadOnce() {
    if (started) return;
    started = true;
    const coordsMap = options.coordsMap ?? await loadSchoolCoords(fetchImpl);
    const coords = coordsMap?.[school.id] || null;
    const data = await fetchDirectWeather(school.id, coords, { storage, fetchImpl });
    if (container.dataset.schoolId !== school.id) return;
    renderCard(container, schoolName, buildWeatherView(data, language), zh);
  }

  // Only fire Open-Meteo request when the card is actually visible (once per school).
  if (typeof globalThis.IntersectionObserver === 'function' && options.lazy !== false) {
    const obs = new globalThis.IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting)) {
        obs.disconnect();
        activeObservers.delete(container);
        loadOnce();
      }
    }, { rootMargin: '80px' });
    activeObservers.set(container, obs);
    obs.observe(container);
  } else {
    loadOnce();
  }
}
