import { mountGdutClassTimes } from './timetable-gdut.js';
import { mountGdutLibrary } from './gdut-library.js';
import { mountGdutCalendar } from './gdut-calendar.js';
import { mountGdutResources } from './gdut-resources.js';
import { mountGdutAid } from './gdut-aid.js';
import { mountScauFoodCard, mountGdufsFoodCard, mountJnuFoodCard, mountScnuFoodCard, mountSzuFoodCard, mountSustechFoodCard, mountZjuFoodCard, mountNjuFoodCard, mountWhuFoodCard, mountUstcFoodCard, mountHustFoodCard, mountFudanFoodCard, mountSjtuFoodCard, mountTongjiFoodCard, mountEcnuFoodCard, mountPkuFoodCard, mountTsinghuaFoodCard, mountRucFoodCard, mountBuaaFoodCard, mountBnuFoodCard, mountBitCnFoodCard, mountCauFoodCard, mountXjtuFoodCard, mountHitFoodCard, mountNankaiFoodCard, mountTjuFoodCard, mountXmuFoodCard, mountScuFoodCard, mountSduFoodCard, mountJluFoodCard, mountLzuFoodCard, mountCquFoodCard, mountDlutFoodCard, mountNwpuFoodCard, mountUestcFoodCard, mountCuhkFoodCard, mountHkuFoodCard, mountHkustFoodCard, mountPolyuFoodCard, mountUmacauFoodCard, mountNtuTaiwanFoodCard, mountNusFoodCard, mountNtuSgFoodCard, mountOxfordFoodCard, mountCambridgeFoodCard, mountStanfordFoodCard, mountMitFoodCard, mountHarvardFoodCard, mountCaltechFoodCard, mountColumbiaFoodCard, mountCornellFoodCard, mountPrincetonFoodCard, mountYaleFoodCard, mountTokyoFoodCard, mountKyotoUFoodCard, mountKaistFoodCard, mountSnuFoodCard, mountYonseiFoodCard, mountUChicagoFoodCard, mountBerkeleyFoodCard, mountUclaFoodCard, mountUPennFoodCard, mountTorontoFoodCard, mountUBCFoodCard, mountMcGillFoodCard, mountUWaterlooFoodCard, mountUCLFoodCard, mountImperialFoodCard, mountETHZurichFoodCard, mountMelbourneFoodCard, mountUSydFoodCard, mountNYUFoodCard, mountUMichFoodCard, mountEdinburghFoodCard, mountBrownFoodCard, mountDartmouthFoodCard, mountAnuFoodCard, mountLseFoodCard, mountKclFoodCard, mountUnswFoodCard, mountWasedaFoodCard, mountKeioFoodCard, mountTumFoodCard, mountEpflFoodCard, mountIitBombayFoodCard, mountSorbonneFoodCard, mountTudelftFoodCard, mountUbaFoodCard, mountUchileFoodCard, mountUmMyFoodCard, mountUnamFoodCard, mountUoaNzFoodCard, mountUonbiFoodCard, mountUspFoodCard, mountWitsFoodCard, mountUctFoodCard } from './gdut-food.js';
import { fillPicker } from "./school-atlas.js";
import { isFavorite, toggleFavorite, updateFavoriteButton } from "./school-favorites.js";
import { mountBento, exampleQuestions } from "./bento.js";
import { recordStamp } from "./passport.js";
import { mountFoodShelf } from "./food-shelf.js";
import { mountFoodLot } from "./food-lot.js";
import { hubCopy, hubTopicLabel } from './campus-hub-copy.js';
import { areaName, installLanguagePicker, language, regionName, schoolName, translate } from './i18n.js';
import { plannerCopy } from './planner-copy.js';

const t = (key, vars) => translate(hubCopy, key, vars);
const tp = (key, vars) => translate(plannerCopy, key, vars);
const $ = id => document.getElementById(id);

for (const node of document.querySelectorAll('[data-copy]')) node.textContent = tp(node.dataset.copy);
for (const node of document.querySelectorAll('[data-label]')) node.setAttribute('aria-label', tp(node.dataset.label));
for (const node of document.querySelectorAll('[data-hub]')) node.textContent = t(node.dataset.hub);
installLanguagePicker($('planner-language'));

