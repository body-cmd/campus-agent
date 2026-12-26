import { localDateISO } from './calendar.js';
import { language, formatDate } from './i18n.js';

const copy = {
  'zh-CN': ['今日安排', '今日课程', '进行中', '下一节', '已结束', '今天没有排课', '近期截止', '已逾期', '今天截止', '未来七天暂无待截止任务'],
  'zh-TW': ['今日安排', '今日課程', '進行中', '下一堂', '已結束', '今天沒有排課', '近期截止', '已逾期', '今天截止', '未來七天暫無待截止任務'],
  en: ['Today', 'Classes', 'Now', 'Next', 'Ended', 'No classes today', 'Deadlines', 'Overdue', 'Due today', 'Nothing due in the next seven days'],
  ja: ['今日の予定', '授業', '授業中', '次の授業', '終了', '今日は授業なし', '締め切り', '期限切れ', '今日まで', '7日以内の締め切りなし'],
  ko: ['오늘 일정', '수업', '진행 중', '다음', '종료', '오늘 수업 없음', '마감일', '기한 초과', '오늘 마감', '7일 이내 마감 없음'],
  es: ['Hoy', 'Clases', 'En curso', 'Siguiente', 'Finalizada', 'Sin clases hoy', 'Entregas', 'Atrasada', 'Para hoy', 'Sin entregas en los próximos siete días'],
  fr: ["Aujourd’hui", 'Cours', 'En cours', 'À suivre', 'Terminé', 'Aucun cours prévu', 'Échéances', 'En retard', 'Pour ce jour', 'Aucune échéance dans les sept prochains jours'],
};

export function agendaFor(courses, tasks, now = new Date()) {
  const today = localDateISO(now);
  const limit = new Date(now);
  limit.setDate(limit.getDate() + 7);
  const until = localDateISO(limit);
  const time = now.toTimeString().slice(0, 5);
  const classes = courses.filter(c => c.weekday === (now.getDay() || 7))
    .sort((a, b) => a.start.localeCompare(b.start));
  const next = classes.find(c => c.start > time);
  const upcoming = tasks.filter(t => !t.completed && t.dueDate && t.dueDate < until)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return {
    classes: classes.map(course => ({
      course,
      state: course.end <= time ? 'ended' : course.start <= time ? 'current' : course === next ? 'next' : '',
    })),
    deadlines: upcoming.map(task => ({
      task, state: task.dueDate < today ? 'late' : task.dueDate === today ? 'due' : '',
    })),
  };
}

const weekCopy = {
  'zh-CN': ['上周','下周','今天','当日安排','课程','当天无课','当日截止','当天没有待截止任务'],
  'zh-TW': ['上週','下週','今天','當日安排','課程','當天無課','當日截止','當天沒有待截止事項'],
  en: ['Previous week','Next week','Today','Day plan','Classes','No classes','Due this day','Nothing due'],
  ja: ['前の週','次の週','今日','予定','授業','授業なし','締め切り','締め切りなし'],
  ko: ['지난주','다음 주','오늘','일정','수업','수업 없음','마감','마감 없음'],
  es: ['Semana anterior','Semana siguiente','Hoy','Agenda','Clases','Sin clases','Entregas del día','Sin entregas'],
  fr: ['Semaine précédente','Semaine suivante','Aujourd’hui','Programme','Cours','Aucun cours','Échéances du jour','Aucune échéance'],
};

function shift(date, days) {
  const result = new Date(date);
  result.setHours(12, 0, 0, 0);
  result.setDate(result.getDate() + days);
  return result;
}

export function weekFor(courses, tasks, date) {
  const monday = shift(date, 1 - (date.getDay() || 7));
  return Array.from({ length: 7 }, (_, index) => {
    const day = shift(monday, index);
    const iso = localDateISO(day);
    return {
      day, iso,
      courses: courses.filter(c => c.weekday === index + 1).sort((a, b) => a.start.localeCompare(b.start)),
      tasks: tasks.filter(t => !t.completed && t.dueDate === iso),
    };
  });
}

