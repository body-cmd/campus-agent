// Client-only deterministic "Today's Campus" spotlight card (Day 54).
// Uses only existing verified static JSON files (school-photos, school-profiles).
// Zero backend changes, zero fabricated facts, zero external requests for local photos.

import { createFoldButton, readUiPrefs } from './qa-prefs.js';

export function localDateString(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function hashDateSeed(dateStr) {
  const s = String(dateStr || '').trim();
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function pickDailySchool(candidates, dateStr) {
  if (!Array.isArray(candidates) || !candidates.length) return null;
  const sorted = [...candidates]
    .filter(s => s && typeof s.id === 'string' && s.id.trim())
    .sort((a, b) => a.id.localeCompare(b.id));
  if (!sorted.length) return null;
  const idx = hashDateSeed(dateStr) % sorted.length;
  return sorted[idx];
}

export function isLocalCampusPhoto(path) {
  return typeof path === 'string' && /^\/static\/campuses\/[a-z0-9_-]+\.(?:jpg|jpeg|png|webp)$/i.test(path);
}

function labelsFor(language) {
  const lang = String(language || 'zh-CN').toLowerCase();
  if (lang === 'zh-tw') {
    return { badge: '今日校園', ask: '問問它 →', hub: '校情頁 ↗', source: '來源 ↗', aria: '今日校園焦點' };
  }
  if (lang.startsWith('zh')) {
    return { badge: '今日校园', ask: '问问它 →', hub: '校情页 ↗', source: '来源 ↗', aria: '今日校园焦点' };
  }
  return { badge: "Today's campus", ask: 'Ask about it →', hub: 'Campus hub ↗', source: 'Source ↗', aria: "Today's campus spotlight" };
}

function localizedFact(schoolId, profile, i18n, language) {
  const fallback = String(profile?.fact || '').trim();
  const lang = String(language || 'zh-CN').toLowerCase();
  if (lang.startsWith('zh')) return fallback;
  const entry = i18n?.schools?.[schoolId];
  const shortLang = lang.split('-')[0];
  const translated = entry?.[shortLang] || entry?.en;
  if (!translated) return fallback;
  const kindLabel = i18n?.labels?.[entry.kind]?.[shortLang] || i18n?.labels?.[entry.kind]?.en || '';
  return kindLabel ? `${kindLabel} · ${translated}` : translated;
}

export function buildTodayCampusData(school, profile, photo, dateStr, language = 'zh-CN', i18n = null) {
  if (!school?.id) return null;
  const labels = labelsFor(language);
  const name = String(school.name || school.id).trim();
  const photoUrl = isLocalCampusPhoto(photo?.local) ? photo.local : '/static/ink-campus.svg';
  const creditParts = [photo?.author, photo?.license].filter(Boolean);
  const fact = localizedFact(school.id, profile, i18n, language);
  const sourceUrl = typeof profile?.source === 'string' && /^https?:\/\//i.test(profile.source) ? profile.source : '';
  return {
    id: school.id,
    name,
    date: String(dateStr || localDateString()),
    photoUrl,
    photoAlt: name,
    photoCredit: creditParts.join(' · '),
    fact,
    sourceUrl,
    askHref: `/?school=${encodeURIComponent(school.id)}`,
    hubHref: `/campus/${encodeURIComponent(school.id)}`,
    labels,
  };
}

let cachedAssetsPromise = null;

export function loadTodayCampusAssets(fetchImpl = globalThis.fetch) {
  if (cachedAssetsPromise) return cachedAssetsPromise;
  if (typeof fetchImpl !== 'function') return Promise.resolve({ photos: {}, profiles: {}, i18n: null });
  const getJson = (url) => fetchImpl(url).then(r => (r.ok ? r.json() : null)).catch(() => null);
  cachedAssetsPromise = Promise.all([
    getJson('/static/data/school-photos.json'),
    getJson('/static/data/school-profiles.json'),
    getJson('/static/data/school-profiles-i18n.json'),
  ]).then(([photos, profiles, i18n]) => ({
    photos: photos && typeof photos === 'object' ? photos : {},
    profiles: profiles && typeof profiles === 'object' ? profiles : {},
    i18n: i18n && typeof i18n === 'object' ? i18n : null,
  }));
  return cachedAssetsPromise;
}

export async function mountTodayCampus(container, schools, options = {}) {
  if (!container || !Array.isArray(schools) || !schools.length) return null;
  const language = options.language || 'zh-CN';
  const dateStr = options.date || localDateString();
  const assets = options.assets ?? await loadTodayCampusAssets(options.fetchImpl ?? globalThis.fetch);
  const getSchoolDisplayName = typeof options.getSchoolName === 'function'
    ? options.getSchoolName
    : (s) => s.name || s.id;

  // Prefer schools with both verified local photo and verified profile fact (zero broken images, zero external requests).
  const fullPool = schools.filter(s => s?.id && isLocalCampusPhoto(assets.photos?.[s.id]?.local) && assets.profiles?.[s.id]?.fact);
  const pool = fullPool.length ? fullPool : schools.filter(s => s?.id && assets.profiles?.[s.id]?.fact);
  const picked = pickDailySchool(pool.length ? pool : schools, dateStr);
  if (!picked) {
    container.hidden = true;
    return null;
  }

  const data = buildTodayCampusData(
    { id: picked.id, name: getSchoolDisplayName(picked) },
    assets.profiles?.[picked.id],
    assets.photos?.[picked.id],
    dateStr,
    language,
    assets.i18n,
  );
  if (!data) {
    container.hidden = true;
    return null;
  }

  container.setAttribute('aria-label', data.labels.aria);
  container.dataset.schoolId = data.id;
  container.dataset.date = data.date;

  const media = document.createElement('div');
  media.className = 'today-campus-media';
  const img = document.createElement('img');
  img.src = data.photoUrl;
  img.alt = data.photoAlt;
  img.loading = 'lazy';
  if (data.photoCredit) img.title = data.photoCredit;
  img.onerror = () => {
    if (img.getAttribute('src') !== '/static/ink-campus.svg') {
      img.src = '/static/ink-campus.svg';
    }
  };
  media.append(img);

  const body = document.createElement('div');
  body.className = 'today-campus-body';

  const kicker = document.createElement('div');
  kicker.className = 'today-campus-kicker';
  const badge = document.createElement('span');
  badge.className = 'today-campus-badge';
  badge.textContent = data.labels.badge;
  const dateEl = document.createElement('span');
  dateEl.className = 'today-campus-date';
  dateEl.textContent = data.date;
  const foldBtn = createFoldButton(document, 'todayCampusOpen', {
    collapse: String(language).toLowerCase().startsWith('zh') ? '收起' : 'Collapse',
    expand: String(language).toLowerCase().startsWith('zh') ? '展开' : 'Expand',
  }, {
    storage: options.storage ?? globalThis.localStorage,
    className: 'today-campus-toggle',
    onSync: (open) => {
      container.classList.toggle('is-collapsed', !open);
    },
  });
  kicker.append(badge, dateEl, foldBtn);

  const title = document.createElement('h3');
  title.className = 'today-campus-name';
  title.textContent = data.name;

  const fact = document.createElement('p');
  fact.className = 'today-campus-fact';
  fact.textContent = data.fact || '';

  const actions = document.createElement('div');
  actions.className = 'today-campus-actions';

  const askLink = document.createElement('a');
  askLink.id = 'today-campus-ask';
  askLink.className = 'today-campus-cta';
  askLink.href = data.askHref;
  askLink.textContent = data.labels.ask;

  const hubLink = document.createElement('a');
  hubLink.className = 'today-campus-link';
  hubLink.href = data.hubHref;
  hubLink.textContent = data.labels.hub;

  actions.append(askLink, hubLink);
  if (data.sourceUrl) {
    const srcLink = document.createElement('a');
    srcLink.className = 'today-campus-link';
    srcLink.href = data.sourceUrl;
    srcLink.target = '_blank';
    srcLink.rel = 'noopener noreferrer';
    srcLink.textContent = data.labels.source;
    actions.append(srcLink);
  }

  body.append(kicker, title);
  if (data.fact) body.append(fact);
  body.append(actions);

  container.replaceChildren(media, body);
  container.classList.toggle('is-collapsed', !readUiPrefs(options.storage ?? globalThis.localStorage).todayCampusOpen);
  container.hidden = false;
  return data;
}
