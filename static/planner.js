import { entrySchool, entry } from './entry-config.js';
import { campusClock, gdutToday, loadGdutToday, localGdutCourses } from './gdut-today.js';
import { mountTimetable } from './timetable.js';
import { mountDeadlines } from './deadlines.js';
import { installLanguagePicker, language, regionName, schoolName, translate } from './i18n.js';
import { plannerCopy } from './planner-copy.js';
import { plannerStore } from './planner-store.js';
import { mountAccount } from './planner-account.js';
import { renderAgenda } from './agenda.js';
import { renderDueSoonSection } from './nudges.js';
import { hubCopy } from './campus-hub-copy.js';
import { localDateISO } from './calendar.js';
import { restoreDraft } from './planner-draft.js';
import { requestedSchool } from './school-choice.js';

const t = (key, vars) => translate(plannerCopy, key, vars);
const navLabels = { 'zh-CN':['学习中心','校园广场','生活工具','学习工坊'], 'zh-TW':['學習中心','校園廣場','生活工具','學習工坊'], en:['Study room','Campus','Life','Studio'], ja:['学習室','キャンパス','生活ツール','スタジオ'], ko:['학습실','캠퍼스','생활 도구','스튜디오'], es:['Sala de estudio','Plaza estudiantil','Vida diaria','Taller'], fr:['Espace d’étude','Place étudiante','Vie pratique','Atelier'] };
const nav = navLabels[language] ?? navLabels.en;
document.getElementById('open-learn').textContent = nav[0];
document.getElementById('open-campus').textContent = nav[1];
document.getElementById('open-life').textContent = nav[2];
document.getElementById('open-studio').textContent = nav[3];
document.title = t('title');
for (const node of document.querySelectorAll('[data-copy]')) node.textContent = t(node.dataset.copy);
for (const node of document.querySelectorAll('[data-label]')) node.setAttribute('aria-label', t(node.dataset.label));
installLanguagePicker(document.getElementById('planner-language'));

const schoolPicker = document.getElementById('planner-school');
const notice = document.getElementById('planner-notice');
const resourceList = document.getElementById('resource-list');
const resourceStatus = document.getElementById('resource-status');
const schools = new Map();
const cleanupPanels = new Map();
const panels = document.getElementById('planner-panels');
const sections = ['timetable', 'deadlines', 'bookmarks'];
let formDefaults = [];

function scopedStore(section) {
  const local = plannerStore(localStorage, schoolPicker.value, section);
  const store = schoolPicker.value === 'gdut' && section === 'timetable'
    ? local : account.store(schoolPicker.value, section) ?? local;
  if (section === 'bookmarks') return store;
  return {
    read: () => store.read(),
    write(items) {
      store.write(items);
      refreshAgenda();
    },
  };
}

let agendaDate = null;
function selectAgendaDate(date) {
  agendaDate = date;
  refreshAgenda();
}

let agendaVersion = 0;
async function refreshAgenda() {
  const version = ++agendaVersion;
  if (panels.hidden) return;
  const root = document.getElementById('agenda');
  const dueSoon = document.getElementById('due-soon');
  try {
    const deadlines = scopedStore('deadlines').read();
    if (schoolPicker.value === 'gdut') {
      const context = await loadGdutToday();
      if (version !== agendaVersion || schoolPicker.value !== 'gdut') return;
      if (!context) throw new Error('Calendar unavailable');
      const entries = localGdutCourses();
      renderAgenda(root, entries, deadlines, agendaDate, selectAgendaDate, {
        now: campusClock(), forDate: iso => gdutToday(iso, entries, context),
      });
    } else {
      renderAgenda(root, scopedStore('timetable').read(), deadlines, agendaDate, selectAgendaDate);
    }
    if (dueSoon) renderDueSoonSection(dueSoon, deadlines, localDateISO(), { lang: language });
  } catch {
    root.textContent = t('readError');
  }
}

window.setInterval(() => {
  if (!document.hidden) refreshAgenda();
}, 60000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshAgenda();
});

function readGuest() {
  const entries = [];
  for (const school of ['', ...schools.keys()]) {
    for (const section of sections) {
      if (school === 'gdut' && section === 'timetable') continue;
      const items = plannerStore(localStorage, school, section).read();
      if (items.length) entries.push({ scope: school || 'personal', section, items });
    }
  }
  return entries;
}

function report(message, error = false) {
  notice.toggleAttribute('data-error', error);
  notice.textContent = message;
  notice.hidden = !message;
}

function renderPanel(id, mount) {
  cleanupPanels.get(id)?.();
  cleanupPanels.delete(id);
  const old = document.getElementById(id);
  const next = old.cloneNode(false);
  old.replaceWith(next);
  try {
    const cleanup = mount(next, scopedStore(id));
    if (cleanup) cleanupPanels.set(id, cleanup);
  } catch {
    next.textContent = t('readError');
  }
}

function officialLink(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
  } catch {
    return null;
  }
  return null;
}

