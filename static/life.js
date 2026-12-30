import { entrySchool, visibleSchools } from './entry-config.js';
import {robustFetch} from './fetch-utils.js';
import {installLanguagePicker, language, schoolName} from './i18n.js';
import {requestedSchool} from './school-choice.js';
import {localDateISO, downloadFile, parseCalendarDate} from './calendar.js';
import {cents, decimal, splitBill, daysUntil, budgetFor, datesCalendar, finalScore, lifeKey, pendingAwards,exampleAwards} from './life-tools.js';

import { studentTranslator, localizePage } from './student-copy.js';

const $ = id => document.getElementById(id);
const t = studentTranslator(language);
const school = entrySchool(requestedSchool());
const key = lifeKey(school);
let today = localDateISO();
const categories = t('餐饮|交通|学习|住宿|购物|娱乐|其他','Meals|Travel|Study|Housing|Shopping|Fun|Other').split('|');
const stages = t('待投递|已投递|笔试|面试|已录用|已结束','Planned|Applied|Test|Interview|Offer|Closed').split('|');
const awardStages = t('准备中|已提交|已获奖|已结束','Preparing|Submitted|Awarded|Closed').split('|');
function node(tag,value) {
  const item = document.createElement(tag);
  item.textContent = value;
  return item;
}
function fill(select,labels) {
  labels.forEach((label,index)=>select.add(new Option(label,String(index))));
}
localizePage(t);
document.title = t('生活工具','Student life');
$('school').ariaLabel = t('学校','School');
$('month').ariaLabel = t('月份','Month');
$('award').elements.documents.placeholder = [t('成绩单','Transcript'),t('推荐信','Reference letter'),t('个人陈述','Personal statement')].join('\n');
$('filter').ariaLabel = t('筛选进度','Filter applications');
$('bill').elements.people.placeholder = t('小林 80\n小杨 20\n小周 0','Alex 80\nJo 20\nSam 0');
$('bill').elements.people.ariaLabel = t('昵称和垫付金额','Names and payments');
installLanguagePicker($('planner-language'));
$('planner-language').ariaLabel = t('语言','Language');
for (const link of document.querySelectorAll('.masthead a')) {
  const url = new URL(link.href);
  if (url.origin !== location.origin) continue;
  url.searchParams.set('school',school);
  link.href = url.href;
}
$('school').add(new Option(t('个人工作区','Personal'), ''));
if (school) $('school').add(new Option(school,school,true,true));
robustFetch(document.body.hasAttribute('data-demo') ? './schools.json' : `/campus/schools?lang=${encodeURIComponent(language)}`)
  .then(response=>response.json()).then(items=>{
    for (const item of visibleSchools(items, school)) {
      if (item.id === school) $('school').options[1].textContent = schoolName(item);
      else $('school').add(new Option(schoolName(item),item.id));
    }
  }).catch(()=>{ $('notice').textContent = t('学校目录加载失败，可继续使用当前工作区。','Directory offline. Your current workspace still works.'); });