const statusEl = $('hub-status');
const loadingEl = $('hub-loading');
const contentEl = $('hub-content');
const backWrap = $('hub-back-wrap');

function safeHttpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function makeEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function externalLink(href, label, className) {
  const a = makeEl('a', className, label);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}

function schoolIdFromPath(pathname) {
  const match = /^\/campus\/([A-Za-z0-9_-]+)\/?$/.exec(pathname);
  return match ? match[1] : null;
}

function renderHub(data) {
  const display = schoolName(data) || data.display_name || data.name || data.id;
  document.title = `${display} · ${t('titleSuffix')}`;
  $('hub-name').textContent = display;

  const favBtn = $('hub-fav-btn');
  if (favBtn) {
    updateFavoriteButton(favBtn, {
      schoolLabel: display,
      favorited: isFavorite(globalThis.localStorage, data.id),
      showText: true,
    });
    favBtn.onclick = () => {
      const { favorited } = toggleFavorite(globalThis.localStorage, data.id);
      updateFavoriteButton(favBtn, { schoolLabel: display, favorited, showText: true });
    };
    favBtn.hidden = false;
  }

  const metaParts = [regionName(data.region)];
  if (data.area) {
    const areaLabel = areaName(data);
    if (areaLabel && areaLabel !== metaParts[0]) metaParts.push(areaLabel);
  }
  if (data.english_name && data.english_name !== display) metaParts.push(data.english_name);
  $('hub-subtitle').textContent = metaParts.join(' · ');

  if (Array.isArray(data.aliases) && data.aliases.length) {
    $('hub-aliases').textContent = `${t('aliasesLabel')}: ${data.aliases.join(' / ')}`;
    $('hub-aliases').hidden = false;
  }

  const encoded = encodeURIComponent(data.id);
  const actions = $('hub-actions');
  const campusLink = makeEl('a', 'primary', t('openCampus'));
  campusLink.href = `/campus?school=${encoded}`;
  const plannerLink = makeEl('a', '', t('openPlanner'));
  plannerLink.href = `/planner?school=${encoded}`;
  const degreeLink = makeEl('a', '', t('openDegree'));
  degreeLink.href = `/degree?school=${encoded}`;
  const chatLink = makeEl('a', '', t('openChat'));
  chatLink.href = `/?school=${encoded}`;
  actions.replaceChildren(campusLink, plannerLink, degreeLink, chatLink);

  // Sync top nav links and /watch link to preserve the school scope
  for (const link of document.querySelectorAll('header nav a')) {
    if (['/campus', '/planner', '/degree', '/books', '/life', '/learn', '/studio', '/'].includes(link.pathname)) {
      link.href = `${link.pathname}?school=${encoded}`;
    }
  }
  const watchLink = document.querySelector('#hub-content a[href="/watch"]');
  if (watchLink) watchLink.href = `/watch?school=${encoded}`;

  // Library hours (verified only)
  const hoursBody = $('hub-hours-body');
  const hoursUrl = data.library_hours && safeHttpsUrl(data.library_hours.url);
  if (hoursUrl) {
    const desc = makeEl('p', 'section-note', data.library_hours.description || '');
    const cta = externalLink(hoursUrl, `${t('openHoursLink')} ↗`, 'hub-card-cta');
    hoursBody.replaceChildren(desc, cta);
  } else {
    hoursBody.replaceChildren(makeEl('p', 'empty', t('hoursUnverified')));
  }

  // Calendar (verified only)
  const calendarBody = $('hub-calendar-body');
  const calendarUrl = data.calendar && safeHttpsUrl(data.calendar.url);
  if (calendarUrl) {
    const desc = makeEl('p', 'section-note', data.calendar.description || '');
    const cta = externalLink(calendarUrl, `${t('openCalendarLink')} ↗`, 'hub-card-cta');
    calendarBody.replaceChildren(desc, cta);
  } else {
    calendarBody.replaceChildren(makeEl('p', 'empty', t('calendarUnverified')));
  }

  // Recent news (verified only)
  const newsBody = $('hub-news-body');
  const newsParts = [];
  if (data.news && Array.isArray(data.news.highlights) && data.news.highlights.length) {
    const ul = makeEl('ul', 'hub-news-list');
    for (const item of data.news.highlights) {
      const url = safeHttpsUrl(item.url);
      if (!url) continue;
      const li = makeEl('li', 'hub-news-item');
      li.append(externalLink(url, `${item.title} ↗`));
      ul.append(li);
    }
    if (ul.childElementCount) newsParts.push(ul);
  }
  const newsCenterUrl = data.news && safeHttpsUrl(data.news.center_url);
  if (newsCenterUrl) {
    newsParts.push(externalLink(newsCenterUrl, `${t('newsCenter')} ↗`, 'hub-card-cta'));
  }
  if (newsParts.length) newsBody.replaceChildren(...newsParts);
  else newsBody.replaceChildren(makeEl('p', 'empty', t('newsUnverified')));

  // Official links list
  const linksList = $('hub-links-list');
  const linksFrag = document.createDocumentFragment();
  for (const link of Array.isArray(data.official_links) ? data.official_links : []) {
    const href = safeHttpsUrl(link.url);
    if (!href) continue;
    const li = makeEl('li');
    const a = externalLink(href, undefined, 'hub-link-card');
    const tag = makeEl('span', 'hub-topic-tag', hubTopicLabel(link.topic, language));
    const title = makeEl('span', 'hub-link-title', `${link.title} ↗`);
    const desc = makeEl('span', 'hub-link-desc', link.description || '');
    a.append(tag, title, desc);
    li.append(a);
    linksFrag.append(li);
  }
  linksList.replaceChildren(linksFrag);

  loadingEl.hidden = true;
  contentEl.hidden = false;
  backWrap.hidden = false;
}

