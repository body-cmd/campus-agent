import {language, languages, schoolName, regionName, areaName, schoolKeywords, normalizeSchoolQuery} from './i18n.js';
import {localDateISO} from './calendar.js';
import {requestedSchool, schoolPreference} from './school-choice.js';
import {setSchoolBackground} from './school-background.js';

const $ = id => document.getElementById(id);
const zh = language.startsWith('zh');
const translations = {ja:['チャット','キャンパス','生活','学習室','スタジオ','プランナー'],ko:['채팅','캠퍼스','생활','학습실','스튜디오','플래너'],es:['Chat','Campus','Vida','Sala de estudio','Estudio','Agenda'],fr:['Discussion','Campus','Vie','Espace d’étude','Studio','Agenda']};
const t = (cn,en) => zh ? cn : (translations[language]?.[({Chat:0,Campus:1,Life:2,'Study room':3,Studio:4,Planner:5}[en])] ?? en);
const input = id => $(id).querySelector('input');
const dialog = document.querySelector('dialog');
const frame = document.querySelector('iframe');
const area = document.querySelector('textarea');
const url = new URL(location.href);
const demo = document.body.hasAttribute('data-demo');
const sections = {
  general:[t('校友交流','Discussion')],
  question:[t('课程答疑','Q&A'),t('想弄懂的知识点','Concept or question'),t('课程或学科','Course or subject'),t('写下你的尝试和卡住的步骤。请勿上传考试题或代写请求。','Describe your attempt and where you got stuck. No restricted exam content or requests for completed assignments.')],
  course:[t('选课经验','Courses'),t('课程名称或代码','Course name or code'),t('院系与学期','Department and term'),t('分享先修要求、授课语言、作业量或选课建议。','Share prerequisites, language of instruction, workload or registration tips.')],
  housing:[t('住宿通勤','Housing'),t('想了解的区域','Area of interest'),t('校区或交通方式','Campus or transport'),t('交流住宿和通勤体验。请勿发布具体门牌、个人联系方式或付款要求。','Share housing and travel tips. No exact addresses, personal contacts or payment requests.')],
  arrival:[t('新生与交换','New arrivals'),t('入学问题','Arrival question'),t('校区与入学学期','Campus and intake'),t('交流报到、校园卡、图书馆和语言支持。请勿公开证件信息。','Ask about orientation, student cards, libraries or language support. Keep ID details private.')],
  club:[t('社团活动','Clubs'),t('社团或活动','Club or event'),t('日期、时间与时区','Date, time and time zone'),t('说明参加条件、活动语言、无障碍条件和集合区域。','Describe who can join, language, accessibility and meeting area.')],
  lost:[t('寻物','Lost'),t('丢失物品','Lost item'),t('大致地点与日期','Approximate location and date'),t('描述外观，保留一项特征用于核对。','Describe the item. Keep one detail private for verification.')],
  found:[t('招领','Found'),t('捡到的物品','Found item'),t('拾取区域与日期','Area and date found'),t('写明交给了哪个服务台，请勿公开证件号码。','Name the service desk. Leave out ID numbers.')],
  sale:[t('二手','Secondhand'),t('物品名称','Item name'),t('价格与币种，或免费','Price and currency, or free'),t('描述成色和交接区域。平台不处理支付。','Describe condition and pickup area. No payments are processed here.')],
  exchange:[t('语言互换','Language exchange'),t('我可以教的语言','Language offered'),t('我想练习的语言','Language wanted'),t('写下交流方式、时区和方便的时间。','Share a practice format, time zone and availability.')],
  study:[t('学习搭子','Study groups'),t('课程或学习目标','Course or goal'),t('时间和时区','Schedule and time zone'),t('写下学习计划、人数和线上或线下偏好。','Describe your plan, group size and preferred meeting format.')],
};
let category = 'all';
const labels = {all:t('全部','All'),...Object.fromEntries(Object.entries(sections).map(([key,values])=>[key,values[0]]))};
for (const [key,label] of Object.entries(labels)) {
  const chip = button(label, () => { category = key; renderTopics(); });
  chip.dataset.category = key;
  chip.className = 'secondary';
  $('categories').append(chip);
  if (key !== 'all') $('category').add(new Option(label,key));
}
$('topic-search').ariaLabel = $('topic-search').placeholder = t('搜索帖子、回复或用户名','Posts, replies or usernames');
$('topic-filter').ariaLabel = t('筛选帖子','Filter posts');
$('topic-search').oninput = renderTopics;
$('topic-filter').onchange = renderTopics;
$('topic-filter').querySelector('[value=mine]').hidden = demo;
$('language').textContent = languages[language];
$('language').onclick = () => {
  const next = new URL(location.href);
  const code = t('en','zh-CN');
  try {
    localStorage.setItem('campus-agent:language',code);
    next.searchParams.delete('lang');
  } catch { next.searchParams.set('lang',code); }
  if (next.href === location.href) location.reload();
  else location.assign(next.href);
};
let schools = [], school, schoolPhotos = {}, entries = [], user, pending, version = 0;
let selected = new Date();
const refreshPreference = schoolPreference($('remember-school'), () => school?.id, language);
const types = { event:t('校园活动','Event'), journal:t('个人日志','Journal'), topic:t('发起讨论','New topic'), reply:t('回复','Reply') };
const reasons = {spam:t('广告或刷屏','Spam'), abuse:t('侮辱或骚扰','Harassment'), privacy:t('泄露隐私','Exposed personal data'),
  misleading:t('虚假信息','Misleading information'), other:t('其他','Other')};
