import { localDateISO, parseCalendarDate } from './calendar.js';
import { formatDate, language } from './i18n.js';

export const DAYS_SOON = 3;
const DAY_MS = 86_400_000;
const DEADLINES_KEY_RE = /^campus-agent:planner:v1:(.+):deadlines$/;

export const nudgeCopy = Object.freeze({
  'zh-CN': {
    comingUp: '近期提醒',
    dueSoonHeading: '近期截止与考试倒计时',
    openPlanner: '查看工作台',
    overdueGroup: '已逾期',
    dueSoonGroup: '3 天内截止',
    examsGroup: '考试倒计时',
    overdueCount: '{count} 项逾期',
    dueSoonCount: '{count} 项近期截止',
    examCount: '{count} 场考试',
    overdueDays: '逾期 {n} 天',
    today: '今天',
    tomorrow: '明天',
    inDays: '{n} 天后',
    examToday: '今天考试',
    examDays: '距考试 {n} 天',
    personal: '个人工作区',
    empty: '未来 3 天内没有逾期、截止或待考事项，安心学习。',
    viewAll: '前往待办清单',
    ariaStrip: '近期截止日期与考试提醒',
  },
  'zh-TW': {
    comingUp: '近期提醒',
    dueSoonHeading: '近期截止與考試倒數',
    openPlanner: '查看工作台',
    overdueGroup: '已逾期',
    dueSoonGroup: '3 天內截止',
    examsGroup: '考試倒數',
    overdueCount: '{count} 項逾期',
    dueSoonCount: '{count} 項近期截止',
    examCount: '{count} 場考試',
    overdueDays: '逾期 {n} 天',
    today: '今天',
    tomorrow: '明天',
    inDays: '{n} 天後',
    examToday: '今天考試',
    examDays: '距考試 {n} 天',
    personal: '個人工作區',
    empty: '未來 3 天內沒有逾期、截止或待考事項，安心學習。',
    viewAll: '前往待辦清單',
    ariaStrip: '近期截止日期與考試提醒',
  },
  en: {
    comingUp: 'Coming up',
    dueSoonHeading: 'Due soon & exam countdowns',
    openPlanner: 'Open planner',
    overdueGroup: 'Overdue',
    dueSoonGroup: 'Due within 3 days',
    examsGroup: 'Exam countdowns',
    overdueCount: '{count} overdue',
    dueSoonCount: '{count} due soon',
    examCount: '{count} exam(s)',
    overdueDays: '{n}d overdue',
    today: 'Today',
    tomorrow: 'Tomorrow',
    inDays: 'In {n}d',
    examToday: 'Exam today',
    examDays: 'D-{n}',
    personal: 'Personal',
    empty: 'Nothing overdue, due within 3 days, or scheduled as an exam.',
    viewAll: 'Go to tasks',
    ariaStrip: 'Upcoming deadlines and exam reminders',
  },
  ja: {
    comingUp: 'まもなく',
    dueSoonHeading: '直近の締切・試験カウントダウン',
    openPlanner: 'プランナーへ',
    overdueGroup: '期限超過',
    dueSoonGroup: '3日以内',
    examsGroup: '試験カウントダウン',
    overdueCount: '超過 {count}件',
    dueSoonCount: '直近 {count}件',
    examCount: '試験 {count}件',
    overdueDays: '{n}日超過',
    today: '今日',
    tomorrow: '明日',
    inDays: 'あと{n}日',
    examToday: '本日試験',
    examDays: '試験まで{n}日',
    personal: '個人スペース',
    empty: '期限超過・3日以内の締切・試験予定はありません。',
    viewAll: 'タスク一覧へ',
    ariaStrip: '直近の締切と試験のリマインダー',
  },
  ko: {
    comingUp: '다가오는 일정',
    dueSoonHeading: '임박한 마감 및 시험 카운트다운',
    openPlanner: '플래너 열기',
    overdueGroup: '기한 초과',
    dueSoonGroup: '3일 이내 마감',
    examsGroup: '시험 카운트다운',
    overdueCount: '초과 {count}건',
    dueSoonCount: '임박 {count}건',
    examCount: '시험 {count}건',
    overdueDays: '{n}일 지남',
    today: '오늘',
    tomorrow: '내일',
    inDays: '{n}일 후',
    examToday: '오늘 시험',
    examDays: 'D-{n}',
    personal: '개인 공간',
    empty: '기한 초과나 3일 이내 마감, 예정된 시험이 없습니다.',
    viewAll: '할 일 목록 보기',
    ariaStrip: '임박한 마감일 및 시험 알림',
  },
  es: {
    comingUp: 'Próximamente',
    dueSoonHeading: 'Entregas próximas y exámenes',
    openPlanner: 'Abrir planificador',
    overdueGroup: 'Atrasadas',
    dueSoonGroup: 'En los próximos 3 días',
    examsGroup: 'Cuenta atrás de exámenes',
    overdueCount: '{count} atrasada(s)',
    dueSoonCount: '{count} próxima(s)',
    examCount: '{count} examen(es)',
    overdueDays: '{n} d de atraso',
    today: 'Hoy',
    tomorrow: 'Mañana',
    inDays: 'En {n} d',
    examToday: 'Examen hoy',
    examDays: 'Faltan {n} d',
    personal: 'Personal',
    empty: 'Sin entregas atrasadas, próximas en 3 días ni exámenes pendientes.',
    viewAll: 'Ir a tareas',
    ariaStrip: 'Recordatorios de entregas y exámenes próximos',
  },
  fr: {
    comingUp: 'À venir',
    dueSoonHeading: 'Échéances proches et examens',
    openPlanner: 'Ouvrir le planificateur',
    overdueGroup: 'En retard',
    dueSoonGroup: 'Sous 3 jours',
    examsGroup: 'Compte à rebours examens',
    overdueCount: '{count} en retard',
    dueSoonCount: '{count} proche(s)',
    examCount: '{count} examen(s)',
    overdueDays: '{n} j de retard',
    today: 'Aujourd’hui',
    tomorrow: 'Demain',
    inDays: 'Dans {n} j',
    examToday: 'Examen ce jour',
    examDays: 'J-{n}',
    personal: 'Personnel',
    empty: 'Aucune tâche en retard, due sous 3 jours ou examen prévu.',
    viewAll: 'Voir les tâches',
    ariaStrip: 'Rappels d’échéances et d’examens à venir',
  },
});