function node(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

export function renderAgenda(root, courses, tasks, selected, select, campus) {
  const now = campus?.now ?? new Date();
  const today = localDateISO(now);
  const date = selected || now;
  const week = weekFor(courses, tasks, date);
  if (campus) {
    for (const day of week) {
      day.view = campus.forDate(day.iso);
      day.courses = day.view.courses;
    }
  }
  const picked = week[(date.getDay() || 7) - 1];
  const [prev, forward, reset, dayTitle, dayClasses, dayEmpty, dayDue, dayNoTasks] = weekCopy[language];
  const { classes, deadlines } = agendaFor(picked.view ? picked.courses : courses, tasks, now);
  const [title, schedule, current, next, ended, noClass, dueTitle, late, due, noTask] = copy[language];
  const states = { current, next, ended, late, due };
  const header = node('h2', selected ? dayTitle : title);
  header.setAttribute('aria-live', 'polite');
  header.append(node('small', formatDate(picked.iso)));
  const controls = node('div', '');
  controls.className = 'agenda-tools';
  const legend = node('div', '');
  legend.className = 'agenda-legend';
  legend.append(node('i', ''), document.createTextNode(dayClasses), node('em', ''), document.createTextNode(dayDue));
  function button(text, key, target, label) {
    const control = node('button', text);
    control.type = 'button';
    control.className = 'secondary';
    control.dataset.nav = key;
    control.setAttribute('aria-label', label);
    control.addEventListener('click', () => select(target));
    return control;
  }
  controls.append(header, legend, button('‹', 'prev', shift(date, -7), prev),
    button(reset, 'today', null, reset), button('›', 'next', shift(date, 7), forward));
  const strip = node('div', '');
  strip.className = 'agenda-week';
  for (const day of week) {
    const label = [formatDate(day.iso), dayClasses + ' ' + day.courses.length, dayDue + ' ' + day.tasks.length].join(' · ');
    const control = button('', day.iso, day.day, label);
    control.title = label;
    control.setAttribute('aria-pressed', String(day.iso === picked.iso));
    if (day.iso === today) control.setAttribute('aria-current', 'date');
    control.append(node('small', day.day.toLocaleDateString(language, { weekday:'short' })),
      node('b', day.day.getDate()));
    const marks = node('div', '');
    marks.className = 'agenda-marks';
    if (day.courses.length) marks.append(node('i', ''));
    if (day.tasks.length) marks.append(node('em', ''));
    control.append(marks);
    strip.append(control);
  }

  function column(id, name, empty, rows) {
    const section = node('section', '');
    const link = node('a', name + ' · ' + rows.length + ' ↗');
    link.href = '#' + id;
    section.append(link);
    if (!rows.length) section.append(node('p', empty));
    const list = node('ul', '');
    for (const [when, detail, state] of rows) {
      const item = node('li', '');
      item.dataset.state = state;
      item.append(node('time', when), node('span', detail));
      if (state) item.append(node('strong', states[state]));
      list.append(item);
    }
    section.append(list);
    return section;
  }

  const content = document.createElement('div');
  const visibleClasses = selected && picked.iso !== today
    ? picked.courses.map(course => ({ course, state: picked.iso < today ? 'ended' : '' })) : classes;
  const visibleTasks = selected ? picked.tasks.map(task => ({
    task, state: picked.iso < today ? 'late' : picked.iso === today ? 'due' : '',
  })) : deadlines;
  content.append(controls, strip);
  if (picked.view) {
    const view = picked.view;
    const info = node('div', '');
    info.className = 'gdut-agenda';
    const link = node('a', '作息时间 ↗');
    link.href = '/campus/gdut#gdut-class-times';
    const library = node('a', '图书馆 ↗');
    library.href = '/campus/gdut#gdut-library';
    const hours = node('p', '');
    hours.append(library, ' · ' + view.hours);
    info.append(node('strong', view.label), '　', link, hours);
    if (view.needsImport) {
      const guide = node('a', '尚未保存广工课表，导入课表 ↗');
      guide.href = '#timetable-import-heading';
      info.append(guide);
    }
    content.append(info);
  }
  content.append(
    column('timetable', selected ? dayClasses : schedule, selected ? dayEmpty : noClass, visibleClasses.map(({course, state}) => [
      course.start + '–' + course.end, [course.name, course.location].filter(Boolean).join(' · '), state,
    ])),
    column('deadlines', selected ? dayDue : dueTitle, selected ? dayNoTasks : noTask, visibleTasks.map(({task, state}) => [
      formatDate(task.dueDate), task.title, state,
    ])),
  );
  if (root.innerHTML !== content.innerHTML) {
    const focused = root.contains(document.activeElement) && document.activeElement.getAttribute('href');
    const nav = root.contains(document.activeElement) && document.activeElement.dataset.nav;
    root.replaceChildren(...content.childNodes);
    if (focused) root.querySelector(`a[href="${focused}"]`)?.focus({ preventScroll:true });
    if (nav) root.querySelector(`[data-nav="${nav}"]`)?.focus({ preventScroll:true });
  }
}
