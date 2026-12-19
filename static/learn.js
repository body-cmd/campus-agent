import { installLanguagePicker, language } from './i18n.js';
import { noteTitle } from './learning.js';
import { downloadFile } from './calendar.js';
import { extractNotes, practice, timerText } from './learning.js';
import { notebook } from './notebook.js';
import { requestedSchool } from './school-choice.js';

const el = id => document.getElementById(id);
const zh = language.startsWith('zh');
const text = (cn, en) => zh ? cn : en;
const notes = el('notes');
const school = requestedSchool();
if (school || new URLSearchParams(location.search).has('school')) {
  for (const a of document.querySelectorAll('.masthead a')) {
    const url = new URL(a.href);
    if (url.origin !== location.origin) continue;
    url.searchParams.set('school', school);
    a.href = url.href;
  }
}
if (!zh) {
  document.documentElement.lang = 'en';
  for (const node of document.querySelectorAll('[data-en]')) node.textContent = node.dataset.en;
  notes.placeholder = 'Opportunity cost: The value of the next best alternative forgone.';
  el('note-name').ariaLabel = el('note-name').placeholder = 'Note title (optional)';
  el('search-notes').ariaLabel = el('search-notes').placeholder = 'Search titles or text';
  document.title = 'Study room';
}
const picker = el('planner-language');
installLanguagePicker(picker);
picker.ariaLabel = text('语言','Language');
const title = document.title;
let session;
let points = [];
let active = null;
const nameField = el('note-name');
const saveStatus = el('save-status');
const saveButton = el('save-note');
const search = el('search-notes');
const book = () => notebook(localStorage, school);
el('scope').textContent = school || text('个人工作区','Personal workspace');
if (school) {
  fetch(document.body.hasAttribute('data-demo') ? './schools.json' : `/campus/schools?lang=${encodeURIComponent(language)}`).then(response => response.json()).then(entries => {
    const entry = entries.find(item => item.id === school);
    if (entry) el('scope').textContent = zh ? entry.name : entry.english_name;
  }).catch(() => {});
}

function dirty() {
  return notes.value !== (active?.body ?? '') || nameField.value !== (active?.name ?? '');
}
function savedState() {
  saveButton.textContent = active ? text('更新笔记','Update note') : text('保存到本机','Save locally');
  saveStatus.textContent = dirty() ? text('有未保存的修改','Unsaved changes') :
    active ? text('已保存到本机 · ','Saved locally · ') + active.name : '';
}
function failure(error) {
  if (error.message === 'conflict') {
    active = null;
    savedState();
    saveStatus.textContent = text('其他页面已更改此笔记。可点击保存到本机另存副本。','This note changed elsewhere. Save locally to keep a separate copy.');
    renderLibrary();
  } else {
    saveStatus.textContent = text('本机存储不可用或空间不足，未能保存。','Browser storage unavailable or full. Changes not saved.');
  }
}
function save(auto = false) {
  if (auto && (!active || dirty())) return;
  if (!notes.value.trim() || new Blob([notes.value]).size > 200000) {
    saveStatus.textContent = text('请填写不超过 200 KB 的笔记。','Enter notes up to 200 KB.');
    return;
  }
  try {
    const name = nameField.value.trim() || noteTitle(notes.value);
    active = book().save(active, { name, body: notes.value, progress: session?.snapshot(), focus: count });
    nameField.value = name;
    if (!auto) search.value = '';
    savedState();
    renderLibrary();
  } catch (error) { failure(error); }
}
function renderLibrary() {
  const shelf = el('shelf');
  shelf.replaceChildren();
  try {
    const entries = book().list(search.value);
    if (!entries.length) {
      shelf.textContent = search.value.trim() ? text('没有匹配的笔记','No matches') : text('保存第一篇笔记后，它会出现在这里。','Saved notes will appear here.');
    }
    for (const item of entries) {
      const row = document.createElement('li');
      const open = document.createElement('button');
      open.className = 'open-note';
      open.textContent = item.name;
      const meta = document.createElement('small');
      const date = new Date(item.updated).toLocaleDateString(language);
      const errors = item.progress?.missed?.length ?? 0;
      meta.textContent = date + ' · ' + text('错题 ' + errors + ' · 专注 ' + item.focus * 25 + ' 分钟',
        'Missed ' + errors + ' · Focus ' + item.focus * 25 + ' min');
      open.append(meta);
      open.onclick = () => {
        if (!replaceNotes(item.body, item)) return;
        build(item.progress);
      };
      const remove = document.createElement('button');
      remove.className = 'secondary';
      remove.textContent = text('删除','Delete');
      remove.onclick = () => {
        if (!confirm(text('从本机删除笔记及其进度？','Delete this note and progress?') + '\n' + item.name)) return;
        try {
          book().remove(item);
          if (active?.id === item.id) {
            active = null;
            savedState();
          }
          renderLibrary();
        } catch {
          renderLibrary();
          alert(text('删除失败，请检查本机存储或其他页面的改动。','Could not delete. Check storage or changes in another tab.'));
        }
      };
      row.append(open, remove);
      shelf.append(row);
    }
  } catch {
    shelf.textContent = text('无法读取本机笔记，仍可临时自测。','Local notes unavailable. Practice still works.');
  }
}
saveButton.onclick = () => save();
search.oninput = renderLibrary;
nameField.oninput = savedState;
window.addEventListener('storage', event => {
  if (event.key === null || event.key === book().key) renderLibrary();
});
renderLibrary();
function invalidate() {
  session = null;
  points = [];
  el('points').hidden = el('quiz').hidden = true;
  for (const id of ['outline','question','answer','notice','progress']) el(id).replaceChildren();
}
notes.oninput = () => { invalidate(); savedState(); };
function replaceNotes(value, item = null) {
  if ((dirty() || end || remaining !== duration) && !confirm(text('替换当前笔记？未保存的修改和当前计时将清空。','Replace notes and reset unsaved changes and timer?'))) return false;
  active = item;
  count = item?.focus ?? 0;
  el('reset').click();
  invalidate();
  nameField.value = item?.name ?? '';
  notes.value = value;
  savedState();
  notes.focus();
  return true;
}
el('clear').onclick = () => replaceNotes('');
el('example').onclick = () => replaceNotes(text(
  '机会成本：作出选择时放弃的最佳替代方案的价值。\n边际成本：多生产一单位产品增加的总成本。\n沉没成本：已经发生且无法收回的成本。',
  'Opportunity cost: The value of the next best alternative forgone.\nMarginal cost: The extra cost of one more unit.\nSunk cost: A cost already incurred that cannot be recovered.'
));
el('import').onclick = () => el('file').click();
el('file').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = '';
  try {
    if (file.size > 200000 || !/\.(txt|md|markdown)$/i.test(file.name)) throw new Error();
    const source = new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
    if (!source.trim() || source.includes('\0')) throw new Error();
    replaceNotes(source);
  } catch {
    el('notice').textContent = text('请使用非空的 UTF-8 文本文件，大小不超过 200 KB。','Use a nonempty UTF-8 text file up to 200 KB.');
  }
};

