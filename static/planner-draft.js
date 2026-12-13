import { localDateISO, parseCalendarDate } from './calendar.js';

const days = '一二三四五六日';
const key = 'campus-agent:pending-draft';
const help = '请写明日期和事项，例如「添加明天截止的英语作业」或「添加每周一 08:00-09:40 高数 @教一楼」。待办按日期记录，课表按周重复。';

function resolveDay(value, now) {
  if (/^\d/.test(value)) return parseCalendarDate(value) ? value : null;
  const date = new Date(now);
  let offset = ['今天', '明天', '后天'].indexOf(value);
  if (offset < 0) {
    const delta = days.indexOf(value.at(-1).replace('天', '日')) + 1 - (now.getDay() || 7);
    offset = value.startsWith('下') ? delta + 7 : value.startsWith('本') ? delta : (delta + 7) % 7;
  }
  date.setDate(date.getDate() + offset);
  return localDateISO(date);
}

export function parseDraft(message, now = new Date()) {
  const input = message.normalize('NFKC').trim();
  const prefix = /^(?:请)?(?:帮我)?(?:添加|新增|创建|记录|记下)\s*(?:一个|一门|一条)?\s*(待办|任务|课程|课表)?[ :，,]*/.exec(input);
  if (!prefix) return null;
  const body = input.slice(prefix[0].length);
  if (!prefix[1] && !/^(?:今天|明天|后天|[下本每]?周|\d{4}-)/.test(body)) return null;
  if (body.length > 180 || /[\r\n]/.test(body)) return { error: help };
  const course = /^每周([一二三四五六日天])\s*(\d{1,2}:\d{2})\s*[-~至到–]\s*(\d{1,2}:\d{2})\s*([^@]+?)(?:\s*@\s*(.+))?$/.exec(body);
  if (course && !['待办','任务'].includes(prefix[1])) {
    const [, day, from, to, name, room = ''] = course;
    const start = from.padStart(5,'0'), end = to.padStart(5,'0');
    if (!name.trim() || ![start,end].every(t => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t)) || start >= end) {
      return { error: '请检查课程名称和时间。使用 24 小时制，结束时间应晚于开始时间。' };
    }
    const weekday = days.indexOf(day.replace('天','日')) + 1;
    return { section: 'timetable', fields: { weekday, start, end, name: name.trim(), location: room.trim() } };
  }
  if (['课程','课表'].includes(prefix[1])) return { error: help };
  const task = /^(今天|明天|后天|[下本]?周[一二三四五六日天]|\d{4}-\d{2}-\d{2})\s*(?:截止的?|要交的?|提交的?)?\s*(.*)$/.exec(body);
  if (!task) return { error: help };
  const dueDate = resolveDay(task[1], now);
  const title = task[2].replace(/截止$/, '').trim();
  if (!dueDate || !title || /^(?:上午|下午|晚上|早上|中午|\d{1,2}[:点时]|截止)/.test(title)) return { error: help };
  const category = ['考试','报名','作业'].find(word => title.includes(word)) ?? '其他';
  return { section: 'deadlines', fields: { title, dueDate, category } };
}

export function previewDraft(draft, reply, school, label) {
  if (draft.error) {
    reply.content.data = draft.error;
    return;
  }
  const f = draft.fields;
  const detail = draft.section === 'timetable'
    ? [f.name, '每周' + days[f.weekday - 1], f.start + '–' + f.end, f.location].filter(Boolean).join(' · ')
    : [f.title, f.dueDate + ' 截止', f.category].join(' · ');
  reply.content.data = detail + '\n工作区 · ' + label + '\n草稿尚未保存，请在工作台核对后点击添加。';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button draft-open';
  button.textContent = '去工作台确认';
  button.onclick = () => {
    const url = new URL('/planner', location.origin);
    if (school) url.searchParams.set('school', school);
    url.hash = draft.section;
    try {
      const nonce = crypto.getRandomValues(new Uint32Array(3)).join('-');
      sessionStorage.setItem(key, JSON.stringify({ nonce, school, draft }));
      url.searchParams.set('draft', nonce);
    } catch {
      button.textContent = '浏览器存储不可用，请手动添加';
      return;
    }
    location.assign(url);
  };
  reply.item.append(button);
}

// Only prefill known fields. The normal editor owns validation, conflicts and saving.
export function restoreDraft(school) {
  const url = new URL(location.href);
  const nonce = url.searchParams.get('draft');
  if (!nonce) return;
  const entry = JSON.parse(sessionStorage.getItem(key));
  if (!entry || entry.nonce !== nonce || entry.school !== school) throw new Error('Draft unavailable');
  const {section, fields} = entry.draft;
  const names = {
    timetable: ['name','weekday','start','end','location'],
    deadlines: ['title','dueDate','category'],
  };
  if (!Object.hasOwn(names, section)) throw new Error('Unknown section');
  const form = document.querySelector('#' + section + ' form');
  for (const name of names[section]) {
    const field = form.elements.namedItem(name);
    field.value = fields[name];
    field.dispatchEvent(new Event('input', { bubbles:true }));
  }
  form.classList.add('draft-ready');
  const banner = document.createElement('div');
  banner.className = 'draft-banner';
  const scope = document.getElementById('planner-school').selectedOptions[0].textContent;
  banner.textContent = '待确认 · ' + scope;
  const discard = document.createElement('button');
  discard.type = 'button';
  discard.className = 'secondary';
  discard.textContent = '放弃草稿';
  discard.onclick = () => {
    form.reset();
    form.elements.namedItem('dueDate')?.dispatchEvent(new Event('input'));
    form.querySelector('input').focus();
  };
  banner.append(discard);
  form.prepend(banner);
  form.addEventListener('reset', () => {
    form.classList.remove('draft-ready');
    banner.remove();
  }, {once:true});
  sessionStorage.removeItem(key);
  url.searchParams.delete('draft');
  history.replaceState(null, '', url);
  form.querySelector('input').focus({preventScroll:true});
}
