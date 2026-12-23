// Client-only related follow-up questions generated strictly from verified per-school data (Day 52).
// Zero backend changes, zero fabricated facts, zero external requests.

import { createFoldButton, readUiPrefs } from './qa-prefs.js';

export const MAX_RELATED_QUESTIONS = 3;

const cache = new Map();

function normalizeText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\s？?！!。,.，、：:“”"'()（）【】[\]·]+/g, '');
}

function labelsFor(language) {
  const lang = String(language || 'zh-CN').toLowerCase();
  if (lang === 'zh-tw') return { title: '相關問題', aria: '相關問題推薦', group: 'tw' };
  if (lang.startsWith('zh')) return { title: '相关问题', aria: '相关问题推荐', group: 'zh' };
  return { title: 'Related questions', aria: 'Suggested follow-up questions', group: 'en' };
}

function inferAskedTopics(question) {
  const q = String(question || '').toLowerCase();
  const topics = new Set();
  if (/图书馆|开馆|闭馆|馆藏|library/.test(q)) topics.add('library');
  if (/食堂|饭堂|吃饭|canteen|dining/.test(q)) topics.add('canteen');
  if (/咖啡|甜品|cafe|coffee/.test(q)) topics.add('cafe');
  if (/校外|餐馆|饭店|restaurant|off-campus/.test(q)) topics.add('off_campus');
  if (/校历|寒假|暑假|放假|开课|开学|元旦|calendar|semester|break/.test(q)) topics.add('calendar');
  if (/交通|地铁|公交|transit|transport|bus|metro/.test(q)) topics.add('transit');
  if (/宿舍|寝室|住宿|dorm|housing/.test(q)) topics.add('dorm');
  if (/校园卡|一卡通|campus card/.test(q)) topics.add('card');
  if (/教务|选课|academic/.test(q)) topics.add('academic');
  if (/办事|指南|service/.test(q)) topics.add('service');
  if (/门户|portal/.test(q)) topics.add('portal');
  if (/就业|career/.test(q)) topics.add('career');
  if (/官网|主页|网站|website|official site/.test(q)) topics.add('official');
  return topics;
}

function hasNonEmptyArray(value) {
  return Array.isArray(value) && value.length > 0;
}

function cleanEventName(events) {
  if (!events || typeof events !== 'object') return '';
  const keys = Object.keys(events).sort();
  for (const date of keys) {
    const raw = String(events[date] || '').trim();
    if (raw && raw.length <= 12) return raw;
  }
  return '';
}