function renderResources(focusHref) {
  resourceList.replaceChildren();
  const school = schools.get(schoolPicker.value);
  const hubLink = document.getElementById('open-school-hub');
  if (hubLink) {
    if (school) {
      hubLink.href = '/campus/' + encodeURIComponent(school.id);
      hubLink.textContent = `${translate(hubCopy, 'hubLink')} ↗`;
      hubLink.hidden = false;
    } else {
      hubLink.hidden = true;
    }
  }
  if (!school) {
    resourceStatus.textContent = t('choose');
    return;
  }
  const store = scopedStore('bookmarks');
  let favorites;
  try {
    favorites = new Set(store.read());
  } catch {
    favorites = null;
  }
  resourceStatus.textContent = t(favorites ? 'favorites' : 'readFavorites', { school: schoolName(school) });
  const links = school.resources
    .map(resource => ({ ...resource, href: officialLink(resource.url) }))
    .filter(resource => resource.href);
  if (favorites) links.sort((a, b) => Number(favorites.has(b.href)) - Number(favorites.has(a.href)));

  for (const { title, description, href } of links) {
    const item = document.createElement('li');
    item.className = 'resource-row';
    const details = document.createElement('div');
    const link = document.createElement('a');
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = title;
    const caption = document.createElement('p');
    caption.textContent = description;
    details.append(link, caption);
    item.append(details);
    if (favorites) {
      const marked = favorites.has(href);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'secondary';
      button.textContent = t(marked ? 'saved' : 'save');
      button.setAttribute('aria-label', t('bookmark', { title }));
      button.setAttribute('aria-pressed', String(marked));
      button.addEventListener('click', () => {
        try {
          const updated = new Set(store.read());
          if (updated.has(href)) updated.delete(href);
          else updated.add(href);
          store.write([...updated]);
          renderResources(href);
        } catch {
          report(t('saveError'), true);
        }
      });
      item.append(button);
      resourceList.append(item);
      if (href === focusHref) button.focus();
    } else {
      resourceList.append(item);
    }
  }
}

function renderWorkspace() {
  refreshAgenda();
  document.querySelectorAll('a[href^="/"]').forEach(link => {
    if (!['/', '/learn', '/campus', '/life', '/studio', '/degree', '/books'].includes(link.pathname)) return;
    if (link.pathname === '/studio') link.textContent = nav[3];
    const url = new URL(link.href);
    if (schoolPicker.value) url.searchParams.set('school', schoolPicker.value);
    else url.searchParams.set('school', '');
    link.href = url.pathname + url.search + url.hash;
  });
  renderPanel('timetable', mountTimetable);
  renderPanel('deadlines', mountDeadlines);
  renderResources();
  formDefaults = Array.from(panels.querySelectorAll('form input, form select'), control => [control, control.value]);
}

const account = mountAccount({
  onWorkspace: renderWorkspace,
  readGuest,
  scopeLabel(scope) { return schools.has(scope) ? schoolName(schools.get(scope)) : t('personal'); },
  selectedScope() { return schoolPicker.value || 'personal'; },
  hasDraft() { return !panels.hidden && formDefaults.some(([control, value]) => control.value !== value); },
});

schoolPicker.addEventListener('change', () => {
  agendaDate = null;
  const url = new URL(location.href);
  if (schoolPicker.value) url.searchParams.set('school', schoolPicker.value);
  else url.searchParams.set('school', '');
  history.replaceState(null, '', url);
  report('');
  if (!panels.hidden) renderWorkspace();
});

async function loadSchools() {
  const requested = entrySchool(requestedSchool());
  try {
    const response = await fetch(`/campus/schools?lang=${encodeURIComponent(language)}`);
    if (!response.ok) throw new Error('School directory unavailable');
    const groups = new Map();
    for (const school of await response.json()) {
      schools.set(school.id, school);
      if (school.id !== requested && !entry.publicSchools.includes(school.id)) continue;
      if (!groups.has(school.region)) {
        const group = document.createElement('optgroup');
        group.label = regionName(school.region);
        groups.set(school.region, group);
        schoolPicker.append(group);
      }
      groups.get(school.region).append(new Option(schoolName(school), school.id));
    }
    if (schools.has(requested)) schoolPicker.value = requested;
    else if (requested) report(t('unknown'));
  } catch {
    report(t('offline'), true);
  }
}

loadSchools().then(account.initialize).then(() => {
  const loading = document.getElementById('planner-loading');
  if (loading) loading.hidden = true;
  if (!panels.hidden) {
    try {
      restoreDraft(schoolPicker.value);
    } catch {
      report(t('readError'), true);
      return;
    }
  }
  if (schoolPicker.value === 'gdut' && ['#agenda', '#timetable-import-heading', '#gdut-export'].includes(location.hash)) {
    document.querySelector(location.hash)?.scrollIntoView();
  }
  if (['#due-soon', '#timetable', '#deadlines'].includes(location.hash)) {
    document.querySelector(location.hash)?.scrollIntoView();
  }
});
