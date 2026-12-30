import { entrySchool } from './entry-config.js';
import { robustFetch } from './fetch-utils.js';
import { studioTranslator } from './studio-copy.js';
import { installLanguagePicker, language as preferredLanguage, languages } from './i18n.js';
import { requestedSchool } from './school-choice.js';
import { downloadFile } from './calendar.js';
import { mountDoc } from './studio-doc.js';
import { mountSlides } from './studio-slides.js';
import { mountGrid } from './studio-grid.js';
import { mountTutor } from './studio-tutor.js';

const el = id => document.getElementById(id);
const school = entrySchool(requestedSchool());
// Older Studio links used ?ui=en or ?ui=zh. Consume it once so the picker can take over.
const url = new URL(location.href);
const legacy = url.searchParams.get('ui');
const language = url.searchParams.has('lang') ? preferredLanguage :
  legacy === 'zh' ? 'zh-CN' : Object.hasOwn(languages, legacy) ? legacy : preferredLanguage;
if (legacy) {
  url.searchParams.delete('ui');
  history.replaceState(null, '', url);
}
const t = studioTranslator(language);
const demo = document.body.hasAttribute('data-demo');
let offline = demo;
if (!demo) {
  try {
    const response = await robustFetch('/health', {signal: AbortSignal.timeout(3000)});
    offline = !(await response.json()).llm_configured;
  } catch { offline = true; }
}
document.documentElement.lang = language;
document.title = t('Campus Studio', '学习工坊');
for (const item of document.querySelectorAll('[data-en]')) {
  item.textContent = t(item.dataset.en, item.textContent);
}
const picker = el('locale');
installLanguagePicker(picker);
picker.value = language;
picker.ariaLabel = t('Language', '语言');
document.querySelector('.masthead nav').ariaLabel = t('Main', '主导航');
document.querySelector('.tabs').ariaLabel = t('Studio', '学习工坊');
el('scope').textContent = (school || t('Personal', '个人空间')) + ' · ' + t('Local drafts', '本地草稿');
for (const link of document.querySelectorAll('.masthead a')) {
  const url = new URL(link.href);
  if (url.origin !== location.origin) continue;
  url.searchParams.set('school', school);
  link.href = url.href;
}
function notify(text) { el('notice').textContent = text; }
const mounts = { doc:mountDoc, grid:mountGrid, slides:mountSlides, tutor:mountTutor };
const opened = new Map();
const key = id => 'campus-agent:studio:v1:' + JSON.stringify([school,id]);
let active;
function open(id) {
  const root = el('studio-' + id);
  if (!opened.has(id)) {
    let last;
    const api = {
      language, t, demo:offline, notify, download:downloadFile,
      load() {
        try {
          last = localStorage.getItem(key(id));
          return last ? JSON.parse(last) : null;
        } catch {
          notify(t('Unable to load draft. Export before leaving.', '草稿读取失败，请在离开前导出。'));
          return null;
        }
      },
      save(data) {
        try {
          if (localStorage.getItem(key(id)) !== last) {
            notify(t('Draft changed elsewhere. Export before refreshing.', '另一页面已更改草稿，请先导出再刷新。'));
            return false;
          }
          const next = JSON.stringify(data);
          localStorage.setItem(key(id), next);
          last = next;
          if (id === active) notify(t('Saved locally','已保存到本机'));
          return true;
        } catch {
          notify(t('Save failed. Export your work.', '保存失败，请导出备份。'));
          return false;
        }
      },
      toDoc(text) {
        open('doc').append(text);
        location.hash = 'doc';
      },
    };
    opened.set(id, mounts[id](root, api) || {});
  }
  return opened.get(id);
}
function show() {
  const hash = location.hash.slice(1);
  active = Object.hasOwn(mounts, hash) ? hash : 'tutor';
  notify('');
  for (const a of document.querySelectorAll('.tabs a')) {
    const selected = a.hash === '#' + active;
    if (selected) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
    el('studio-' + a.hash.slice(1)).hidden = !selected;
  }
  open(active);
}
el('erase').onclick = () => {
  if (!confirm(t('Delete this tool’s draft on this browser? Export a copy first.', '清除当前工具在此浏览器的草稿？如需保留，请先导出。'))) return;
  try { localStorage.removeItem(key(active)); location.reload(); }
  catch { notify(t('Could not clear draft.', '无法清除草稿。')); }
};
window.addEventListener('hashchange', show);
show();