async function init() {
  const id = schoolIdFromPath(location.pathname);
  if (!id) {
    loadingEl.hidden = true;
    statusEl.textContent = t('notFound');
    backWrap.hidden = false;
    return;
  }
  statusEl.textContent = t('loading');
  try {
    const response = await fetch(`/campus/hub/${encodeURIComponent(id)}?lang=${encodeURIComponent(language)}`);
    if (response.status === 404) {
      loadingEl.hidden = true;
      statusEl.textContent = t('notFound');
      backWrap.hidden = false;
      return;
    }
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const data = await response.json();
    statusEl.textContent = '';
    renderHub(data);
    if (id === 'scau') mountScauFoodCard($('scau-food'));
    if (id === 'gdufs') mountGdufsFoodCard($('gdufs-food'));
    if (id === 'jnu') mountJnuFoodCard($('jnu-food'));
    if (id === 'scnu') mountScnuFoodCard($('scnu-food'));
    if (id === 'szu') mountSzuFoodCard($('szu-food'));
    if (id === 'sustech') mountSustechFoodCard($('sustech-food'));
    if (id === 'zju') mountZjuFoodCard($('zju-food'));
    if (id === 'nju') mountNjuFoodCard($('nju-food'));
    if (id === 'whu') mountWhuFoodCard($('whu-food'));
    if (id === 'ustc') mountUstcFoodCard($('ustc-food'));
    if (id === 'hust') mountHustFoodCard($('hust-food'));
    if (id === 'fudan') mountFudanFoodCard($('fudan-food'));
    if (id === 'sjtu') mountSjtuFoodCard($('sjtu-food'));
    if (id === 'tongji') mountTongjiFoodCard($('tongji-food'));
    if (id === 'ecnu') mountEcnuFoodCard($('ecnu-food'));
    if (id === 'pku') mountPkuFoodCard($('pku-food'));
    if (id === 'tsinghua') mountTsinghuaFoodCard($('tsinghua-food'));
    if (id === 'ruc') mountRucFoodCard($('ruc-food'));
    if (id === 'buaa') mountBuaaFoodCard($('buaa-food'));
    if (id === 'bnu') mountBnuFoodCard($('bnu-food'));
    if (id === 'bit-cn') mountBitCnFoodCard($('bit-cn-food'));
    if (id === 'cau') mountCauFoodCard($('cau-food'));
    if (id === 'xjtu') mountXjtuFoodCard($('xjtu-food'));
    if (id === 'hit') mountHitFoodCard($('hit-food'));
    if (id === 'nankai') mountNankaiFoodCard($('nankai-food'));
    if (id === 'tju') mountTjuFoodCard($('tju-food'));
    if (id === 'xmu') mountXmuFoodCard($('xmu-food'));
    if (id === 'scu') mountScuFoodCard($('scu-food'));
    if (id === 'sdu') mountSduFoodCard($('sdu-food'));
    if (id === 'jlu') mountJluFoodCard($('jlu-food'));
    if (id === 'lzu') mountLzuFoodCard($('lzu-food'));
    if (id === 'cqu') mountCquFoodCard($('cqu-food'));
    if (id === 'dlut') mountDlutFoodCard($('dlut-food'));
    if (id === 'nwpu') mountNwpuFoodCard($('nwpu-food'));
    if (id === 'uestc') mountUestcFoodCard($('uestc-food'));
    if (id === 'cuhk') mountCuhkFoodCard($('cuhk-food'));
    if (id === 'hku') mountHkuFoodCard($('hku-food'));
    if (id === 'hkust') mountHkustFoodCard($('hkust-food'));
    if (id === 'polyu') mountPolyuFoodCard($('polyu-food'));
    if (id === 'umacau') mountUmacauFoodCard($('umacau-food'));
    if (id === 'ntu-taiwan') mountNtuTaiwanFoodCard($('ntu-taiwan-food'));
    if (id === 'nus') mountNusFoodCard($('nus-food'));
    if (id === 'ntu-sg') mountNtuSgFoodCard($('ntu-sg-food'));
    if (id === 'oxford') mountOxfordFoodCard($('oxford-food'));
    if (id === 'cambridge') mountCambridgeFoodCard($('cambridge-food'));
    if (id === 'stanford') mountStanfordFoodCard($('stanford-food'));
    if (id === 'mit') mountMitFoodCard($('mit-food'));
    if (id === 'harvard') mountHarvardFoodCard($('harvard-food'));
    if (id === 'caltech') mountCaltechFoodCard($('caltech-food'));
    if (id === 'columbia') mountColumbiaFoodCard($('columbia-food'));
    if (id === 'cornell') mountCornellFoodCard($('cornell-food'));
    if (id === 'princeton') mountPrincetonFoodCard($('princeton-food'));
    if (id === 'yale') mountYaleFoodCard($('yale-food'));
    if (id === 'tokyo') mountTokyoFoodCard($('tokyo-food'));
    if (id === 'kyoto-u') mountKyotoUFoodCard($('kyoto-u-food'));
    if (id === 'kaist') mountKaistFoodCard($('kaist-food'));
    if (id === 'snu') mountSnuFoodCard($('snu-food'));
    if (id === 'yonsei') mountYonseiFoodCard($('yonsei-food'));
    if (id === 'uchicago') mountUChicagoFoodCard($('uchicago-food'));
    if (id === 'berkeley') mountBerkeleyFoodCard($('berkeley-food'));
    if (id === 'ucla') mountUclaFoodCard($('ucla-food'));
    if (id === 'upenn') mountUPennFoodCard($('upenn-food'));
    if (id === 'toronto') mountTorontoFoodCard($('toronto-food'));
    if (id === 'ubc') mountUBCFoodCard($('ubc-food'));
    if (id === 'mcgill') mountMcGillFoodCard($('mcgill-food'));
    if (id === 'uwaterloo') mountUWaterlooFoodCard($('uwaterloo-food'));
    if (id === 'ucl') mountUCLFoodCard($('ucl-food'));
    if (id === 'imperial') mountImperialFoodCard($('imperial-food'));
    if (id === 'eth-zurich') mountETHZurichFoodCard($('eth-zurich-food'));
    if (id === 'melbourne') mountMelbourneFoodCard($('melbourne-food'));
    if (id === 'usyd') mountUSydFoodCard($('usyd-food'));
    if (id === 'nyu') mountNYUFoodCard($('nyu-food'));
    if (id === 'umich') mountUMichFoodCard($('umich-food'));
    if (id === 'edinburgh') mountEdinburghFoodCard($('edinburgh-food'));
    if (id === 'brown') mountBrownFoodCard($('brown-food'));
    if (id === 'dartmouth') mountDartmouthFoodCard($('dartmouth-food'));
    if (id === 'anu') mountAnuFoodCard($('anu-food'));
    if (id === 'lse') mountLseFoodCard($('lse-food'));
    if (id === 'kcl') mountKclFoodCard($('kcl-food'));
    if (id === 'unsw') mountUnswFoodCard($('unsw-food'));
    if (id === 'waseda') mountWasedaFoodCard($('waseda-food'));
    if (id === 'keio') mountKeioFoodCard($('keio-food'));
    if (id === 'tum') mountTumFoodCard($('tum-food'));
    if (id === 'epfl') mountEpflFoodCard($('epfl-food'));
    if (id === 'iit-bombay') mountIitBombayFoodCard($('iit-bombay-food'));
    if (id === 'sorbonne') mountSorbonneFoodCard($('sorbonne-food'));
    if (id === 'tudelft') mountTudelftFoodCard($('tudelft-food'));
    if (id === 'uba') mountUbaFoodCard($('uba-food'));
    if (id === 'uchile') mountUchileFoodCard($('uchile-food'));
    if (id === 'um-my') mountUmMyFoodCard($('um-my-food'));
    if (id === 'unam') mountUnamFoodCard($('unam-food'));
    if (id === 'uoa-nz') mountUoaNzFoodCard($('uoa-nz-food'));
    if (id === 'uonbi') mountUonbiFoodCard($('uonbi-food'));
    if (id === 'usp') mountUspFoodCard($('usp-food'));
    if (id === 'wits') mountWitsFoodCard($('wits-food'));
    if (id === 'uct') mountUctFoodCard($('uct-food'));
    if (id === 'gdut') {
      $('school-profile').before($('gdut-template').content.cloneNode(true));
      const calendarReady = mountGdutCalendar($('gdut-calendar'));
      import('./gdut-today.js').then(async ({ loadGdutToday, localGdutCourses, gdutToday }) => {
        const context = await loadGdutToday();
        if (!context) return;
        const date = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
        const view = gdutToday(date, localGdutCourses(), context);
        const slot = $('gdut-calendar').querySelector('[data-gdut-courses]');
        slot.textContent = view.needsImport ? '还没有广工课表，导入后可查看当天课程。'
          : view.courses.length ? '今日课程 · ' + view.courses.map(c => c.start + ' ' + c.name).join(' ／ ')
          : '今日无课';
      });
      const libraryReady = mountGdutLibrary(document.getElementById('gdut-library'));
      const timesReady = mountGdutClassTimes(document.getElementById('gdut-class-times'));
      mountGdutResources(document.getElementById('gdut-resources'));
      mountGdutAid(document.getElementById('gdut-aid'));
      Promise.all([calendarReady, libraryReady, timesReady]).then(() => {
        if (['#gdut-class-times', '#gdut-library'].includes(location.hash)) {
          document.querySelector(location.hash)?.scrollIntoView();
        }
      });
    }
    recordStamp(localStorage, id, {
      via: 'hub',
      name: schoolName(data) || data.display_name || data.name || id,
      englishName: data.english_name || '',
    });
    mountBento({value: id}, question => {
      const query = new URLSearchParams({school: id, lang: language, example: exampleQuestions().indexOf(question)});
      location.assign('/?' + query);
    });
    const foodData = await mountFoodShelf($('hub-food-card'), id, language);
    mountFoodLot(
      $('hub-lot-card'),
      id,
      foodData,
      schoolName(data) || data.display_name || data.name || id,
      data.area ? areaName(data) : '',
      language,
    );
  } catch {
    loadingEl.hidden = true;
    statusEl.setAttribute('data-error', '');
    statusEl.textContent = t('loadError');
    backWrap.hidden = false;
  }
}

init();

async function setupSchoolSwitch() {
  const picker = $('hub-switch');
  const response = await fetch('/campus/schools?lang=' + encodeURIComponent(language));
  if (!response.ok) return;
  const entries = await response.json();
  fillPicker(picker, entries);
  picker.value = schoolIdFromPath(location.pathname);
  picker.setAttribute('aria-label', t('hubLabel'));
  picker.onchange = () => location.assign('/campus/' + encodeURIComponent(picker.value) + location.search);
  picker.hidden = false;
}
setupSchoolSwitch().catch(() => { $('hub-switch').hidden = true; });
