// Mutual-aid board for every school. Each school page shows its own section; anyone can read any school's section
// or the all-schools stream, and a signed-in member can post to any school. Everything the reader sees is built
// with textContent; links are only made for https hosts the server lists for that post's school.
const API = '/api/aid';
const STATUS = { pending: '审核中', approved: '已公开', rejected: '未通过', removed: '已下线' };
const FLAG = { contact: '含联系方式', risk_word: '含高风险词', reported: '被多人举报' };
const REASONS = { spam: '垃圾广告', abuse: '辱骂攻击', privacy: '泄露隐私', misleading: '信息误导', other: '其他' };
const MESSAGES = {
  unauthenticated: '请先登录后再操作。', daily_limit: '今天的发帖次数已用完（所有学校合计），明天再来。', post_cooldown: '发得太快了，请稍等一分钟。',
  duplicate_post: '这条内容刚刚提交过了（发到别的学校也算）。', link_not_allowed: '只能放目标学校官网或政府网站（gov.cn）的 https 链接。',
  markup_not_allowed: '只能写文字，不能放图片或代码。', invalid_title: '标题需要 1 到 40 个字。', invalid_body: '正文需要 1 到 800 个字。',
  invalid_category: '请选择分类。', invalid_campus: '请选择校区。', invalid_validity: '请选择有效期。', account_changed: '登录状态变了，请刷新页面。',
  forbidden: '没有权限。', own_post: '不能审核自己的帖子。', flags_need_acknowledgement: '这条帖子被标记了，请勾选「已人工核对」再通过。',
  note_required: '请填写理由。', review_changed: '这条已被别人处理，请刷新。', too_many_reports: '举报太频繁，请稍后再试。', not_found: '找不到这条帖子。',
  unknown_school: '没有这所学校。',
};

const el = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};

function allowedHost(raw, hosts) {
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && hosts.some(h => url.hostname === h || url.hostname.endsWith('.' + h));
  } catch { return false; }
}

