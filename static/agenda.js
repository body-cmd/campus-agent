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

function node(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

export function renderAgenda(root, courses, tasks) {
  const now = new Date();
  const { classes, deadlines } = agendaFor(courses, tasks, now);
  const [title, schedule, current, next, ended, noClass, dueTitle, late, due, noTask] = copy[language];
  const states = { current, next, ended, late, due };
  const header = node('h2', title);
  header.append(node('small', now.toLocaleDateString(language, { month:'short', day:'numeric', weekday:'short' })));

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
  content.append(header,
    column('timetable', schedule, noClass, classes.map(({course, state}) => [
      course.start + '–' + course.end, [course.name, course.location].filter(Boolean).join(' · '), state,
    ])),
    column('deadlines', dueTitle, noTask, deadlines.map(({task, state}) => [
      formatDate(task.dueDate), task.title, state,
    ])),
  );
  if (root.innerHTML !== content.innerHTML) {
    const focused = root.contains(document.activeElement) && document.activeElement.getAttribute('href');
    root.replaceChildren(...content.childNodes);
    if (focused) root.querySelector(`a[href="${focused}"]`)?.focus({ preventScroll:true });
  }
}