function t(key, vars = {}, lang = language) {
  const table = nudgeCopy[lang] ?? nudgeCopy['zh-CN'];
  const template = table[key] ?? nudgeCopy['zh-CN'][key] ?? key;
  return template.replace(/\{(\w+)\}/g, (match, name) => Object.hasOwn(vars, name) ? String(vars[name]) : match);
}

/**
 * Signed integer number of civil days from `fromIso` to `toIso`.
 * Uses UTC midnight so DST transitions never skew day counts.
 */
export function daysBetween(fromIso, toIso) {
  const from = parseCalendarDate(fromIso);
  const to = parseCalendarDate(toIso);
  if (!from || !to) return null;
  return Math.round((to.getTime() - from.getTime()) / DAY_MS);
}

function compareByDueAndTitle(left, right) {
  const byDate = left.item.dueDate.localeCompare(right.item.dueDate);
  if (byDate !== 0) return byDate;
  return String(left.item.title ?? '').localeCompare(String(right.item.title ?? ''));
}

export function computeNudges(items, todayIso = localDateISO(), { soonDays = DAYS_SOON } = {}) {
  const overdue = [];
  const dueSoon = [];
  const exams = [];
  const seen = new Set();

  if (!Array.isArray(items) || !parseCalendarDate(todayIso)) {
    return { overdue, dueSoon, exams, total: 0, today: todayIso };
  }

  for (const item of items) {
    if (!item || typeof item !== 'object' || item.completed) continue;
    const daysLeft = daysBetween(todayIso, item.dueDate);
    if (daysLeft === null) continue;

    if (daysLeft < 0) {
      overdue.push({ item, daysLeft, daysOverdue: -daysLeft });
      seen.add(item);
    } else if (daysLeft <= soonDays) {
      dueSoon.push({ item, daysLeft });
      seen.add(item);
    }

    if (item.category === '考试' && daysLeft >= 0) {
      exams.push({ item, daysLeft });
      seen.add(item);
    }
  }

  overdue.sort(compareByDueAndTitle);
  dueSoon.sort(compareByDueAndTitle);
  exams.sort(compareByDueAndTitle);

  return { overdue, dueSoon, exams, total: seen.size, today: todayIso };
}