function makeText(group, topic, name, extra = '') {
  if (group === 'en') {
    const map = {
      canteen: ['Canteen', `Which verified canteens are near ${name}?`],
      library: ['Library', `What are ${name}'s library opening hours?`],
      calendar: ['Calendar', extra ? `When is ${extra} at ${name}?` : `What are the upcoming academic calendar dates at ${name}?`],
      transit: ['Transit', `Where can I find ${name}'s official transit info?`],
      dorm: ['Housing', `Where can I find ${name}'s official housing info?`],
      card: ['Campus card', `Where is ${name}'s campus card service portal?`],
      academic: ['Academics', `Where is ${name}'s academic affairs portal?`],
      cafe: ['Cafe', `Which verified cafes are near ${name}?`],
      off_campus: ['Dining', `Which verified off-campus dining spots are near ${name}?`],
      service: ['Services', `Where is ${name}'s student service guide?`],
      portal: ['Portal', `Where is ${name}'s campus portal?`],
      career: ['Career', `Where is ${name}'s career center website?`],
      official: ['Official site', `Where is ${name}'s official website?`],
      calendar_link: ['Calendar', `Where is ${name}'s official academic calendar link?`],
      library_link: ['Library', `Where is ${name}'s official library website?`],
    };
    const [label, question] = map[topic] || [];
    return label ? { topic: topic.replace(/_link$/, ''), label, question } : null;
  }
  if (group === 'tw') {
    const map = {
      canteen: ['食堂', `${name}附近有哪些已核實食堂？`],
      library: ['圖書館', `${name}圖書館開放時間是幾點？`],
      calendar: ['校曆', extra ? `${name}「${extra}」是什麼時候？` : `${name}校曆接下來有哪些重要日期？`],
      transit: ['交通', `${name}的官方交通資訊入口在哪裡？`],
      dorm: ['宿舍', `${name}的官方宿舍資訊入口在哪裡？`],
      card: ['校園卡', `${name}校園卡服務怎麼辦理？`],
      academic: ['教務', `${name}教務系統入口在哪裡？`],
      cafe: ['咖啡', `${name}附近有哪些已核實咖啡甜品去處？`],
      off_campus: ['校外', `${name}校外有哪些已核實餐館？`],
      service: ['辦事', `${name}辦事指南在哪裡查？`],
      portal: ['門戶', `${name}資訊門戶入口在哪裡？`],
      career: ['就業', `${name}學生就業指導中心入口在哪裡？`],
      official: ['官網', `${name}官網在哪裡？`],
      calendar_link: ['校曆', `${name}官方校曆入口在哪裡？`],
      library_link: ['圖書館', `${name}官方圖書館入口在哪裡？`],
    };
    const [label, question] = map[topic] || [];
    return label ? { topic: topic.replace(/_link$/, ''), label, question } : null;
  }
  const map = {
    canteen: ['食堂', `${name}附近有哪些已核实食堂？`],
    library: ['图书馆', `${name}图书馆开放时间是几点？`],
    calendar: ['校历', extra ? `${name}「${extra}」是什么时候？` : `${name}校历接下来有哪些重要日期？`],
    transit: ['交通', `${name}的官方交通信息入口在哪里？`],
    dorm: ['宿舍', `${name}的官方宿舍信息入口在哪里？`],
    card: ['校园卡', `${name}校园卡服务怎么办理？`],
    academic: ['教务', `${name}教务系统入口在哪里？`],
    cafe: ['咖啡', `${name}附近有哪些已核实咖啡甜品去处？`],
    off_campus: ['校外', `${name}校外有哪些已核实餐馆？`],
    service: ['办事', `${name}办事指南在哪里查？`],
    portal: ['门户', `${name}信息门户入口在哪里？`],
    career: ['就业', `${name}学生就业指导中心入口在哪里？`],
    official: ['官网', `${name}官网在哪里？`],
    calendar_link: ['校历', `${name}官方校历入口在哪里？`],
    library_link: ['图书馆', `${name}官方图书馆入口在哪里？`],
  };
  const [label, question] = map[topic] || [];
  return label ? { topic: topic.replace(/_link$/, ''), label, question } : null;
}

export function buildRelatedQuestions(school, verifiedData, askedQuestion, options = {}) {
  const schoolId = String(school?.id || '').trim();
  const schoolName = String(school?.name || schoolId).trim();
  if (!schoolId || !schoolName) return [];

  const max = Number.isFinite(options.max) && options.max > 0 ? Math.min(MAX_RELATED_QUESTIONS, Math.floor(options.max)) : MAX_RELATED_QUESTIONS;
  const { group } = labelsFor(options.language);
  const askedNorm = normalizeText(askedQuestion);
  const askedTopics = inferAskedTopics(askedQuestion);
  const extraExcluded = new Set();
  if (options.exclude instanceof Set || Array.isArray(options.exclude)) {
    for (const q of options.exclude) extraExcluded.add(normalizeText(q));
  }

  const dashboard = verifiedData?.dashboard || {};
  const hub = verifiedData?.hub || {};
  const food = verifiedData?.food || {};
  const foodCats = food.verified === true && food.categories && typeof food.categories === 'object' ? food.categories : {};
  const links = Array.isArray(hub.official_links) ? hub.official_links : [];
  const linkTitles = links.map(l => String(l?.title || ''));
  const hasLink = (re) => linkTitles.some(t => re.test(t));

  const candidates = [];
  const add = (key, extra = '') => {
    const item = makeText(group, key, schoolName, extra);
    if (item) candidates.push({ ...item, schoolId });
  };

  // Strict verified-data-only order (zero fabrication, zero cross-school padding).
  if (hasNonEmptyArray(foodCats.canteen)) add('canteen');
  if (hasNonEmptyArray(dashboard.libraries)) add('library');
  if (dashboard.events && typeof dashboard.events === 'object' && Object.keys(dashboard.events).length > 0) {
    add('calendar', cleanEventName(dashboard.events));
  }
  if (hasLink(/交通|transit|transport/i)) add('transit');
  if (hasLink(/宿舍|dorm|housing/i)) add('dorm');
  if (hasLink(/校园卡|campus card/i)) add('card');
  if (hasLink(/教务|academic/i)) add('academic');
  if (hasNonEmptyArray(foodCats.cafe)) add('cafe');
  if (hasNonEmptyArray(foodCats.off_campus)) add('off_campus');
  if (hasLink(/办事|service guide/i)) add('service');
  if (hasLink(/门户|portal/i)) add('portal');
  if (hasLink(/就业|career/i)) add('career');
  if (!hasNonEmptyArray(dashboard.libraries) && hasLink(/图书馆|library/i)) add('library_link');
  if (!(dashboard.events && Object.keys(dashboard.events).length > 0) && hasLink(/校历|日历|calendar/i)) add('calendar_link');
  if (hasLink(/官网|official/i)) add('official');

  const seenQuestions = new Set();
  const seenTopics = new Set();
  const out = [];
  for (const item of candidates) {
    const normQ = normalizeText(item.question);
    if (!normQ) continue;
    if (normQ === askedNorm || extraExcluded.has(normQ)) continue;
    if (askedTopics.has(item.topic)) continue;
    if (seenQuestions.has(normQ) || seenTopics.has(item.topic)) continue;
    seenQuestions.add(normQ);
    seenTopics.add(item.topic);
    out.push(item);
    if (out.length >= max) break;
  }
  return out;
}

