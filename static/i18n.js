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
  if (language === 'en') return school.english_name || school.name;
  if (language === 'zh-CN') return school.name || school.english_name;
  const localized = school.names?.[language] || school[`${language}_name`];
  if (localized) return localized;
  if (language === 'zh-TW') return school.name || school.english_name;
  if (school.names?.native) return school.names.native;
  return school.region?.startsWith('中国') ? (school.name || school.english_name) : (school.english_name || school.name);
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

const areaNames = {
  'zh-TW': {'北京':'北京','上海':'上海','天津':'天津','重庆':'重慶','广东':'廣東','浙江':'浙江','江苏':'江蘇','安徽':'安徽','湖北':'湖北','四川':'四川','陕西':'陝西','黑龙江':'黑龍江','福建':'福建','山东':'山東','吉林':'吉林','辽宁':'遼寧','甘肃':'甘肅','美国':'美國','加拿大':'加拿大','墨西哥':'墨西哥','英国':'英國','瑞士':'瑞士','德国':'德國','法国':'法國','荷兰':'荷蘭','日本':'日本','新加坡':'新加坡','韩国':'韓國','印度':'印度','马来西亚':'馬來西亞','澳大利亚':'澳洲','新西兰':'紐西蘭','南非':'南非','肯尼亚':'肯亞','巴西':'巴西','阿根廷':'阿根廷','智利':'智利'},
  ja: {'北京':'北京','上海':'上海','天津':'天津','重庆':'重慶','广东':'広東','浙江':'浙江','江苏':'江蘇','安徽':'安徽','湖北':'湖北','四川':'四川','陕西':'陝西','黑龙江':'黒竜江','福建':'福建','山东':'山東','吉林':'吉林','辽宁':'遼寧','甘肃':'甘粛','美国':'アメリカ','加拿大':'カナダ','墨西哥':'メキシコ','英国':'イギリス','瑞士':'スイス','德国':'ドイツ','法国':'フランス','荷兰':'オランダ','日本':'日本','新加坡':'シンガポール','韩国':'韓国','印度':'インド','马来西亚':'マレーシア','澳大利亚':'オーストラリア','新西兰':'ニュージーランド','南非':'南アフリカ','肯尼亚':'ケニア','巴西':'ブラジル','阿根廷':'アルゼンチン','智利':'チリ'},
  ko: {'北京':'베이징','上海':'상하이','天津':'톈진','重庆':'충칭','广东':'광둥','浙江':'저장','江苏':'장쑤','安徽':'안후이','湖北':'후베이','四川':'쓰촨','陕西':'산시','黑龙江':'헤이룽장','福建':'푸젠','山东':'산둥','吉林':'지린','辽宁':'랴오닝','甘肃':'간쑤','美国':'미국','加拿大':'캐나다','墨西哥':'멕시코','英国':'영국','瑞士':'스위스','德国':'독일','法国':'프랑스','荷兰':'네덜란드','日本':'일본','新加坡':'싱가포르','韩国':'한국','印度':'인도','马来西亚':'말레이시아','澳大利亚':'호주','新西兰':'뉴질랜드','南非':'남아프리카 공화국','肯尼亚':'케냐','巴西':'브라질','阿根廷':'아르헨티나','智利':'칠레'},
  es: {'美国':'Estados Unidos','加拿大':'Canadá','墨西哥':'México','英国':'Reino Unido','瑞士':'Suiza','德国':'Alemania','法国':'Francia','荷兰':'Países Bajos','日本':'Japón','新加坡':'Singapur','韩国':'Corea del Sur','印度':'India','马来西亚':'Malasia','澳大利亚':'Australia','新西兰':'Nueva Zelanda','南非':'Sudáfrica','肯尼亚':'Kenia','巴西':'Brasil','阿根廷':'Argentina','智利':'Chile'},
  fr: {'美国':'États-Unis','加拿大':'Canada','墨西哥':'Mexique','英国':'Royaume-Uni','瑞士':'Suisse','德国':'Allemagne','法国':'France','荷兰':'Pays-Bas','日本':'Japon','新加坡':'Singapour','韩国':'Corée du Sud','印度':'Inde','马来西亚':'Malaisie','澳大利亚':'Australie','新西兰':'Nouvelle-Zélande','南非':'Afrique du Sud','肯尼亚':'Kenya','巴西':'Brésil','阿根廷':'Argentine','智利':'Chili'},
};

export function areaName(school) {
  if (!school.area) return regionName(school.region);
  if (school.region !== '中国内地' && school.region.startsWith('中国')) return regionName(school.region);
  return areaNames[language]?.[school.area.name] ?? (language.startsWith('zh') ? school.area.name : school.area.en);
}

export function normalizeSchoolQuery(value) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    .replace(/[’‘]/g,"'").trim().replace(/\s+/g,' ');
}

export function schoolKeywords(school) {
  const variants = {'美国':'USA US United States of America','英国':'UK Britain Great Britain',
    '日本':'日本 Japan','韩国':'한국 대한민국 Korea','德国':'Deutschland','法国':'France',
    '荷兰':'Nederland','墨西哥':'México','巴西':'Brasil','新西兰':'NZ Aotearoa'};
  return normalizeSchoolQuery([school.id, school.name, school.english_name, ...Object.values(school.names || {}), ...school.aliases,
    school.region, regionName(school.region), school.area?.name, school.area?.en, areaName(school), variants[school.area?.name],
    school.region === '中国内地' ? 'Mainland China' : ''].join(' '));
}