export function formatCountdown(daysLeft, lang = language) {
  if (daysLeft < 0) return t('overdueDays', { n: -daysLeft }, lang);
  if (daysLeft === 0) return t('today', {}, lang);
  if (daysLeft === 1) return t('tomorrow', {}, lang);
  return t('inDays', { n: daysLeft }, lang);
}

export function formatExamCountdown(daysLeft, lang = language) {
  if (daysLeft < 0) return t('overdueDays', { n: -daysLeft }, lang);
  if (daysLeft === 0) return t('examToday', {}, lang);
  return t('examDays', { n: daysLeft }, lang);
}

export function readAllPlannerDeadlines(storage = globalThis.localStorage) {
  const collected = [];
  if (!storage || typeof storage.length !== 'number' || typeof storage.key !== 'function') {
    return collected;
  }
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (typeof key !== 'string') continue;
    const match = DEADLINES_KEY_RE.exec(key);
    if (!match) continue;
    const scope = match[1];
    let parsed;
    try {
      parsed = JSON.parse(storage.getItem(key) ?? '[]');
    } catch {
      continue;
    }
    if (!Array.isArray(parsed)) continue;
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') continue;
      collected.push({ ...entry, scope });
    }
  }
  return collected;
}

function makeEl(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function plannerHrefForScope(scope, hash = '#due-soon') {
  if (!scope || scope === 'personal') return `/planner${hash}`;
  return `/planner?school=${encodeURIComponent(scope)}${hash}`;
}

export function renderNudgeStrip(container, nudges, {
  lang = language,
  preferredSchool = '',
  schoolLabel = () => '',
  maxPills = 5,
} = {}) {
  const doc = container.ownerDocument;
  if (!nudges || nudges.total === 0) {
    container.hidden = true;
    container.replaceChildren();
    return;
  }

  container.hidden = false;
  container.setAttribute('aria-label', t('ariaStrip', {}, lang));

  const header = makeEl(doc, 'div', 'coming-up-head');
  const titleWrap = makeEl(doc, 'div', 'coming-up-title-wrap');
  const seal = makeEl(doc, 'span', 'coming-up-seal', '');
  seal.setAttribute('aria-hidden', 'true');
  const heading = makeEl(doc, 'h2', '', t('comingUp', {}, lang));
  heading.id = 'coming-up-title';
  titleWrap.append(seal, heading);

  const summary = makeEl(doc, 'div', 'coming-up-summary');
  if (nudges.overdue.length) {
    summary.append(makeEl(doc, 'span', 'nudge-count nudge-count--overdue', t('overdueCount', { count: nudges.overdue.length }, lang)));
  }
  if (nudges.dueSoon.length) {
    summary.append(makeEl(doc, 'span', 'nudge-count nudge-count--soon', t('dueSoonCount', { count: nudges.dueSoon.length }, lang)));
  }
  if (nudges.exams.length) {
    summary.append(makeEl(doc, 'span', 'nudge-count nudge-count--exam', t('examCount', { count: nudges.exams.length }, lang)));
  }

  const plannerLink = makeEl(doc, 'a', 'coming-up-link', `${t('openPlanner', {}, lang)} ↗`);
  plannerLink.href = plannerHrefForScope(preferredSchool || '');
  header.append(titleWrap, summary, plannerLink);

  const list = makeEl(doc, 'ul', 'coming-up-list');
  const shown = new Set();
  const ordered = [];
  for (const entry of nudges.overdue) ordered.push({ ...entry, kind: 'overdue' });
  for (const entry of nudges.dueSoon) ordered.push({ ...entry, kind: 'soon' });
  for (const entry of nudges.exams) ordered.push({ ...entry, kind: 'exam' });

  for (const entry of ordered) {
    if (shown.has(entry.item)) continue;
    if (shown.size >= maxPills) break;
    shown.add(entry.item);

    const li = makeEl(doc, 'li', `coming-up-item coming-up-item--${entry.kind}`);
    const link = makeEl(doc, 'a', 'coming-up-pill');
    link.href = plannerHrefForScope(entry.item.scope || preferredSchool || '', '#deadlines');
    const badgeText = entry.kind === 'exam' && entry.item.category === '考试'
      ? formatExamCountdown(entry.daysLeft, lang)
      : formatCountdown(entry.daysLeft, lang);
    link.append(makeEl(doc, 'strong', 'nudge-badge', badgeText));
    link.append(makeEl(doc, 'span', 'nudge-label', String(entry.item.title ?? '')));
    const scopeName = entry.item.scope && entry.item.scope !== 'personal'
      ? schoolLabel(entry.item.scope)
      : '';
    if (scopeName) {
      link.append(makeEl(doc, 'small', 'nudge-scope', scopeName));
    }
    li.append(link);
    list.append(li);
  }

  container.replaceChildren(header, list);
}

export function renderDueSoonSection(container, items, todayIso = localDateISO(), { lang = language } = {}) {
  const doc = container.ownerDocument;
  const nudges = computeNudges(items, todayIso);

  const head = makeEl(doc, 'header', 'panel-heading due-soon-head');
  const h2 = makeEl(doc, 'h2', '', t('dueSoonHeading', {}, lang));
  h2.id = 'due-soon-heading';
  const jump = makeEl(doc, 'a', 'text-link', `${t('viewAll', {}, lang)} ↓`);
  jump.href = '#deadlines';
  head.append(h2, jump);

  if (nudges.total === 0) {
    const empty = makeEl(doc, 'p', 'empty due-soon-empty', t('empty', {}, lang));
    container.replaceChildren(head, empty);
    return nudges;
  }

  const grid = makeEl(doc, 'div', 'due-soon-grid');

  function groupBlock(kind, titleKey, entries, badgeFn) {
    if (!entries.length) return null;
    const section = makeEl(doc, 'div', `due-soon-group due-soon-group--${kind}`);
    const title = makeEl(doc, 'h3', 'due-soon-group-title', `${t(titleKey, {}, lang)} · ${entries.length}`);
    const ul = makeEl(doc, 'ul', 'due-soon-list');
    for (const { item, daysLeft } of entries) {
      const li = makeEl(doc, 'li', 'due-soon-row');
      li.dataset.nudgeState = kind;
      const badge = makeEl(doc, 'strong', 'nudge-badge', badgeFn(daysLeft, lang));
      const label = makeEl(doc, 'span', 'due-soon-title', String(item.title ?? ''));
      const time = makeEl(doc, 'time', 'due-soon-date', formatDate(item.dueDate));
      time.dateTime = item.dueDate;
      li.append(badge, label, time);
      ul.append(li);
    }
    section.append(title, ul);
    return section;
  }

  const overdueEl = groupBlock('overdue', 'overdueGroup', nudges.overdue, formatCountdown);
  const soonEl = groupBlock('soon', 'dueSoonGroup', nudges.dueSoon, formatCountdown);
  const examEl = groupBlock('exam', 'examsGroup', nudges.exams, formatExamCountdown);
  for (const el of [overdueEl, soonEl, examEl]) {
    if (el) grid.append(el);
  }

  container.replaceChildren(head, grid);
  return nudges;
}