let hiddenQueue = false;
let queueRequest = 0;
const reportDialog = $('report-dialog');
for (const [value,label] of Object.entries(reasons)) $('report-reason').add(new Option(label,value));
$('report-cancel').onclick = () => reportDialog.close();
reportDialog.oncancel = e => { if ($('report-submit').disabled) e.preventDefault(); };
function reportEntry(entry) {
  const author = user;
  const scope = school.id;
  $('report-preview').textContent = [entry.title,entry.detail,entry.body].filter(Boolean).join(' · ');
  $('report-status').textContent = '';
  $('report-reason').selectedIndex = -1;
  $('report-form').onsubmit = async event => {
    event.preventDefault();
    if ($('report-submit').disabled) return;
    $('report-submit').disabled = $('report-cancel').disabled = true;
    try {
      const response = await fetch('/api/campus/' + scope + '/' + entry.id + '/report', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({username:author,reason:$('report-reason').value}),
      });
      if (response.status === 429) {
        $('report-status').textContent = t('请稍后再试。','Please try again later.');
        return;
      }
      if (!response.ok) throw new Error();
      reportDialog.close();
      await refresh();
    } catch {
      $('report-status').textContent = t('提交失败，请刷新并确认登录状态。','Refresh and check your sign-in.');
    } finally { $('report-submit').disabled = $('report-cancel').disabled = false; }
  };
  reportDialog.showModal();
}