function showCard(revealed = false) {
  const card = session.current;
  el('progress').textContent = (session.completed + Number(!!card)) + ' / ' + session.total;
  el('question').textContent = card?.term ?? text('本轮完成，错题 ' + session.errors + ' 道','Round complete · missed ' + session.errors);
  el('answer').hidden = !revealed;
  el('answer').textContent = revealed ? card.answer : '';
  el('reveal').hidden = !card || revealed;
  el('miss').hidden = el('pass').hidden = !revealed;
  el('review').hidden = !!card || !session.errors;
  el('restart').hidden = !!card;
}
function build(progress) {
  if (new Blob([notes.value]).size > 200000) {
    el('notice').textContent = text('请将笔记缩短到 200 KB 以内。','Please shorten notes to 200 KB.');
    return;
  }
  const result = extractNotes(notes.value);
  points = result.points;
  el('outline').replaceChildren(...points.map(value => {
    const li = document.createElement('li');
    li.textContent = value;
    return li;
  }));
  el('points').hidden = !points.length;
  el('quiz').hidden = !result.cards.length;
  if (!points.length) {
    el('notice').textContent = text('请先输入笔记。','Enter notes first.');
    return;
  }
  if (result.cards.length) {
    session = practice(result.cards, progress);
    showCard();
    el('notice').textContent = text('已生成 ' + result.cards.length + ' 张自测卡。','Cards ready · ' + result.cards.length);
  } else {
    el('notice').textContent = text('已摘录原文。添加“概念：定义”格式的内容即可自测。','Excerpts ready. Add term: definition pairs to practice.');
  }
  el(result.cards.length ? 'quiz' : 'points').scrollIntoView({block:'nearest'});
}
el('build').onclick = () => build(session?.snapshot());
el('download').onclick = () => downloadFile('study-notes.txt', points.join('\n\n'), 'text/plain;charset=utf-8');
el('reveal').onclick = () => { showCard(true); el('pass').focus(); };
for (const id of ['miss','pass','review','restart']) {
  el(id).onclick = () => {
    if (id === 'miss' || id === 'pass') session.grade(id === 'pass');
    else session.repeat(id === 'review');
    save(true);
    showCard();
    el('quiz').querySelector('.toolbar button:not([hidden])').focus();
  };
}

let duration = 25 * 60000;
let remaining = duration;
let end = 0;
let interval;
let count = 0;
function stop() {
  clearInterval(interval);
  end = 0;
  document.title = title;
}
function paint() {
  if (end) remaining = Math.max(0,end - Date.now());
  if (end && !remaining) {
    if (duration === 25 * 60000) {
      count++;
      save(true);
    }
    stop();
  }
  const clock = timerText(remaining);
  el('clock').textContent = clock;
  el('clock').style.setProperty('--remaining', (remaining / duration * 100) + '%');
  if (end) document.title = clock + ' · ' + title;
  el('toggle').textContent = end ? text('暂停','Pause') :
    remaining && remaining < duration ? text('继续','Resume') : text('开始','Start');
  const status = (remaining ? '' : text('时间到 · ','Time’s up · ')) + text('当前笔记专注 ' + count + ' 次','Focus sessions · ' + count);
  if (el('elapsed').textContent !== status) el('elapsed').textContent = status;
}
el('toggle').onclick = () => {
  if (end) {
    paint();
    stop();
  } else {
    end = Date.now() + (remaining || duration);
    interval = setInterval(paint, 500);
  }
  paint();
};
el('reset').onclick = () => { stop(); remaining = duration; paint(); };
for (const button of document.querySelectorAll('[data-duration]')) {
  button.onclick = () => {
    if (duration === Number(button.dataset.duration) * 60000) return;
    document.querySelector('[aria-pressed=true]').setAttribute('aria-pressed','false');
    button.setAttribute('aria-pressed','true');
    duration = Number(button.dataset.duration) * 60000;
    el('reset').click();
  };
}
document.addEventListener('visibilitychange',paint);
paint();
