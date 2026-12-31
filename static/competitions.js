const form = document.querySelector('form');
const nav = document.querySelector('nav');
const results = document.querySelector('#results');
const stamp = document.querySelector('#stamp');
function node(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

function card(e) {
  const article = document.createElement('article');
  const head = document.createElement('div');
  head.append(node('small', e.category + ' · ' + e.level), node('h2', e.title), node('small', '资格范围 · ' + e.scope));
  const body = document.createElement('div');
  for (const w of e.windows) {
    body.append(node('strong', w.label), node('p', w.scope + '　' + w.note));
  }
  if (!e.windows.length) body.append(node('p', [e.nature, e.precision, e.deadline || e.when].join(' · ')));
  body.append(node('p', '费用　' + e.fee));
  if (e.author_comment) body.append(node('blockquote', '站长评价　' + e.author_comment));
  if (e.star) body.append(node('strong', '推荐优先级　' + '★'.repeat(e.star)));
  const more = document.createElement('details');
  more.append(node('summary', '参赛资格与时间原文'), node('p', e.who), node('p', e.when), node('p', e.note));
  body.append(more);
  const seen = new Set();
  for (const s of e.sources) {
    if (!/^https?:\/\//i.test(s.url) || seen.has(s.url)) continue;
    seen.add(s.url);
    const link = node('a', s.label + ' ↗');
    link.href = s.url;
    link.rel = 'noopener noreferrer';
    link.target = '_blank';
    body.append(link);
  }
  article.append(head, body);
  return article;
}

function render({ events, metadata, today }) {
  stamp.textContent = '数据核查于 ' + metadata.checked + '　·　北京时间 ' + today + '。' + metadata.scope_note;
  const filters = [...form.querySelectorAll('select')];
  for (const select of filters) {
    select.add(new Option('全部', ''));
    for (const value of new Set(events.map(e => e[select.name]))) select.add(new Option(value, value));
  }
  const groups = [
    ['即将截止', e => e.windows.some(w => w.soon), '未来 14 天内截止的已核报名窗口'],
    ['本月可报名', e => e.windows.some(w => w.month), '本月仍可报名或即将开放的已核窗口'],
    ['提前准备', e => e.preparing, '按原始备赛月份整理，不能据此判断开放报名。'],
    ['全部竞赛', () => true, metadata.note],
  ];
  let active = 3;
  function refresh() {
    const q = form.elements.query.value.trim().toLowerCase();
    const rows = events.filter(e => filters.every(f => !f.value || f.value === e[f.name]) &&
      [e.title, e.category, e.content, ...e.windows.map(w => w.track)].join(' ').toLowerCase().includes(q));
    nav.replaceChildren(...groups.map(([label, include], i) => {
      const button = node('button', label + ' ' + rows.filter(include).length);
      button.setAttribute('aria-pressed', String(active === i));
      button.onclick = () => { active = i; refresh(); nav.children[i].focus(); };
      return button;
    }));
    const selected = rows.filter(groups[active][1]);
    if (active === 0) {
      const end = e => e.windows.filter(w => w.soon).map(w => w.end).sort()[0];
      selected.sort((a, b) => end(a).localeCompare(end(b)));
    }
    results.replaceChildren(node('p', groups[active][2]), ...selected.map(card));
    if (!selected.length) results.append(node('p', '当前条件下没有匹配记录。'));
  }
  form.oninput = refresh;
  form.onreset = () => setTimeout(refresh);
  form.onsubmit = event => event.preventDefault();
  refresh();
}

fetch('/api/competitions').then(r => {
  if (!r.ok) throw new Error();
  return r.json();
}).then(render).catch(() => { stamp.textContent = '竞赛资料加载失败，请刷新重试。'; });