async function reviewEntry(entry,action) {
  if (action === 'hidden' && !confirm(t('隐藏这条内容及其回复？可在已隐藏列表恢复。','Hide this content and replies? You can restore it later.'))) return;
  try {
    const response = await fetch('/api/campus/' + school.id + '/' + entry.id + '/review', {
      method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify({username:user,action}),
    });
    if (!response.ok) throw new Error();
  } catch {
    alert(t('审核状态已变化或操作失败，请重新核对。','Review changed or failed. Check the queue again.'));
  }
  await refresh();
}
async function loadReviews() {
  const request = ++queueRequest;
  const list = $('review-items');
  $('reviews').hidden = false;
  $('review-filter').textContent = hiddenQueue ? t('返回待审核','Pending reports') : t('查看已隐藏','View hidden');
  list.textContent = t('加载中…','Loading…');
  try {
    const response = await fetch('/api/campus/' + school.id + '/reviews?hidden=' + hiddenQueue,{cache:'no-store'});
    if (!response.ok) throw new Error();
    const {items} = await response.json();
    if (request !== queueRequest) return;
    list.replaceChildren();
    if (!items.length) list.textContent = hiddenQueue ? t('没有已隐藏的内容。','No hidden posts.') : t('暂无待处理举报。','No pending reports.');
    for (const entry of items) {
      const card = article(entry,false);
      const codes = entry.reasons.split(',');
      card.append(node('small', [codes.length + t(' 次举报',' reports'), ...new Set(codes.map(code=>reasons[code]))].join(' · ')));
      if (hiddenQueue) card.append(button(t('恢复公开','Restore'),()=>reviewEntry(entry,'restored')));
      else card.append(button(t('保留内容','Dismiss'),()=>reviewEntry(entry,'dismissed')),
        button(t('隐藏内容','Hide'),()=>reviewEntry(entry,'hidden')));
      list.append(card);
    }
  } catch {
    if (request === queueRequest) list.textContent = t('无法加载审核队列，请刷新。','Unable to load reports. Refresh to retry.');
  }
}
$('review-filter').onclick = () => { hiddenQueue = !hiddenQueue; loadReviews(); };
const encode = encodeURIComponent;
if (!zh) {
  document.documentElement.lang = language;
  const navLabels = {en:['Chat','Campus','Life','Study room','Studio','Planner'],ja:['チャット','キャンパス','生活','学習室','スタジオ','プランナー'],ko:['채팅','캠퍼스','생활','학습실','스튜디오','플래너'],es:['Chat','Campus','Vida','Sala de estudio','Estudio','Agenda'],fr:['Discussion','Campus','Vie','Espace d’étude','Studio','Agenda']}[language] ?? ['Chat','Campus','Life','Study room','Studio','Planner'];
  const navPaths = ['/', '/campus', '/life', '/learn', '/studio', '/planner'];
  document.querySelectorAll('nav a').forEach((node,i) => { if (navPaths.includes(node.pathname)) node.textContent = navLabels[navPaths.indexOf(node.pathname)]; });
  for (const [field, label] of [[$('search'),'Search schools'],[input('lookup'),'Search the library site'],[input('locate'),'Campus or building']]) {
    field.placeholder = field.ariaLabel = label;
  }
  $('school').ariaLabel = 'School';
  $('continent').ariaLabel = 'Region';
  $('area').ariaLabel = 'Province or country';
  $('next').ariaLabel = 'Next month';
  $('prev').ariaLabel = 'Previous month';
  area.ariaLabel = 'Content';
}
function node(tag, value) {
  const item = document.createElement(tag);
  item.textContent = value;
  return item;
}
function button(title, action) {
  const item = node('button', title);
  item.type = 'button';
  item.onclick = action;
  return item;
}
function link(title, href, target = node('a', title)) {
  target.textContent = title + ' ↗';
  target.href = href;
  target.target = '_blank';
  target.rel = 'noopener noreferrer';
  return target;
}
function siteSearch(source, query) {
  const search = 'site:' + new URL(source).hostname + ' ' + query;
  return 'https://www.bing.com/search?q=' + encode(search);
}
function updateMaps(show = false) {
  const place = input('locate').value.trim();
  const query = encode((school.region === '中国内地' ? school.name : school.english_name) + ' ' + place);
  $('maps').replaceChildren(
    link(t('高德地图','Amap'), 'https://uri.amap.com/search?keyword=' + query + '&callnative=0'),
    link(t('百度地图','Baidu'), 'https://map.baidu.com/search/' + query),
    link('Google', 'https://www.google.com/maps/search/?api=1&query=' + query)
  );
  frame.hidden = !show;
  if (show) frame.src = 'https://maps.google.com/maps?q=' + query + '&z=16&output=embed';
  else frame.removeAttribute('src');
}
$('locate').onsubmit = e => { e.preventDefault(); updateMaps(true); };
input('locate').oninput = () => updateMaps();
for (const place of zh ? ['图书馆','食堂','体育馆','校医院','宿舍'] : ['Library','Dining','Gym','Clinic','Dorms']) {
  const shortcut = button(place, () => { input('locate').value = place; updateMaps(); });
  shortcut.className = 'secondary';
  $('places').append(shortcut);
}
$('lookup').onsubmit = e => {
  e.preventDefault();
  window.open(siteSearch(school.services.library, input('lookup').value), '_blank', 'noopener,noreferrer');
};
function services() {
  const {library,library_hours,homepage,calendar} = school.services;
  const localTerms = {
    Japan:['開館時間','学年暦','ニュース'], 'South Korea':['도서관 이용시간','학사 일정','뉴스'],
    Germany:['Öffnungszeiten','Semestertermine','Nachrichten'], France:['horaires','calendrier universitaire','actualités'],
    Brazil:['horário de funcionamento','calendário acadêmico','notícias'],
    Taiwan:['開館時間','行事曆','校園新聞'],
  };
  const country = school.area?.en;
  const [hours,terms,newsQuery] = school.region === '中国内地' ? ['开放时间','校历','校园新闻'] :
    ['Chile','Mexico','Argentina'].includes(country) ? ['horarios','calendario académico','noticias'] :
    localTerms[country] ?? ['opening hours','academic calendar','campus news'];
  $('resources').replaceChildren(link(t('图书馆官网','Library'),library),
    link(t('开放时间','Hours') + (library_hours ? '' : t('检索',' search')),library_hours || siteSearch(library,hours)));
  link(calendar ? t('官方校历','Official calendar') : t('官网查校历','Find calendar'),
    calendar || siteSearch(homepage,terms), $('official'));
  const news = {tsinghua:'https://www.tsinghua.edu.cn/news.htm',pku:'https://news.pku.edu.cn/',
    fudan:'https://news.fudan.edu.cn/'}[school.id];
  const highlight = {
    tsinghua:['清华与港中大（深圳）联合主办 APEC 大学领导人论坛','APEC university leaders forum','https://www.tsinghua.edu.cn/info/1177/129390.htm'],
    pku:['北大地理与环境讲坛暨国际青年论坛','Geography and environment forum','https://news.pku.edu.cn/info/7921/3347501.htm'],
    fudan:['复旦举办国际传播与全球领导力论坛','International communication and leadership forum','https://news.fudan.edu.cn/2026/1130/c1268a151319/page.htm'],
  }[school.id];
  $('highlight').hidden = !highlight;
  $('highlight').replaceChildren();
  if (highlight) $('highlight').append(node('small', t('校方报道精选','From university news')),
    link(t(highlight[0],highlight[1]),highlight[2]));
  $('news').replaceChildren(link(t('学校官网','University'), homepage),
    link(news ? t('新闻中心','News') : t('检索新闻','Find news'), news || siteSearch(homepage,newsQuery)));
  updateMaps();
}

