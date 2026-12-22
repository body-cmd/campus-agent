import { language, schoolName } from './i18n.js';
import { nodeName } from './bento.js';

const zh = language.startsWith('zh');
const $ = id => document.getElementById(id);
const make = (tag, text, cls) => {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (cls) el.className = cls;
  return el;
};
const link = (label, url) => Object.assign(make('a', label + ' ↗'), { href: url, target: '_blank', rel: 'noopener' });
const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);

const copy = {
  zh: {
    home: '← 校园助手', directory: '高校目录 →', title: '数据可信度',
    lede: '这一页说清楚本站的数据有多可信：哪些核实过、哪些没有、依据是什么。没有官方依据的内容宁可写“未核实”，也不猜。',
    loading: '加载中…', error: '暂时无法加载数据，请稍后再试。',
    note: '本页以中文和英文显示，其他语言显示英文。',
    coverageTitle: '覆盖一览', rulesTitle: '我们怎么判断', missingTitle: '仍未核实的学校',
    missingNote: '这些学校图书馆时段和校历都没有可靠的现行官方依据，所以页面上显示“未核实”，不显示倒计时。',
    partial: '另有 {library} 所只核实了图书馆时段、{calendar} 所只核实了校历节点，缺的那一项同样显示“未核实”：',
    partialLibrary: '只核实图书馆', partialCalendar: '只核实校历',
    attempts: '已尝试的官方入口', checked: '最近核对',
    evalTitle: '评测用例',
    sourcesTitle: '逐校来源', sourcesNote: '每条图书馆时段和校历节点都附官方页面链接，点开即可自行核对。校历节点沿用官方原词，注册日、开课日不当作寒假。',
    searchPlaceholder: '搜索学校', all: '全部状态', count: '显示 {n} / {total} 所',
    status: { both: '时段和校历都核实', library: '只核实图书馆', calendar: '只核实校历', none: '未核实' },
    library: '图书馆时段', calendar: '校历节点', closure: '闭馆公告', photo: '校园实拍', profile: '档案来源',
    none: '未核实', checkedOn: '核对于 {d}', local: '存本站', remote: '外部原图', license: '许可',
    cards: {
      verified: ['深度核实', '{any} / {n}', '图书馆时段或校历节点至少一项有官方来源。其中两项都核实 {both} 所，只图书馆 {library} 所，只校历 {calendar} 所，未核实 {none} 所。'],
      photos: ['校园实拍', '{p} / {n}', '全部来自 Wikimedia Commons 的自由许可照片，作者、许可和文件页都可查。{local} 所存在本站，其余请求外部原图。不使用 AI 图。'],
      languages: ['四语档案', '{l} / {n}', '中、英、日、韩四语。校训保留原文并括注译文，译文为本站自译。'],
      evaluation: ['评测用例', '{p} / {t}', '本地离线评测，详见下方。'],
      profiles: ['档案来源', '{s} / {n}', '每条档案事实附来源链接，其中 {wiki} 条来自公开百科，其余来自校方页面。'],
    },
    rules: [
      '只收官方来源。图书馆时段来自馆方页面或馆方公开数据，校历来自学校教务处或官网。第三方转载、搜索摘要和旧版手册不算依据。',
      '读不到就标“未核实”。页面打不开、需要登录、要求脚本验证（如 HTTP 412）时，本站不绕过，也不拿旧数据顶替。',
      '冲突就不收。同一学校的官方来源互相矛盾时，两个日期都不收录。',
      '推算不充数。只写官方页面或图表里明文写出的日期；从阴影、周表推出来的日期不当作假期。',
      '范围写清楚。官方只公布某个分馆、学院或年级的安排时，卡片上标明范围，不当作全校安排。',
      '按学校当地时区计算。南半球学校的年末假期按当地官方说法，不套北半球寒假。',
    ],
    eval: {
      lead: '用同一组 {t} 条校园问答用例做离线评测（不调用外部模型）。完整通过需要同时满足：来源链接正确、回复含全部期望内容且不含禁词、该拒答的拒答。',
      headBackend: '实现', headScore: '完整通过', headRecall: '前三来源命中',
      backends: { handwritten: '手写检索链', langchain: 'LangChain 检索链' },
      recall: '{h} / {t}',
      history: '同一组用例的历次结果：',
      caveats: [
        '这组用例由开发者自己编写，修 Bug 时反复参考过，更接近回归测试，不是第三方盲测。',
        '用例以广工为主，另含华工和少量其他学校，并含 8 条该拒答的题目；前三来源命中率按 {t2} 条有目标网址的题计算。',
        '评测只检查来源链接和回复文字，不能证明时段本身正确，时段正确性靠上面的官方来源核对。',
        '复现命令：HF_HUB_OFFLINE=1 python eval/run_eval.py --multischool。',
      ],
    },
  },
  en: {
    home: '← Campus assistant', directory: 'University directory →', title: 'How far to trust our data',
    lede: 'This page says how reliable the data on this site is: what was verified, what was not, and where each fact comes from. Where there is no official basis we write “Not verified” instead of guessing.',
    loading: 'Loading…', error: 'The data could not be loaded. Please try again later.',
    note: 'This page is available in Chinese and English; other languages show English.',
    coverageTitle: 'Coverage at a glance', rulesTitle: 'How we decide', missingTitle: 'Schools still not verified',
    missingNote: 'For these schools there is no reliable current official basis for either library hours or the academic calendar, so the page shows “Not verified” and no countdown.',
    partial: '{library} more schools have only library hours verified and {calendar} only calendar dates; the missing half is shown as “Not verified”:',
    partialLibrary: 'Library hours only', partialCalendar: 'Calendar only',
    attempts: 'Official pages we tried', checked: 'Last checked',
    evalTitle: 'Evaluation cases',
    sourcesTitle: 'Sources, school by school', sourcesNote: 'Every library-hours entry and calendar date links to the official page so you can check it yourself. Calendar nodes keep the official wording; registration and class-start dates are not treated as winter break.',
    searchPlaceholder: 'Search schools', all: 'All statuses', count: 'Showing {n} of {total}',
    status: { both: 'Hours and calendar verified', library: 'Library hours only', calendar: 'Calendar only', none: 'Not verified' },
    library: 'Library hours', calendar: 'Calendar dates', closure: 'Closure notice', photo: 'Campus photo', profile: 'Profile source',
    none: 'Not verified', checkedOn: 'Checked {d}', local: 'stored here', remote: 'external original', license: 'License',
    cards: {
      verified: ['Deep verification', '{any} / {n}', 'At least one of library hours or calendar dates has an official source. {both} have both, {library} library only, {calendar} calendar only, {none} not verified.'],
      photos: ['Campus photos', '{p} / {n}', 'All are freely licensed photos from Wikimedia Commons, with author, license and file page. {local} are stored on this site; the rest load the external original. No AI images.'],
      languages: ['Four-language profiles', '{l} / {n}', 'Chinese, English, Japanese and Korean. Mottos keep the original with a translation in brackets; translations are our own.'],
      evaluation: ['Evaluation cases', '{p} / {t}', 'An offline local evaluation; details below.'],
      profiles: ['Profile sources', '{s} / {n}', 'Each profile fact links to a source; {wiki} come from a public encyclopedia, the rest from school pages.'],
    },
    rules: [
      'Official sources only. Library hours come from the library’s own pages or public data; calendars come from the registrar or the university site. Third-party reposts, search summaries and old handbooks do not count.',
      'If it cannot be read, it says “Not verified”. When a page will not open, needs a sign-in or demands a script check (such as HTTP 412), we do not bypass it and we do not substitute old data.',
      'Conflicts are left out. If two official sources for one school disagree, neither date is recorded.',
      'No inferred dates. We only record dates written in plain text on an official page or chart; dates guessed from shading or a weekly grid are not treated as holidays.',
      'Scope is stated. When the official page covers only one branch, college or year group, the card says so instead of presenting it as university-wide.',
      'Times follow each school’s local time zone. Southern-hemisphere schools use their own official year-end break, not a northern winter break.',
    ],
    eval: {
      lead: 'The same {t} campus Q&A cases were run offline (no external model). A full pass needs the right source link, a reply containing every expected item and no forbidden one, and a refusal where one is expected.',
      headBackend: 'Implementation', headScore: 'Full pass', headRecall: 'Top-3 source hit',
      backends: { handwritten: 'Hand-written retrieval', langchain: 'LangChain retrieval' },
      recall: '{h} / {t}',
      history: 'Earlier results on the same cases:',
      caveats: [
        'The cases were written by the developer and consulted repeatedly while fixing bugs, so this is closer to a regression suite than a blind third-party test.',
        'Most cases are about GDUT, with some for SCUT and a few for other schools, plus 8 that should be refused; top-3 hit rate is computed over the {t2} cases that have a target URL.',
        'The evaluation checks source links and reply text only. It cannot prove that an opening time is correct; that rests on the official sources listed below.',
        'To reproduce: HF_HUB_OFFLINE=1 python eval/run_eval.py --multischool.',
      ],
    },
  },
};
const t = copy[zh ? 'zh' : 'en'];
document.title = t.title + ' · ' + (zh ? '校园助手' : 'Campus assistant');
for (const el of document.querySelectorAll('[data-t]')) if (t[el.dataset.t]) el.textContent = t[el.dataset.t];
for (const el of document.querySelectorAll('[data-t-placeholder]')) el.placeholder = t[el.dataset.tPlaceholder];
$('status').textContent = t.loading;