async function fetchJsonSafe(url, fetchImpl) {
  try {
    const res = await fetchImpl(url);
    if (!res?.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function loadSchoolVerifiedData(schoolId, language = 'zh-CN', fetchImpl = globalThis.fetch) {
  const id = String(schoolId || '').trim();
  if (!id || typeof fetchImpl !== 'function') return { dashboard: null, hub: null, food: null };
  const lang = String(language || 'zh-CN');
  const cacheKey = `${id}\0${lang}`;
  if (cache.has(cacheKey)) return cache.get(cacheKey);
  const encoded = encodeURIComponent(id);
  const [dashboard, hub, food] = await Promise.all([
    fetchJsonSafe(`/campus/dashboard/${encoded}`, fetchImpl),
    fetchJsonSafe(`/campus/hub/${encoded}?lang=${encodeURIComponent(lang)}`, fetchImpl),
    fetchJsonSafe(`/campus/food/${encoded}`, fetchImpl),
  ]);
  const data = { dashboard, hub, food };
  if (dashboard || hub || food) cache.set(cacheKey, data);
  return data;
}

export async function mountRelatedQuestions(container, school, askedQuestion, options = {}) {
  if (!container || !school?.id) return null;
  const language = options.language || 'zh-CN';
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const onSelect = typeof options.onSelect === 'function' ? options.onSelect : () => {};
  const verifiedData = options.verifiedData ?? await loadSchoolVerifiedData(school.id, language, fetchImpl);
  if (!container.isConnected && options.requireConnected !== false) return null;

  const items = buildRelatedQuestions(school, verifiedData, askedQuestion, {
    language,
    max: options.max,
    exclude: options.exclude,
  });
  if (!items.length) return null;

  const text = labelsFor(language);
  const wrap = document.createElement('div');
  wrap.className = 'related-questions';
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', text.aria);
  wrap.dataset.schoolId = school.id;

  const head = document.createElement('div');
  head.className = 'rq-head';

  const title = document.createElement('span');
  title.className = 'rq-title';
  title.textContent = text.title;

  const list = document.createElement('div');
  list.className = 'rq-list';

  const foldBtn = createFoldButton(document, 'relatedOpen', {
    collapse: text.group === 'en' ? 'Collapse' : '收起',
    expand: text.group === 'en' ? 'Expand' : '展开',
  }, {
    storage: options.storage ?? globalThis.localStorage,
    className: 'rq-toggle',
    onSync: (open) => {
      list.hidden = !open;
      wrap.classList.toggle('is-collapsed', !open);
    },
  });
  head.append(title, foldBtn);

  for (const item of items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'rq-btn';
    btn.dataset.topic = item.topic;
    btn.dataset.schoolId = item.schoolId;

    const tag = document.createElement('span');
    tag.className = 'rq-topic';
    tag.textContent = item.label;

    const qText = document.createElement('span');
    qText.className = 'rq-text';
    qText.textContent = item.question;

    btn.append(tag, qText);
    btn.addEventListener('click', () => onSelect(item));
    list.append(btn);
  }

  wrap.append(head, list);
  list.hidden = !readUiPrefs(options.storage ?? globalThis.localStorage).relatedOpen;
  wrap.classList.toggle('is-collapsed', list.hidden);
  container.append(wrap);
  return wrap;
}