function savedKey() {
  return 'campus-agent:saved-topics:' + (demo ? 'demo:' : 'live:') + school.id;
}
function savedTopics() {
  try {
    const ids = JSON.parse(localStorage.getItem(savedKey()));
    return new Set(Array.isArray(ids) ? ids.filter(Number.isSafeInteger) : []);
  } catch { return new Set(); }
}
function saveButton(id, saved) {
  const control = button('', () => {
    const ids = savedTopics();
    if (saved) ids.delete(id);
    else ids.add(id);
    try {
      if (ids.size) localStorage.setItem(savedKey(), JSON.stringify([...ids]));
      else localStorage.removeItem(savedKey());
    } catch {
      $('save-status').textContent = t('无法更新收藏，请检查浏览器存储设置。','Could not update saved posts. Check browser storage settings.');
      return;
    }
    $('save-status').textContent = '';
    saved = !saved;
    if (!saved && $('topic-filter').value === 'saved') {
      renderTopics();
      $('topic-filter').focus();
    } else update();
  });
  function update() {
    control.textContent = saved ? t('★ 已收藏','★ Saved') : t('☆ 收藏','☆ Save');
    control.setAttribute('aria-pressed', String(saved));
  }
  control.className = 'topic-save';
  update();
  return control;
}
$('topic-reset').onclick = () => {
  category = 'all';
  $('topic-filter').value = 'all';
  $('topic-search').value = '';
  renderTopics();
  $('topic-search').focus();
};
function renderTopics() {
  const filter = $('topic-filter').value;
  const query = normalizeSchoolQuery($('topic-search').value);
  const terms = query.split(' ');
  const saved = savedTopics();
  const replies = new Map();
  for (const entry of entries) {
    if (entry.kind !== 'reply') continue;
    if (!replies.has(entry.parent)) replies.set(entry.parent, []);
    replies.get(entry.parent).push(entry);
  }
  for (const list of replies.values()) list.sort((a,b) => a.created - b.created);
  for (const chip of $('categories').children) chip.setAttribute('aria-pressed',String(chip.dataset.category === category));
  const result = entries.filter(entry => {
    const kind = entry.category || 'general';
    if (entry.kind !== 'topic' || (category !== 'all' && kind !== category)) return false;
    const thread = replies.get(entry.id) || [];
    if (filter === 'mine' && !entry.mine) return false;
    if (filter === 'saved' && !saved.has(entry.id)) return false;
    if (filter === 'closed' && !entry.closed) return false;
    if (filter === 'open' && entry.closed) return false;
    if (filter === 'unanswered' && (entry.closed || thread.length)) return false;
    if (filter === 'active' && (entry.closed || !thread.length)) return false;
    if (!query) return true;
    const text = normalizeSchoolQuery([labels[kind],entry.title,entry.detail,entry.body,entry.author,
      ...thread.flatMap(reply => [reply.body,reply.author])].join(' '));
    return terms.every(term => text.includes(term));
  });
  if (filter === 'active') {
    const latest = entry => replies.get(entry.id).at(-1).created;
    result.sort((a,b) => latest(b) - latest(a));
  }
  const narrowed = category !== 'all' || !!query;
  $('topic-reset').hidden = !narrowed && filter === 'all';
  $('topic-count').textContent = result.length + t(' 条结果',result.length === 1 ? ' result' : ' results') +
    (filter === 'active' ? t(' · 按最新回复排序',' · Latest reply first') : '');
  $('topics').replaceChildren(...result.map(entry => article(entry,true,replies.get(entry.id),saved.has(entry.id))));
  if (!result.length) {
    let message = t('没有匹配的帖子，请换个关键词或清除筛选。','No matches. Try a different keyword or clear filters.');
    if (filter === 'mine' && !user) message = t('登录后查看自己的帖子。','Sign in to see your posts.');
    else if (!narrowed && filter === 'saved') message = saved.size
      ? t('收藏的帖子已不在本校最近的可见帖子中。','Your saved posts are outside this school’s recent visible posts.')
      : t('点击帖子下的“☆ 收藏”，即可在这里找到它。','Select ☆ Save on a post to find it here.');
    else if (!narrowed && filter === 'active') message = t('暂无收到回复的进行中帖子。','No open posts have replies yet.');
    else if (!narrowed && filter === 'unanswered') message = t('暂无等待首次回复的帖子。','No open posts are waiting for a first reply.');
    else if (!narrowed && filter === 'all') message = t('本校暂无帖子。','No posts at this school yet.');
    const empty = node('p',message);
    empty.className = 'section-note';
    $('topics').append(empty);
  }
}
async function changeStatus(entry) {
  const scope = school.id;
  try {
    const response = await fetch('/api/campus/' + scope + '/' + entry.id + '/listing', {
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:user,closed:!entry.closed}),
    });
    if (!response.ok) throw new Error();
    if (school.id === scope) await refresh();
  } catch { alert(t('更新失败，请刷新并检查登录状态。','Update failed. Refresh and check your sign-in.')); }
}
function article(entry, actions = true, replies = [], saved = false) {
  const card = node('article','');
  const stamp = new Date(entry.created*1000).toLocaleString(language, {dateStyle:'short',timeStyle:'short'});
  card.append(node('small', [labels[entry.category],entry.day,entry.author,entry.day ? '' : stamp,
    actions && entry.kind === 'topic' ? replies.length + t(' 条回复', replies.length === 1 ? ' reply' : ' replies') : '',
    entry.closed ? t('已结束','Closed') : ''].filter(Boolean).join(' · ')));
  if (entry.category) {
    const title = node('strong',entry.category === 'exchange' ? sections.exchange[1]+' · '+entry.title : entry.title);
    const detail = node('span',entry.category === 'exchange' ? sections.exchange[2]+' · '+entry.detail : entry.detail);
    title.className = 'listing-title';
    detail.className = 'listing-detail';
    card.classList.toggle('closed',!!entry.closed);
    card.append(title,detail);
  }
  card.append(node('p',entry.body));
  if (actions && entry.kind === 'topic' && !entry.closed) {
    card.append(button(types.reply, () => compose('reply',entry.id)));
  }
  if (actions && entry.category && entry.mine) {
    card.append(button(entry.closed ? t('重新开放','Reopen') : t('标记结束','Close listing'), () => changeStatus(entry)));
  }
  if (actions && entry.mine) card.append(removeButton(entry));
  if (actions && user && !entry.mine && entry.kind !== 'journal') {
    const report = button(entry.reported ? t('已举报','Reported') : t('举报','Report'), () => reportEntry(entry));
    report.disabled = !!entry.reported;
    card.append(report);
  }
  if (actions && entry.kind === 'topic') {
    card.append(saveButton(entry.id,saved));
    for (const reply of replies) card.append(article(reply));
  }
  return card;
}
function removeButton(entry) {
  const remove = button(t('删除','Delete'), async () => {
    if (!confirm(entry.kind === 'topic' ? t('删除话题并隐藏全部回复？','Remove topic and hide replies?') : t('确认删除这条记录？','Delete this entry?'))) return;
    remove.disabled = true;
    const current = version;
    try {
      const result = await fetch('/api/campus/' + school.id + '/' + entry.id + '/remove', {method:'POST'});
      if (current !== version) return;
      if (!result.ok) throw new Error();
      await refresh();
    } catch {
      remove.disabled = false;
      alert(t('删除失败，请刷新重试。','Could not delete. Refresh and retry.'));
    }
  });
  remove.className = 'remove';
  return remove;
}
function list(kind,id,empty) {
  const items = entries.filter(entry => entry.kind === kind);
  if (kind === 'event') items.sort((a,b) => a.day.localeCompare(b.day));
  const target = $(id);
  target.replaceChildren(...items.map(item => article(item)));
  if (!items.length) {
    const p = node('p',empty);
    p.className = 'section-note';
    target.append(p);
  }
}
function drawCalendar() {
  const year = selected.getFullYear(), month = selected.getMonth();
  const day = localDateISO(selected);
  const first = new Date(year,month,1);
  $('month').textContent = selected.toLocaleDateString(language,{year:'numeric',month:'long'});
  const grid = $('days');
  grid.replaceChildren();
  for (const label of zh ? '一二三四五六日' : ['Mo','Tu','We','Th','Fr','Sa']) grid.append(node('span',label));
  for (let i=0; i<(first.getDay()+6)%7; i++) grid.append(node('span',''));
  const marked = new Set(entries.map(item => item.day));
  for (let n=1; n<=new Date(year,month+1,0).getDate(); n++) {
    const date = new Date(year,month,n);
    const iso = localDateISO(date);
    const cell = button(n, () => { selected = date; drawCalendar(); $('days').querySelector('[aria-pressed=true]').focus({preventScroll:true}); });
    cell.setAttribute('aria-pressed',String(iso === day));
    cell.setAttribute('aria-label',iso);
    if (iso === localDateISO()) cell.setAttribute('aria-current','date');
    if (marked.has(iso)) cell.className = 'marked';
    grid.append(cell);
  }
  const daily = entries.filter(e => e.day === day);
  $('selection').textContent = day + ' · ' + (daily.length ? t('活动及日志 ','Entries ') + daily.length : t('暂无活动或日志','No entries'));
  $('daily').replaceChildren(...daily.map(e => article(e,false)));
}
function render() {
  ++queueRequest;
  $('reviews').hidden = true;
  $('review-items').replaceChildren();
  $('user').textContent = user || t('访客浏览','Guest');
  $('login').textContent = user ? t('账号管理','Account') : t('登录或注册','Sign in');
  drawCalendar();
  list('event','event-list',t('本月暂无活动，欢迎分享讲座、比赛或社团招新。','No events this month. Share a talk or club activity.'));
  list('journal','journal-list',user ? t('本月还没有日志。','No entries this month.') : t('登录后查看个人日志。','Sign in to see private entries.'));
  renderTopics();
}
async function refresh() {
  const request = ++version;
  user = null;
  entries = [];
  if (demo) {
    const day = localDateISO(selected).slice(0,7) + '-15';
    const author = t('示例 · 非真实投稿', 'Example · fictional');
    entries = [
      ...[
        ['lost',t('蓝色保温杯','Blue thermos'),t('图书馆 · 周一','Library · Monday'),t('杯盖上有一张贴纸。','There is a sticker on the lid.')],
        ['found',t('折叠伞','Folding umbrella'),t('食堂 · 周三','Dining hall · Wednesday'),t('已交至服务台，请核对颜色。','At the service desk. Please identify the colour.')],
        ['sale',t('微积分教材','Calculus textbook'),t('免费','Free'),t('有少量笔记，适合大一同学。','Light annotations, suitable for first-year students.')],
        ['exchange',t('普通话','Mandarin'),t('英语','English'),t('周末线上练习，每种语言各 20 分钟。','Online on weekends, 20 minutes per language.')],
        ['study',t('线性代数复习','Linear algebra review'),t('周六 14:00 · 学校当地时间','Sat 14:00 · campus time'),t('一起练习矩阵运算。','Practice matrix operations together.')],
        ['question',t('独立事件一定互斥吗？','Are independent events mutually exclusive?'),t('概率论','Probability'),t('我想到抛两次硬币，但不知道如何验证。','I tried two coin flips. How do I check this?')],
        ['course',t('编程入门','Intro to programming'),t('第一学期','First semester'),t('没有编程经验可以选这门课吗？','Is any prior coding experience required?')],
        ['housing',t('从宿舍到图书馆','Residence to library'),t('步行','Walking'),t('下雨天有没有带顶棚的路线？','Is there a covered route on rainy days?')],
        ['arrival',t('交换生报到','Exchange orientation'),t('新学期','New term'),t('在哪里领取校园卡？','Where can I pick up a student card?')],
        ['club',t('校园摄影散步','Campus photo walk'),t('周日 10:00 校园当地时间','Sun 10:00 campus time'),t('欢迎用手机参加，集合点在图书馆入口。','Bring a phone camera. Meet at the library entrance.')],
      ].map(([category,title,detail,body],i)=>({kind:'topic',id:i+2,category,title,detail,body,author,created:Date.now()/1000})),
      {kind:'event', day, author, body:t('校园读书会 · 点击日历的 15 日查看活动', 'Reading group · select the 15th to see this event')},
      {kind:'topic', id:1, day:'', author, created:Date.now()/1000,
        body:t('第一次去图书馆，怎么查周末的开放时间？', 'How can I check weekend library hours?')},
      {kind:'reply', parent:1, day:'', author, created:Date.now()/1000,
        body:t('在图书馆卡片点开放时间，留意分馆和假期公告。', 'Use the Hours link on the library card. Check branch and holiday notices.')},
    ];
    render();
    $('journal-list').textContent = t('体验版不接入个人日志。','Private journals are unavailable in this preview.');
    return;
  }
  render();
  $('status').textContent = t('加载中…','Loading…');
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const response = await fetch('/api/campus/' + school.id + '?month=' + localDateISO(selected).slice(0,7), {cache:'no-store', signal: controller.signal});
    clearTimeout(timeout);
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (request !== version) return;
    user = data.username;
    entries = data.entries;
    $('status').textContent = '';
    render();
    if (data.moderator) loadReviews();
  } catch {
    if (request === version) $('status').textContent = t('社区数据加载失败，请刷新重试。','Community unavailable. Try refreshing.');
  }
}
function listingFields() {
  const fields = sections[$('category').value];
  const active = pending.kind === 'topic' && fields.length>1;
  for (const [index,id] of ['listing-title','listing-detail'].entries()) {
    $(id).hidden = !active;
    input(id).required = active;
    input(id).disabled = !active;
    input(id).value = '';
    $(id).querySelector('span').textContent = active ? fields[index+1] : '';
  }
  area.placeholder = active ? fields[3] : t('填写内容','Write here');
}
$('category').onchange = listingFields;
function compose(kind,parent = null) {
  if (demo) return;
  if (!user) {
    if (confirm(t('登录后才能发布或写日志。前往工作台登录？','Sign in via the planner to post or write a journal?'))) location.assign($('login').href);
    return;
  }
  const day = ['event','journal'].includes(kind) ? localDateISO(selected) : '';
  pending = {kind,day,parent,username:user};
  $('topic-type').hidden = kind !== 'topic';
  $('category').value = category === 'all' ? 'general' : category;
  listingFields();
  $('heading').textContent = [schoolName(school),types[kind]].join(' · ');
  $('entry-date').value = day;
  $('entry-date').required = !!day;
  $('entry-date').hidden = !day;
  $('entry-date').ariaLabel = t('日期','Date');
  $('privacy').textContent = kind === 'journal' ? t('仅本人账号可见','Only your account can view this') :
    user + t(' · 用户名和内容将公开，请勿发布个人联系方式或隐私信息。',' · Username and post will be public. Avoid personal details.');
  area.value = '';
  $('warning').textContent = '';
  dialog.showModal();
  if (!$('listing-title').hidden) input('listing-title').focus();
  else area.focus();
}
for (const control of document.querySelectorAll('[data-kind]')) control.onclick = () => compose(control.dataset.kind);
$('cancel').onclick = () => dialog.close();
dialog.oncancel = e => { if ($('submit').disabled) e.preventDefault(); };
$('editor').onsubmit = async e => {
  e.preventDefault();
  if ($('submit').disabled) return;
  const listing = $('listing-title').hidden ? null : {
    category:$('category').value,title:input('listing-title').value.trim(),detail:input('listing-detail').value.trim(),
  };
  if (!area.value.trim() || (listing && (!listing.title || !listing.detail))) {
    $('warning').textContent = t('请填写完整内容。','Please complete all fields.');
    return;
  }
  $('submit').disabled = $('cancel').disabled = true;
  if (pending.day) pending.day = $('entry-date').value;
  try {
    const response = await fetch('/api/campus/' + school.id, {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({...pending,listing,body:area.value}),
    });
    if (!response.ok) {
      $('warning').textContent = response.status === 404 ? t('原帖已结束或不可见。','The topic is closed or unavailable.') :
        response.status === 429 ? t('操作过于频繁，请稍后重试。','Try again in a minute.') :
        t('保存失败，请核对账号和内容。','Check your account and content.');
      return;
    }
    dialog.close();
    if (pending.kind === 'topic') {
      category = listing?.category ?? 'general';
      $('topic-filter').value = 'all';
      $('topic-search').value = '';
    }
    if (pending.day) selected = new Date(pending.day + 'T12:00:00');
    area.value = '';
    await refresh();
  } catch { $('warning').textContent = t('网络异常，请刷新核实。','Connection lost. Refresh to verify.'); }
  finally { $('submit').disabled = $('cancel').disabled = false; }
};
$('prev').onclick = () => { selected = new Date(selected.getFullYear(),selected.getMonth()-1,1); refresh(); };
$('next').onclick = () => { selected = new Date(selected.getFullYear(),selected.getMonth()+1,1); refresh(); };
$('today').onclick = () => { selected = new Date(); refresh(); };
$('refresh').onclick = refresh;
window.addEventListener('pageshow', event => { if (school && event.persisted) refresh(); });
document.addEventListener('visibilitychange', () => {
  if (!school) return;
  if (document.hidden) {
    ++version;
    entries = [];
    user = null;
    render();
  } else refresh();
});
function campusTime() {
  const zone = school?.area?.zone;
  if (!zone) return;
  const clock = new Intl.DateTimeFormat(language, {timeZone:zone,weekday:'short',month:'short',day:'numeric',
    hour:'2-digit',minute:'2-digit',timeZoneName:'short'});
  $('campus-clock').textContent = t('学校当地时间 · ','Campus time · ') + clock.format(new Date());
}
setInterval(campusTime,30000);
async function renderHero(item) {
  const hero = $('campus-hero'), img = $('hero-photo'), credit = $('hero-attribution');
  const photo = schoolPhotos[item.id] || item.photo;
  if (!photo?.url) { hero.hidden = false; img.hidden = true; credit.textContent = t('暂无经核实校园照片','No verified campus photo yet'); document.documentElement.style.removeProperty('--school-photo'); return; }
  img.hidden = false; img.src = photo.url; img.alt = t(photo.alt_zh || item.name, photo.alt_en || item.english_name || item.name);
  credit.textContent = t('照片','Photo') + `: ${photo.author}, ${photo.licence || photo.license}, via Wikimedia Commons`; hero.hidden = false;
  document.documentElement.style.setProperty('--school-photo', `url("${photo.url}")`);
}