function card([label, value, text], vars) {
  const el = make('article', undefined, 'trust-card');
  el.append(make('h3', label), make('strong', fill(value, vars)), make('p', fill(text, vars)));
  return el;
}

function missing(school) {
  const el = make('article', undefined, 'trust-missing-item');
  const head = make('h3', schoolName(school) + ' ');
  head.append(Object.assign(make('a', '↗'), { href: '/campus/' + school.id, 'aria-label': schoolName(school) }));
  const list = make('ul');
  for (const a of school.attempts) {
    const li = make('li');
    li.append(link(new URL(a.url).hostname, a.url), make('span', ' — ' + (a.result[zh ? 'zh-CN' : 'en'])));
    list.append(li);
  }
  el.append(head, make('p', school.reason[zh ? 'zh-CN' : 'en']), make('small', t.attempts + ':'), list,
    make('small', t.checked + ' ' + school.checked));
  return el;
}

function evaluation(e) {
  const root = $('evaluation');
  if (!e) { root.append(make('p', t.none)); return; }
  const c = t.eval;
  const targets = e.recall3_targets;
  root.append(make('p', fill(c.lead, { t: e.total }), 'atlas-note'));
  const table = make('table', undefined, 'trust-table');
  const head = table.createTHead().insertRow();
  for (const h of [c.headBackend, c.headScore, c.headRecall]) head.append(make('th', h));
  const body = table.createTBody();
  for (const [key, row] of Object.entries(e.backends)) {
    const tr = body.insertRow();
    tr.insertCell().textContent = c.backends[key];
    tr.insertCell().textContent = `${row.passed} / ${row.total}`;
    tr.insertCell().textContent = fill(c.recall, { h: e.recall3_hits, t: targets });
  }
  root.append(table);
  root.append(make('p', c.history + ' ' + e.history.map(h => `${h.label} ${h.score}`).join(' → '), 'atlas-note'));
  const list = make('ul', undefined, 'trust-caveats');
  for (const text of c.caveats) list.append(make('li', fill(text, { t: e.total, t2: targets })));
  root.append(list);
}