/** Plain text with the official links turned into anchors; nothing else is ever interpreted. */
export function richText(text, hosts = []) {
  const paragraph = el('p');
  let last = 0;
  for (const match of text.matchAll(/https:\/\/[^\s<>"'，。；、）)】]+/g)) {
    paragraph.append(text.slice(last, match.index));
    if (allowedHost(match[0], hosts)) {
      const link = el('a', match[0]);
      link.href = match[0];
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      paragraph.append(link);
    } else {
      paragraph.append(match[0]);
    }
    last = match.index + match[0].length;
  }
  paragraph.append(text.slice(last));
  return paragraph;
}

async function call(path, options = {}) {
  const response = await fetch(API + path, {
    credentials: 'same-origin',
    ...options,
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  let data = {};
  try { data = await response.json(); } catch { /* empty body */ }
  if (!response.ok) {
    const error = new Error(MESSAGES[data.detail] || '操作没有成功，请稍后再试。');
    error.code = data.detail;
    throw error;
  }
  return data;
}

let schoolList;
async function loadSchools() {
  schoolList ??= fetch('/campus/schools?lang=zh-CN').then(r => (r.ok ? r.json() : [])).catch(() => []);
  return schoolList;
}

export async function mountSchoolAid(root, schoolId) {
  if (!root || !schoolId) return;
  let state = null;
  let view = 'school';
  let category = '';
  let composing = false;
  let queueSchool = '';
  const schools = await loadSchools();
  const nameOf = id => schools.find(s => s.id === id)?.name || id;
  const status = el('p', '', 'aid-status');
  status.setAttribute('role', 'status');
  const say = (message, bad = false) => { status.textContent = message; status.dataset.bad = bad ? '1' : ''; };

  async function load() {
    const scope = view === 'all' ? 'all' : schoolId;
    state = await call('/' + scope + (category ? '?category=' + category : ''));
    draw();
  }

  function tabs() {
    const row = el('div', '', 'aid-tabs');
    for (const [key, label] of [['school', nameOf(schoolId) + '的互助区'], ['all', '全部学校']]) {
      const button = el('button', label);
      button.type = 'button';
      button.setAttribute('aria-pressed', String(view === key));
      button.onclick = () => { view = key; load().catch(() => say('加载失败，请稍后再试。', true)); };
      row.append(button);
    }
    const switcher = el('select');
    switcher.setAttribute('aria-label', '切换到其他学校的互助区');
    switcher.append(new Option('去其他学校的互助区…', ''));
    for (const school of schools) if (school.id !== schoolId) switcher.append(new Option(school.name, school.id));
    switcher.onchange = () => { if (switcher.value) location.assign('/campus/' + encodeURIComponent(switcher.value) + '#school-aid'); };
    row.append(switcher);
    return row;
  }

  function chips() {
    const row = el('div', '', 'aid-chips');
    for (const [key, label] of [['', '全部'], ...Object.entries(state.categories)]) {
      const button = el('button', label);
      button.type = 'button';
      button.setAttribute('aria-pressed', String(category === key));
      button.onclick = () => { category = key; load().catch(() => say('加载失败，请稍后再试。', true)); };
      row.append(button);
    }
    return row;
  }

  function entryCard(entry) {
    const card = el('article', '', 'aid-card' + (entry.sample ? ' is-sample' : ''));
    const head = el('header');
    head.append(el('h3', entry.title));
    head.append(el('span', entry.school_name, 'aid-tag aid-school'));
    head.append(el('span', state.categories[entry.category], 'aid-tag'));
    if (entry.school === 'gdut' && state.gdut_campuses[entry.campus] && entry.campus !== 'all') head.append(el('span', state.gdut_campuses[entry.campus], 'aid-tag'));
    if (entry.sample) head.append(el('span', '示例', 'aid-tag aid-sample'));
    if (entry.solved) head.append(el('span', '已解决', 'aid-tag aid-solved'));
    card.append(head, richText(entry.body, entry.link_hosts || []));
    const foot = el('footer');
    foot.append(el('span', entry.author + ' → ' + entry.school_name + ' · 有效至 ' + entry.expires_on));
    if (state.username && !entry.mine && !entry.sample) {
      const select = el('select');
      select.setAttribute('aria-label', '举报原因');
      for (const [value, label] of Object.entries(REASONS)) select.append(new Option('举报：' + label, value));
      const button = el('button', '举报');
      button.type = 'button';
      button.onclick = async () => {
        try {
          const result = await call('/' + entry.school + '/posts/' + entry.id + '/report', { method: 'POST', body: { username: state.username, reason: select.value } });
          say(result.duplicate ? '你已经举报过这条了。' : '已收到举报，版主会查看。');
        } catch (error) { say(error.message, true); }
      };
      foot.append(select, button);
    }
    if (entry.mine) {
      const button = el('button', entry.solved ? '改为未解决' : '标记已解决');
      button.type = 'button';
      button.onclick = async () => {
        try { await call('/' + entry.school + '/posts/' + entry.id + '/solved', { method: 'POST', body: { username: state.username, solved: !entry.solved } }); await load(); }
        catch (error) { say(error.message, true); }
      };
      foot.append(button);
    }
    card.append(foot);
    return card;
  }

  function composer() {
    const form = el('form', '', 'aid-form');
    const field = (label, control) => { const wrap = el('label'); wrap.append(el('span', label), control); return wrap; };
    const target = el('select');
    for (const school of schools) target.append(new Option(school.name, school.id));
    target.value = schoolId;
    const category_ = el('select');
    for (const [key, label] of Object.entries(state.categories)) category_.append(new Option(label, key));
    const campus = el('select');
    for (const [key, label] of Object.entries(state.gdut_campuses)) campus.append(new Option(label, key));
    const campusField = field('校区', campus);
    const syncCampus = () => { campusField.hidden = target.value !== 'gdut'; };
    target.onchange = syncCampus;
    syncCampus();
    const title = el('input');
    Object.assign(title, { type: 'text', maxLength: state.limits.title, required: true, placeholder: '一句话说清楚' });
    const body = el('textarea');
    Object.assign(body, { rows: 5, maxLength: state.limits.body, required: true, placeholder: '写清时间、地点和需要什么帮助。' });
    const days = el('select');
    for (const value of state.valid_days) days.append(new Option(value + ' 天', String(value)));
    days.value = '30';
    const count = el('small', '0 / ' + state.limits.body);
    body.oninput = () => { count.textContent = body.value.length + ' / ' + state.limits.body; };
    const rules = el('p', '只能写文字，不要留手机号、微信、QQ；链接只能是目标学校官网或政府网站的 https 地址。新账号每天最多发 ' + state.limits.daily_new + ' 条（所有学校合计），提交后先由版主审核。', 'aid-rules');
    const submit = el('button', '提交审核', 'aid-primary');
    submit.type = 'submit';
    const cancel = el('button', '取消');
    cancel.type = 'button';
    cancel.onclick = () => { composing = false; draw(); };
    const row = el('div', '', 'aid-actions');
    row.append(submit, cancel);
    form.append(field('发到哪所学校', target), field('分类', category_), campusField, field('标题', title), field('正文', body), count, field('有效期', days), rules, row);
    form.onsubmit = async event => {
      event.preventDefault();
      submit.disabled = true;
      try {
        const result = await call('/' + target.value + '/posts', { method: 'POST', body: {
          username: state.username, category: category_.value, campus: target.value === 'gdut' ? campus.value : 'all',
          title: title.value, body: body.value, valid_days: Number(days.value),
        } });
        composing = false;
        await load();
        say((result.flags.length ? '已提交到' + result.school_name + '。这条帖子被标记为「' + result.flags.map(f => FLAG[f]).join('、') + '」，版主会人工复核后再决定是否公开。'
          : '已提交到' + result.school_name + '，版主审核通过后会公开。'));
      } catch (error) {
        say(error.message, true);
        submit.disabled = false;
      }
    };
    return form;
  }

  function mineList() {
    if (!state.mine.length) return null;
    const box = el('details', '', 'aid-mine');
    box.append(el('summary', '我的帖子（' + state.mine.length + '）'));
    for (const item of state.mine) {
      const line = el('p');
      line.append(el('strong', STATUS[item.status] || item.status), ' · ' + item.school_name + ' · ' + item.title);
      if (item.flags.length) line.append(' · ' + item.flags.map(f => FLAG[f] || f).join('、'));
      if (item.status === 'rejected' && item.note) line.append(' · 理由：' + item.note);
      box.append(line);
    }
    return box;
  }

  function moderation() {
    const box = el('section', '', 'aid-admin');
    box.append(el('h3', '审核队列'));
    const filter = el('select');
    filter.setAttribute('aria-label', '按学校筛选');
    const list = el('div');
    const log = el('div');
    box.append(filter, list, el('h4', '最近审核记录'), log);
    async function refresh() {
      const query = queueSchool ? '?school=' + encodeURIComponent(queueSchool) : '';
      const [queue, history] = await Promise.all([call('/admin/queue' + query), call('/admin/log' + query)]);
      const total = Object.values(queue.counts).reduce((a, b) => a + b, 0);
      filter.replaceChildren(new Option('全部学校（待审 ' + total + '）', ''));
      const known = queue.all_schools ? Object.keys(queue.counts) : queue.schools;
      for (const id of known) filter.append(new Option(nameOf(id) + '（待审 ' + (queue.counts[id] || 0) + '）', id));
      filter.value = queueSchool;
      filter.onchange = () => { queueSchool = filter.value; refresh().catch(() => say('审核队列加载失败。', true)); };
      list.replaceChildren();
      const items = [...queue.pending, ...queue.reported.filter(r => !queue.pending.some(p => p.id === r.id))];
      if (!items.length) list.append(el('p', '队列是空的。', 'aid-empty'));
      for (const item of items) list.append(queueCard(item, refresh));
      log.replaceChildren(...history.items.slice(0, 20).map(row => el('p', new Date(row.created * 1000).toLocaleString('zh-CN', { hour12: false }) + ' · ' + row.moderator + ' · ' + ({ approve: '通过', reject: '驳回', remove: '删除', dismiss_reports: '驳回举报' }[row.action] || row.action) + ' · ' + row.school_name + ' · ' + row.title + (row.note ? ' · ' + row.note : ''))));
      if (!history.items.length) log.append(el('p', '还没有审核记录。', 'aid-empty'));
    }
    refresh().catch(() => say('审核队列加载失败。', true));
    return box;
  }

  function queueCard(item, refresh) {
    const card = el('article', '', 'aid-card aid-queue');
    const head = el('header');
    head.append(el('h3', item.title), el('span', item.school_name, 'aid-tag aid-school'), el('span', state.categories[item.category], 'aid-tag'), el('span', '作者 ' + item.author, 'aid-tag'));
    for (const flag of item.flags) head.append(el('span', FLAG[flag] || flag, 'aid-tag aid-flag'));
    if (item.reports) head.append(el('span', item.reports + ' 人举报', 'aid-tag aid-flag'));
    card.append(head, richText(item.body, []));
    const note = el('input');
    Object.assign(note, { type: 'text', maxLength: 200, placeholder: '审核备注（驳回或删除时必填）' });
    const ack = el('input');
    ack.type = 'checkbox';
    const ackLabel = el('label', '', 'aid-ack');
    ackLabel.append(ack, ' 已人工核对被标记的内容');
    const actions = el('div', '', 'aid-actions');
    const act = (label, action, primary) => {
      const button = el('button', label, primary ? 'aid-primary' : '');
      button.type = 'button';
      button.onclick = async () => {
        try {
          await call('/admin/posts/' + item.id + '/review', { method: 'POST', body: { username: state.username, action, note: note.value, acknowledge: ack.checked } });
          await refresh();
          await load();
        } catch (error) { say(error.message, true); }
      };
      return button;
    };
    if (item.status === 'pending') actions.append(act('通过', 'approve', true), act('驳回', 'reject'));
    else actions.append(act('驳回举报', 'dismiss_reports'));
    actions.append(act('删除', 'remove'));
    card.append(note);
    if (item.flags.length) card.append(ackLabel);
    card.append(actions);
    return card;
  }

  function emptyText() {
    if (view === 'all') return '各学校还没有已通过审核的帖子。可以先去某所学校的互助区发第一条。';
    if (category) return '这个分类下还没有已审核的帖子。';
    return '「' + nameOf(schoolId) + '」的互助区刚刚开放，还没有帖子。' + (state.username ? '你可以发第一条，' : '登录后可以发第一条，') + '帖子先审后发，通过审核才会公开。';
  }

  function draw() {
    root.replaceChildren();
    const title = el('h2', '互助区');
    title.id = 'school-aid-title';
    root.append(title);
    root.append(el('p', '每所学校一个区，任何人都能浏览，登录后可以给任意学校发帖。帖子先审后发，只允许文字和官方链接；不是官方服务，请勿提供隐私。', 'aid-note'));
    root.append(tabs());
    root.append(chips());
    const toolbar = el('div', '', 'aid-toolbar');
    if (state.username) {
      const post = el('button', composing ? '收起表单' : '发布互助帖', 'aid-primary');
      post.type = 'button';
      post.onclick = () => { composing = !composing; draw(); };
      toolbar.append(post, el('small', '已登录：' + state.username));
    } else {
      const login = el('a', '登录或注册后发帖 ↗');
      login.href = '/account';
      toolbar.append(login);
    }
    root.append(toolbar);
    if (composing && state.username) root.append(composer());
    root.append(status);
    const mine = state.username ? mineList() : null;
    if (mine) root.append(mine);
    const list = el('div', '', 'aid-list');
    if (!state.entries.length) list.append(el('p', emptyText(), 'aid-empty'));
    for (const entry of state.entries) list.append(entryCard(entry));
    root.append(list);
    if (state.moderator) root.append(moderation());
    root.hidden = false;
  }

  try { await load(); } catch { root.hidden = true; }
}
