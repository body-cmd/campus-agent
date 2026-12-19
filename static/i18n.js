import { parseCalendarDate } from './calendar.js';

export const languages = Object.freeze({
  'zh-CN': '简体中文', 'zh-TW': '繁體中文', en: 'English', ja: '日本語',
  ko: '한국어', es: 'Español', fr: 'Français',
});
const preferenceKey = 'campus-agent:language';

// Accept common short and full language tags in URL overrides.
const languageAliases = Object.freeze({
  'zh': 'zh-CN', 'zh-cn': 'zh-CN', 'zh-tw': 'zh-TW', 'zh-hk': 'zh-TW', 'zh-mo': 'zh-TW',
  'en': 'en', 'en-us': 'en', 'en-gb': 'en', 'ja': 'ja', 'ja-jp': 'ja',
  'ko': 'ko', 'ko-kr': 'ko', 'es': 'es', 'es-es': 'es', 'fr': 'fr', 'fr-fr': 'fr',
});
function requestedLanguage(value) {
  if (typeof value !== 'string') return undefined;
  return languageAliases[value.trim().toLowerCase()];
}

// Map a browser language tag to one of the supported UI languages.
const browserLanguages = {
  'zh-tw': 'zh-TW', 'zh-hk': 'zh-TW', 'zh-mo': 'zh-TW',
  zh: 'zh-CN', en: 'en', ja: 'ja', ko: 'ko', es: 'es', fr: 'fr',
};

function browserLanguage() {
  const tags = globalThis.navigator?.languages ?? [globalThis.navigator?.language];
  for (const tag of tags) {
    if (typeof tag !== 'string') continue;
    const lower = tag.toLowerCase();
    if (Object.hasOwn(browserLanguages, lower)) return browserLanguages[lower];
    const base = lower.split('-')[0];
    if (Object.hasOwn(browserLanguages, base)) return browserLanguages[base];
  }
  return 'zh-CN';
}

function currentLanguage() {
  const requested = requestedLanguage(globalThis.location && new URLSearchParams(location.search).get('lang'));
  if (requested) {
    try { localStorage.setItem(preferenceKey, requested); } catch {}
    return requested;
  }
  try {
    const saved = localStorage.getItem(preferenceKey);
    if (Object.hasOwn(languages, saved)) return saved;
  } catch {}
  return browserLanguage();
}

export const language = currentLanguage();
if (globalThis.document) document.documentElement.lang = language;

export function translate(catalog, key, vars = {}) {
  const template = catalog[language]?.[key] ?? catalog['zh-CN']?.[key] ?? key;
  return template.replace(/\{([\w]+)\}/g, (match, name) => Object.hasOwn(vars, name) ? String(vars[name]) : match);
}

export function formatDate(value) {
  const date = parseCalendarDate(value);
  return date ? new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'UTC' }).format(date) : value;
}

export function formatDateInput(iso, lang = language) {
  const date = parseCalendarDate(iso);
  if (!date) return iso ?? '';
  const y = String(date.getUTCFullYear()).padStart(4, '0');
  const m = date.getUTCMonth() + 1;
  const d = date.getUTCDate();
  const mm = String(m).padStart(2, '0');
  const dd = String(d).padStart(2, '0');
  if (lang === 'zh-CN' || lang === 'zh-TW') return `${y}年${m}月${d}日`;
  if (lang === 'ja') return `${y}年${mm}月${dd}日`;
  if (lang === 'ko') return `${y}.${mm}.${dd}`;
  if (lang === 'es' || lang === 'fr') return `${dd}/${mm}/${y}`;
  return `${y}/${mm}/${dd}`;
}

export function parseDateInput(value, lang = language) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  let match;
  let iso = null;
  if ((match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw))) {
    iso = `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
  } else if ((match = /^(\d{4})年(\d{1,2})月(\d{1,2})日?$/.exec(raw))) {
    iso = `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
  } else if ((lang === 'es' || lang === 'fr') && (match = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/.exec(raw))) {
    iso = `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  } else if ((match = /^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/.exec(raw))) {
    iso = `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
  }
  return iso && parseCalendarDate(iso) ? iso : null;
}

export function normalizeTimeInput(value) {
  const raw = String(value ?? '').trim();
  const match = /^(\d{1,2}):(\d{2})$/.exec(raw);
  return match ? `${match[1].padStart(2, '0')}:${match[2]}` : raw;
}

export function installLanguagePicker(select) {
  for (const [code, name] of Object.entries(languages)) {
    const option = new Option(name, code);
    option.lang = code;
    select.add(option);
  }
  select.value = language;
  select.addEventListener('change', () => {
    const url = new URL(location.href);
    try {
      localStorage.setItem(preferenceKey, select.value);
      url.searchParams.delete('lang');
    } catch {
      url.searchParams.set('lang', select.value);
    }
    if (url.href === location.href) location.reload();
    else location.assign(url);
  });
}

export function schoolName(school) {
  const localized = school.names?.[language] || school[`${language}_name`];
  if (localized) return localized;
  return language.startsWith('zh') ? (school.name || school.english_name) : (school.english_name || school.name);
}

const regions = {
  'zh-TW': ['中國內地', '中國香港', '中國澳門', '中國臺灣', '亞洲', '北美洲', '歐洲', '大洋洲', '非洲', '南美洲'],
  en: ['Mainland China', 'Hong Kong, China', 'Macao, China', 'Taiwan, China', 'Asia', 'North America', 'Europe', 'Oceania', 'Africa', 'South America'],
  ja: ['中国本土', '中国香港', '中国マカオ', '中国台湾', 'アジア', '北米', 'ヨーロッパ', 'オセアニア', 'アフリカ', '南米'],
  ko: ['중국 본토', '중국 홍콩', '중국 마카오', '중국 대만', '아시아', '북아메리카', '유럽', '오세아니아', '아프리카', '남아메리카'],
  es: ['China continental', 'Hong Kong, China', 'Macao, China', 'Taiwán, China', 'Asia', 'América del Norte', 'Europa', 'Oceanía', 'África', 'América del Sur'],
  fr: ['Chine continentale', 'Hong Kong, Chine', 'Macao, Chine', 'Taïwan, Chine', 'Asie', 'Amérique du Nord', 'Europe', 'Océanie', 'Afrique', 'Amérique du Sud'],
};
const regionKeys = ['中国内地', '中国香港', '中国澳门', '中国台湾', '亚洲', '北美洲', '欧洲', '大洋洲', '非洲', '南美洲'];

export function regionName(region) {
  return regions[language]?.[regionKeys.indexOf(region)] ?? region;
}

export function areaName(school) {
  if (!school.area) return regionName(school.region);
  if (school.region !== '中国内地' && school.region.startsWith('中国')) return regionName(school.region);
  return language.startsWith('zh') ? school.area.name : school.area.en;
}

export function normalizeSchoolQuery(value) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    .replace(/[’‘]/g,"'").trim().replace(/\s+/g,' ');
}

export function schoolKeywords(school) {
  const variants = {'美国':'USA US United States of America','英国':'UK Britain Great Britain',
    '日本':'日本 Japan','韩国':'한국 대한민국 Korea','德国':'Deutschland','法国':'France',
    '荷兰':'Nederland','墨西哥':'México','巴西':'Brasil','新西兰':'NZ Aotearoa'};
  return normalizeSchoolQuery([school.id, school.name, school.english_name, ...school.aliases,
    school.region, regionName(school.region), school.area?.name, school.area?.en, variants[school.area?.name],
    school.region === '中国内地' ? 'Mainland China' : ''].join(' '));
}