function sourceItem(school) {
  const li = make('li', undefined, 'trust-source');
  li.dataset.status = school.status;
  const head = make('div', undefined, 'trust-source-head');
  const name = make('a', schoolName(school));
  name.href = '/campus/' + school.id;
  head.append(make('h3'), make('span', t.status[school.status], 'badge badge-' + school.status));
  head.firstChild.append(name);
  const rows = make('dl');
  const row = (label, ...parts) => { rows.append(make('dt', label)); const dd = make('dd'); dd.append(...parts); rows.append(dd); };

  if (school.libraries.length) {
    row(t.library, ...school.libraries.flatMap(lib => [link(zh ? lib.label : lib.label_en, lib.url), ' ']));
  } else row(t.library, t.none);

  if (school.calendar) {
    const nodes = school.calendar.events.slice(0, 4).map(([d, n]) => `${d} ${nodeName(n)}`).join(' · ');
    row(t.calendar, link(nodes || t.calendar, school.calendar.url));
  } else row(t.calendar, t.none);

  if (school.closures.length) {
    row(t.closure, ...school.closures.flatMap(c => [link(`${c.start} – ${c.end}`, c.url), ' ']));
  }
  if (school.photo) {
    row(t.photo, link(`${school.photo.author} · ${school.photo.license}`, school.photo.page),
      ' (' + (school.photo.local ? t.local : t.remote) + ')');
  }
  if (school.profile_source) row(t.profile, link(new URL(school.profile_source).hostname, school.profile_source));
  if (school.checked) rows.append(make('dt', ''), make('dd', fill(t.checkedOn, { d: school.checked }), 'muted'));
  li.append(head, rows);
  return li;
}