$('school').onchange = () => {
  const url = new URL(location.href);
  url.searchParams.set('school',$('school').value);
  location.assign(url);
};
function switchTab() {
  const tabs = [...document.querySelectorAll('.tools a')];
  const current = tabs.find(a=>a.hash === location.hash) ?? tabs[0];
  for (const link of tabs) {
    $(link.hash.slice(1)).hidden = link !== current;
    if (link === current) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
}
window.addEventListener('hashchange',switchTab);
switchTab();
const data = {limits:{},expenses:[],exams:[],jobs:[],awards:[]};
let saved = null;
let storageReady = false;
const storageError = t('无法保存，浏览器存储不可用或数据异常。','Cannot save. Check browser storage.');
function load() {
  try {
    const raw = localStorage.getItem(key);
    const snapshot = raw ? JSON.parse(raw) : {limits:{},expenses:[],exams:[],jobs:[]};
    if (!('awards' in snapshot)) snapshot.awards = [];
    if (!Array.isArray(snapshot.awards) || !snapshot.awards.every(row =>
        row && typeof row.funding==='string' && Number.isInteger(row.stage) && awardStages[row.stage] &&
        Array.isArray(row.documents) && row.documents.every(doc =>
          doc && typeof doc.name==='string' && typeof doc.done==='boolean'))) throw new Error();
    if (!snapshot.limits || !['expenses','exams','jobs','awards'].every(type=>Array.isArray(snapshot[type]) &&
        snapshot[type].every(row=>row && typeof row.id === 'string' && typeof row.title === 'string' &&
          ((type === 'jobs' && row.day === '') || parseCalendarDate(row.day))))) throw new Error();
    Object.assign(data,snapshot);
    saved = raw;
    storageReady = true;
  } catch {
    storageReady = false;
    $('notice').textContent = storageError;
  }
}
function commit(change) {
  try {
    if (!storageReady) throw new Error();
    if (localStorage.getItem(key) !== saved) {
      load();
      render();
      $('notice').textContent = t('另一页面更新了记录，已重新加载，请重试。','Entries changed in another tab. Review and try again.');
      return false;
    }
    const next = {...data,...change};
    const json = JSON.stringify(next);
    localStorage.setItem(key,json);
    Object.assign(data,next);
    saved = json;
    $('notice').textContent = '';
  } catch {
    $('notice').textContent = storageError;
    return false;
  }
  render();
  return true;
}
function remaining(day) {
  const n = daysUntil(day,today);
  if (!n) return t('今天','Today');
  return new Intl.RelativeTimeFormat(language).format(n,'day');
}
function dates() {
  return [...pendingAwards(data.awards,today).map(row=>({...row,title:t('奖学金截止 · ','Scholarship deadline · ')+row.title})),
    ...data.exams.map(row=>({...row,title:[row.title,row.place].filter(Boolean).join(' · ')})),
    ...data.jobs.filter(row=>row.stage<4).map(row=>({...row,title:t('求职跟进 · ','Follow up · ')+row.company+' · '+row.title}))]
    .filter(row=>row.day>=today).sort((a,b)=>a.day.localeCompare(b.day));
}
function list(id,records,paint,empty) {
  const root = $(id);
  root.replaceChildren();
  if (!records.length) root.append(node('li',empty));
  for (const row of records) {
    const item = node('li','');
    paint(item,row);
    root.append(item);
  }
}
function detail(item,title,sub) {
  const text = node('div',title);
  text.append(node('small',sub));
  item.append(text);
}
function remove(item,type,row) {
  const button = node('button',t('删除','Delete'));
  button.className = 'secondary';
  button.onclick = () => {
    if (confirm(t('删除这条记录？','Delete this record?'))) commit({[type]:data[type].filter(r=>r.id!==row.id)});
  };
  item.append(button);
}
function renderMoney() {
  const month = $('month').value;
  const limit = data.limits[month];
  const {spent,left,totals} = budgetFor(data.expenses,month,limit);
  $('spent').textContent = decimal(spent);
  $('budget').elements.amount.value = limit==null ? '' : decimal(limit);
  $('left').textContent = left==null ? t('未设置预算','No budget set') :
    (left<0 ? t('已超支 ','Over by ') : t('剩余预算 ','Remaining ')) + decimal(Math.abs(left));
  $('meter').hidden = !limit;
  $('meter').value = limit ? Math.min(100,100*spent/limit) : 0;
  $('totals').replaceChildren(...totals.map(([id,sum])=>node('span',categories[id]+' '+decimal(sum))));
  list('expenses',data.expenses.filter(row=>row.day.startsWith(month)).sort((a,b)=>b.day.localeCompare(a.day)),(item,row)=>{
    detail(item,[categories[row.category],row.title].filter(Boolean).join(' · '),row.day);
    item.append(node('strong',decimal(row.amount)));
    remove(item,'expenses',row);
  },t('本月还没有支出。','No expenses this month.'));
}
function renderAwards() {
  const entries = data.awards.filter(row=>!$('pending').checked || row.stage===0)
    .sort((a,b)=>a.stage-b.stage || a.day.localeCompare(b.day));
  list('award-list',entries,(item,row)=>{
    const update = change => {
      if (!commit({awards:data.awards.map(a=>a.id===row.id ? {...a,...change} : a)})) render();
    };
    detail(item,row.title,[row.funding,row.stage===0 && remaining(row.day)].filter(Boolean).join(' · '));
    const stage = node('select','');
    fill(stage,awardStages);
    stage.value = row.stage;
    stage.ariaLabel = row.title+t(' 申请阶段',' stage');
    stage.onchange = ()=>update({stage:Number(stage.value)});
    const date = node('input','');
    date.type = 'date';
    date.value = row.day;
    date.ariaLabel = row.title+t(' 截止日',' deadline');
    date.onchange = ()=>{
      if (parseCalendarDate(date.value)) update({day:date.value});
      else date.value = row.day;
    };
    item.append(date,stage);
    remove(item,'awards',row);
    if (!row.documents.length) return;
    const checklist = node('fieldset','');
    const ready = row.documents.filter(doc=>doc.done).length;
    checklist.append(node('legend',t('材料准备 ','Documents ')+ready+'/'+row.documents.length));
    row.documents.forEach((doc,index)=>{
      const label = node('label','');
      const box = node('input','');
      box.type = 'checkbox';
      box.checked = doc.done;
      box.onchange = ()=>update({documents:row.documents.map((d,i)=>i===index ? {...d,done:box.checked} : d)});
      label.append(box,node('span',doc.name));
      checklist.append(label);
    });
    item.append(checklist);
  },t('暂无匹配的奖学金申请。','No matching scholarships.'));
  if (!data.awards.length) {
    const box = $('award-list').firstElementChild;
    box.replaceChildren(node('div',t('还没有奖学金申请。','No scholarships tracked yet.')));
    box.firstChild.append(node('small',t('可以在上方添加，或一键载入 3 个示例，看看截止日提醒和材料清单如何工作（示例可随时删除）。',
      'Add one above, or load 3 examples to see deadline reminders and document checklists (you can delete them any time).')));
    const load = node('button',t('载入示例奖学金','Load example scholarships'));
    load.id = 'load-award-examples';
    load.type = 'button';
    load.onclick = () => {
      if (!commit({awards:exampleAwards(today,t)})) $('award-status').textContent = storageError;
    };
    box.append(load);
  }
}
$('pending').onchange = renderAwards;
function render() {
  renderAwards();
  $('today').textContent = new Date().toLocaleDateString(language,{weekday:'long',year:'numeric',month:'long',day:'numeric'});
  renderMoney();
  const exams = [...data.exams].sort((a,b)=>Number(a.day<today)-Number(b.day<today)||a.day.localeCompare(b.day));
  list('exam-list',exams,(item,row)=>{
    detail(item,row.title,[row.day,row.place].filter(Boolean).join(' · '));
    item.append(node('strong',remaining(row.day)));
    remove(item,'exams',row);
  },t('添加考试，查看剩余复习天数。','Add a test to see the days remaining.'));
  const jobs = data.jobs.filter(row=>$('filter').value==='' || row.stage===Number($('filter').value));
  list('job-list',jobs,(item,row)=>{
    detail(item,row.company+' · '+row.title,row.day && row.stage<4 ? row.day+' · '+remaining(row.day) : '');
    const stage = node('select','');
    fill(stage,stages);
    stage.value = row.stage;
    stage.ariaLabel = row.company + t(' 投递阶段',' stage');
    const date = node('input','');
    date.type = 'date';
    date.value = row.day;
    date.ariaLabel = row.company + t(' 跟进日期',' follow-up');
    date.hidden = row.stage>=4;
    const update = () => {
      if (!date.validity.valid || (date.value && !parseCalendarDate(date.value))) return;
      if (!commit({jobs:data.jobs.map(j=>j.id===row.id ? {...j,stage:Number(stage.value),day:date.value} : j)})) render();
    };
    stage.onchange = date.onchange = update;
    item.append(stage,date);
    remove(item,'jobs',row);
  },t('当前阶段暂无投递记录。','No matching applications.'));
  const events = dates();
  list('upcoming',events.slice(0,5),(item,row)=>detail(item,row.title,row.day+' · '+remaining(row.day)),
    t('暂无近期安排。','No upcoming dates.'));
  $('export').disabled = !events.length;
}
$('export').onclick = ()=>downloadFile('campus-life.ics',datesCalendar(dates()),'text/calendar;charset=utf-8');
fill($('expense').elements.category,categories);
fill($('job').elements.stage,stages);
$('filter').add(new Option(t('全部阶段','All stages'),''));
fill($('filter'),stages);
$('filter').onchange = render;
$('month').value = today.slice(0,7);
$('expense').elements.day.value = today;
$('month').onchange = () => {
  if (!parseCalendarDate($('month').value+'-01')) $('month').value = today.slice(0,7);
  $('expense').elements.day.value = $('month').value === today.slice(0,7) ? today : $('month').value+'-01';
  renderMoney();
};
for (const [formId,type] of [['expense','expenses'],['exam','exams'],['job','jobs'],['award','awards'],['budget','limits']]) {
  const form = $(formId);
  form.onsubmit = event => {
    event.preventDefault();
    const report = message => {
      $('notice').textContent = message;
      if (type==='awards') $('award-status').textContent = message;
    };
    if (type==='awards') $('award-status').textContent = '';
    const row = Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,v.trim()]));
    if ((type!=='expenses' && type!=='limits' && !row.title) || (type==='jobs' && !row.company) ||
        (row.day && !parseCalendarDate(row.day))) {
      report(t('请检查名称和日期。','Check the name and date.'));
      return;
    }
    if ('amount' in row) {
      try { row.amount = cents(row.amount); }
      catch { $('notice').textContent = t('请填写最多两位小数的金额。','Enter an amount with up to two decimals.'); return; }
    }
    if (type==='limits') {
      if (!$('month').reportValidity() || !parseCalendarDate($('month').value+'-01')) return;
      commit({limits:{...data.limits,[$('month').value]:row.amount}});
      return;
    }
    if (type==='expenses') {
      row.category = Number(row.category);
      $('month').value = row.day.slice(0,7);
    }
    if (type==='awards') {
      row.stage = 0;
      row.documents = row.documents.split('\n').map(s=>s.trim()).filter(Boolean).map(name=>({name,done:false}));
    }
    if (type==='jobs') {
      row.stage = Number(row.stage);
      $('filter').value = '';
    }
    row.id = crypto.getRandomValues(new Uint32Array(4)).join('-');
    if (commit({[type]:[row,...data[type]]})) {
      form.reset();
      if (type==='expenses') form.elements.day.value = row.day;
    } else if (type==='awards') {
      $('award-status').textContent = $('notice').textContent || storageError;
    }
  };
}
$('bill').oninput = () => $('transfers').textContent = '';
$('sample').onclick = () => {
  const field = $('bill').elements.people;
  field.value = field.placeholder;
  $('bill').requestSubmit();
};
$('bill').onsubmit = event => {
  event.preventDefault();
  try {
    const {total,shares,transfers} = splitBill($('bill').elements.people.value);
    const lines = [t('合计 ','Total ')+decimal(total),...shares.map(p=>p.name+t(' 应摊 ',' share ')+decimal(p.share)), ''];
    for (const payment of transfers) lines.push(payment.from+' → '+payment.to+'   '+decimal(payment.amount));
    if (!transfers.length) lines.push(t('已结清，无需转账。','Already settled.'));
    $('transfers').textContent = lines.join('\n');
  } catch {
    $('transfers').textContent = t('请填写 2–100 位不同昵称，每行以金额结尾，最多两位小数。','Enter 2–100 distinct names followed by an amount with up to two decimals.');
  }
};
$('grade').oninput = () => $('required').textContent = '';
$('grade').onsubmit = event => {
  event.preventDefault();
  const fields = $('grade').elements;
  const score = finalScore(+fields.current.value,+fields.weight.value,+fields.target.value);
  $('required').textContent = score>100 ? t('即使期末满分，也达不到该目标。','Even 100 would fall short.') :
    t('期末最低分（向上取整）','Minimum final score (rounded up)') + ': ' + score;
};
load();
render();
function checkDate() {
  if (today !== localDateISO()) { today = localDateISO(); render(); }
}
window.setInterval(checkDate,60000);
document.addEventListener('visibilitychange',checkDate);