function pick(item) {
  hiddenQueue = false;
  school = item;
  setSchoolBackground(item.id);
  refreshPreference();
  $('name').textContent = schoolName(item);
  document.title = schoolName(item) + t(' · 校园广场',' · Campus');
  $('region').textContent = [...new Set([regionName(item.region),areaName(item)])].join(' · ');
  campusTime();
  renderHero(item);
  for (const anchor of document.querySelectorAll('.masthead a,#login')) {
    const destination = new URL(anchor.href);
    if (destination.origin !== location.origin) continue;
    destination.searchParams.set('school',item.id);
    anchor.href = destination;
  }
  const here = new URL(location.href);
  here.searchParams.set('school',item.id);
  history.replaceState(null,'',here);
  input('locate').value = input('lookup').value = '';
  services();
  refresh();
}
function updateAreas() {
  const region = $('continent').value;
  const visible = schools.filter(s => !region || s.region === region);
  const areas = [...new Set(visible.map(areaName))].sort((a,b)=>a.localeCompare(b,language));
  $('area').replaceChildren(new Option(region==='中国内地' ? t('全部省市','All provinces') :
    t('全部所在地','All locations'),''), ...areas.map(area=>new Option(area,area)));
}
function filter() {
  const query = normalizeSchoolQuery($('search').value);
  const region = $('continent').value, area = $('area').value;
  const matches = schools.filter(s => (!region || region === s.region) && (!area || area === areaName(s)) &&
    s.searchText.includes(query));
  $('matches').textContent = matches.length + ' / ' + schools.length + t(' 所高校 · 选校后切换',' schools · Select to switch');
  $('school').replaceChildren(...matches.map(s => new Option(schoolName(s),s.id)));
  if (!matches.length) $('school').add(new Option(t('未找到学校','No matches'),''));
  else if (matches.includes(school)) $('school').value = school.id;
  else $('school').add(new Option(t('请选择学校','Choose school'),'',true,true),0);
  $('school').disabled = !matches.length;
  return matches;
}
$('search').oninput = filter;
$('continent').onchange = () => { updateAreas(); filter(); };
$('area').onchange = filter;
$('search').onkeydown = e => {
  if (e.key === 'Enter' && !e.isComposing) {
    const [item] = filter();
    if (item) { $('school').value = item.id; pick(item); }
  }
};
$('school').onchange = () => {
  const item = schools.find(s => s.id === $('school').value);
  if (item) pick(item);
};
try {
  const res = await fetch(demo ? './schools.json' : `/campus/schools?lang=${encodeURIComponent(language)}`);
  schools = await res.json();
  try { const photos = await fetch('/static/data/school-photos.json'); if (photos.ok) schoolPhotos = await photos.json(); } catch {}
  for (const item of schools) item.searchText = schoolKeywords(item);
  for (const region of new Set(schools.map(s=>s.region))) $('continent').add(new Option(regionName(region),region));
  updateAreas();
  const requested = requestedSchool();
  school = schools.find(s => s.id === requested) || schools[0];
  filter();
  $('board').hidden = false;
  pick(school);
  if (['#calendar','#journal','#events','#forum','#library','#map'].includes(url.hash)) document.querySelector(url.hash).scrollIntoView();
} catch {
  $('status').textContent = t('学校目录加载失败，请刷新页面。','Could not load schools. Reload this page.');
}