async function main() {
  const response = await fetch(`/campus/trust?lang=${encodeURIComponent(language)}`);
  if (!response.ok) throw Error(String(response.status));
  const data = await response.json();
  const k = data.totals;
  const ev = data.evaluation;
  const vars = {
    n: k.schools, any: k.verified_any, both: k.verified_both, library: k.library_only, calendar: k.calendar_only,
    none: k.unverified, p: k.photos, local: k.photos_local, l: k.four_languages, s: k.profile_sources,
    wiki: k.profile_encyclopedia, t: ev ? ev.total : 0,
  };
  const cards = $('cards');
  cards.append(card(t.cards.verified, vars), card(t.cards.photos, vars), card(t.cards.languages, vars));
  if (ev) cards.append(card(t.cards.evaluation, { ...vars, p: ev.passed, t: ev.total }));
  cards.append(card(t.cards.profiles, vars));

  for (const text of t.rules) $('rules').append(make('li', text));

  $('missing-note').textContent = t.missingNote;
  for (const school of data.unverified) $('missing').append(missing(school));
  const partial = $('partial');
  partial.append(fill(t.partial, vars));
  for (const [status, label] of [['library', t.partialLibrary], ['calendar', t.partialCalendar]]) {
    const names = data.schools.filter(s => s.status === status);
    if (!names.length) continue;
    const p = make('details', undefined, 'trust-partial');
    p.append(make('summary', `${label} (${names.length})`));
    const ul = make('ul');
    for (const s of names) {
      const li = make('li');
      li.append(Object.assign(make('a', schoolName(s)), { href: '/campus/' + s.id }));
      ul.append(li);
    }
    p.append(ul);
    partial.parentNode.append(p);
  }
  evaluation(ev);

  const select = $('source-status');
  select.append(new Option(t.all, ''));
  for (const [value, label] of Object.entries(t.status)) select.append(new Option(label, value));
  const list = $('sources');
  const items = data.schools.map(s => ({ school: s, el: sourceItem(s), text: [s.name, s.english_name, schoolName(s), ...Object.values(s.names ?? {})].join(' ').toLowerCase() }));
  list.append(...items.map(i => i.el));
  const apply = () => {
    const q = $('source-q').value.trim().toLowerCase();
    let shown = 0;
    for (const i of items) {
      const ok = (!q || i.text.includes(q)) && (!select.value || i.school.status === select.value);
      i.el.hidden = !ok;
      shown += ok;
    }
    $('source-count').textContent = fill(t.count, { n: shown, total: items.length });
  };
  $('source-q').addEventListener('input', apply);
  select.addEventListener('change', apply);
  apply();

  const foot = make('p', t.note, 'atlas-note');
  $('content').append(foot);
  $('status').hidden = true;
  $('content').hidden = false;
}

main().catch(() => { $('status').textContent = t.error; });
