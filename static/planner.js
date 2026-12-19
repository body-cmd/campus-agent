import {robustFetch} from './fetch-utils.js';
import { mountTimetable } from './timetable.js';
import { mountDeadlines } from './deadlines.js';
import { installLanguagePicker, language, regionName, schoolName, translate } from './i18n.js';
import { plannerCopy } from './planner-copy.js';
import { plannerStore } from './planner-store.js';
import { mountAccount } from './planner-account.js';
import { renderAgenda } from './agenda.js';
import { restoreDraft } from './planner-draft.js';
import { requestedSchool } from './school-choice.js';

const t = (key, vars) => translate(plannerCopy, key, vars);
const navLabels = {
  'zh-CN': ['学习中心', '校园广场', '生活工具'], 'zh-TW': ['學習中心', '校園廣場', '生活工具'],
  en: ['Study room', 'Campus', 'Life'], ja: ['学習室', 'キャンパス広場', '生活ツール'],
  ko: ['스터디룸', '캠퍼스 광장', '생활 도구'], es: ['Sala de estudio', 'Campus', 'Vida'], fr: ['Salle d’étude', 'Campus', 'Vie'],
};
const [learnLabel, campusLabel, lifeLabel] = navLabels[language] || navLabels.en;
document.getElementById('open-learn').textContent = learnLabel;
document.getElementById('open-campus').textContent = campusLabel;
document.getElementById('open-life').textContent = lifeLabel;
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
const loading = document.getElementById('planner-loading');
const sections = ['timetable', 'deadlines', 'bookmarks'];
let formDefaults = [];

function scopedStore(section) {
  const store = account.store(schoolPicker.value, section) ?? plannerStore(localStorage, schoolPicker.value, section);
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

function refreshAgenda() {
  if (panels.hidden) return;
  const root = document.getElementById('agenda');
  try {
    renderAgenda(root, scopedStore('timetable').read(), scopedStore('deadlines').read(), agendaDate, selectAgendaDate);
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
    enhancePlannerControls(next);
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


function enhancePlannerControls(root) {
  const zh = language.startsWith('zh');
  root.querySelectorAll('input[type=file]').forEach(native => {
    if (native.dataset.enhanced) return;
    native.dataset.enhanced = '1';
    native.hidden = true;
    const wrap = document.createElement('div'); wrap.className = 'planner-file-control';
    const button = document.createElement('button'); button.type = 'button'; button.className = 'secondary';
    const name = document.createElement('span'); name.textContent = zh ? '未选择文件' : 'No file chosen';
    button.textContent = zh ? '选择文件' : 'Choose file';
    button.addEventListener('click', () => native.click());
    native.addEventListener('change', () => { name.textContent = native.files[0]?.name || (zh ? '未选择文件' : 'No file chosen'); });
    native.parentNode.insertBefore(wrap, native); wrap.append(button, name);
  });
  root.querySelectorAll('input[type=date], input[type=time]').forEach(native => {
    if (native.dataset.enhanced) return;
    native.dataset.enhanced = '1'; const name = native.name; const hidden = document.createElement('input');
    hidden.type = 'hidden'; hidden.name = name; native.name = name + '-display'; native.type = 'text';
    native.placeholder = name.toLowerCase().includes('date') ? (zh ? '年年年年/月月/日日' : 'YYYY/MM/DD') : (zh ? '时:分（24小时制）' : 'HH:MM');
    native.addEventListener('input', () => {
      const v = native.value.trim();
      if (name.toLowerCase().includes('date')) { const m=v.match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})$/); hidden.value=m ? `${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}` : ''; }
      else { const m=v.match(/^(\d{1,2}):(\d{2})$/); hidden.value=m ? `${m[1].padStart(2,'0')}:${m[2]}` : ''; }
    });
    native.parentNode.insertBefore(hidden, native);
  });
}

function renderWorkspace() {
  refreshAgenda();
  document.querySelectorAll('a[href^="/"]').forEach(link => {
    if (!['/', '/learn', '/campus', '/life', '/studio'].includes(link.pathname)) return;
    if (link.pathname === '/studio') link.textContent = ({'zh-CN':'学习工坊','zh-TW':'學習工坊',en:'Studio',ja:'スタジオ',ko:'스튜디오',es:'Estudio',fr:'Studio'})[language] || 'Studio';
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
  const url = new URL(location.href);
  if (schoolPicker.value) url.searchParams.set('school', schoolPicker.value);
  else url.searchParams.set('school', '');
  history.replaceState(null, '', url);
  report('');
  if (!panels.hidden) renderWorkspace();
});

async function loadSchools() {
  const requested = requestedSchool();
  try {
    const response = await robustFetch(`/campus/schools?lang=${encodeURIComponent(language)}`);
    if (!response.ok) throw new Error('School directory unavailable');
    const groups = new Map();
    for (const school of await response.json()) {
      schools.set(school.id, school);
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
  // Reveal the workspace only after school data and account state are settled.
  loading.hidden = true;
  panels.hidden = false;
  renderWorkspace();
  if (!panels.hidden) {
    try {
      restoreDraft(schoolPicker.value);
    } catch {
      report(t('readError'), true);
      return;
    }
  }
  if (['#timetable', '#deadlines'].includes(location.hash)) {
    document.querySelector(location.hash).scrollIntoView();
  }
});
