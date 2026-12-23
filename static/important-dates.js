// Client-only important university dates countdown (Day 55).
// All confirmed dates are verified from official notices or app/campus_verified.json (checked 2026-12-24).
// Unannounced next rounds are explicitly marked "待公布" (TBD) with rough month only — never fabricated dates.
// Zero backend changes, zero external requests.

import { createFoldButton, readUiPrefs } from './qa-prefs.js';

export const VERIFIED_CHECKED_DATE = '2026-12-24';

export const IMPORTANT_DATES = [
  {
    id: 'cet',
    labelZh: '四六级笔试',
    labelTw: '四六級筆試',
    labelEn: 'CET-4 / CET-6',
    // Verified source: 中国教育考试网 / 教育部教育考试院 (https://www.neea.edu.cn/, https://cet-bm.neea.edu.cn/)
    // 2026H2 written exam held on 2026-12-12 (CET-4 09:00-11:20, CET-6 15:00-17:25).
    // 2027H1 exact date is NOT yet published (usually announced late Feb / early Mar).
    sourceLabelZh: '中国教育考试网',
    sourceLabelTw: '中國教育考試網',
    sourceLabelEn: 'NEEA',
    sourceUrl: 'https://www.neea.edu.cn/',
    rounds: [
      { date: '2026-12-12', labelZh: '2026 下半年笔试', labelTw: '2026 下半年筆試', labelEn: '2026 H2 written' },
    ],
    nextCycle: {
      months: [
        { month: 6, labelZh: '6 月中旬', labelTw: '6 月中旬', labelEn: 'Mid June' },
        { month: 12, labelZh: '12 月中旬', labelTw: '12 月中旬', labelEn: 'Mid Dec' },
      ],
      noteZh: '官方通常考前 3–4 个月公布',
      noteTw: '官方通常考前 3–4 個月公布',
      noteEn: 'Exact date announced ~3–4 months ahead',
    },
  },
  {
    id: 'kaoyan',
    labelZh: '考研初试',
    labelTw: '考研初試',
    labelEn: 'Grad Exam (Kaoyan)',
    // Verified source: 教育部《2027年全国硕士研究生招生工作管理规定》(2026-09-24 印发, https://www.moe.gov.cn/)
    // 2027 exam preliminary test held on 2026-12-19 to 2026-12-20.
    // 2028 exam exact date is NOT yet published.
    sourceLabelZh: '教育部规定',
    sourceLabelTw: '教育部規定',
    sourceLabelEn: 'MOE Notice',
    sourceUrl: 'https://www.moe.gov.cn/',
    rounds: [
      { date: '2026-12-19', labelZh: '2027 研考初试', labelTw: '2027 研考初試', labelEn: '2027 preliminary' },
    ],
    nextCycle: {
      months: [
        { month: 12, labelZh: '12 月下旬', labelTw: '12 月下旬', labelEn: 'Late Dec' },
      ],
      noteZh: '待教育部发布下一年度通知',
      noteTw: '待教育部發布下一年度通知',
      noteEn: 'Pending next annual MOE notice',
    },
  },
  {
    id: 'winter-break',
    labelZh: '寒假开始',
    labelTw: '寒假開始',
    labelEn: 'Winter break',
    // Verified source: app/campus_verified.json (28 verified Jan 2027 school calendars checked 2026-12-22):
    // Earliest: Guangzhou University 2027-01-09 (https://jwc.gzhu.edu.cn/info/1255/5695.htm)
    // Latest: Tianjin University 2027-01-25 (https://oaa.tju.edu.cn/images/26-27diyixuenianxiaoli.jpg)
    // Selecting a specific school upgrades this entry via GET /campus/dashboard/{id}.
    sourceLabelZh: '广州大学校历（最早）',
    sourceLabelTw: '廣州大學校曆（最早）',
    sourceLabelEn: 'GZHU calendar (earliest)',
    sourceUrl: 'https://jwc.gzhu.edu.cn/info/1255/5695.htm',
    rounds: [
      { date: '2027-01-09', labelZh: '28 校核实最早 · 区间 1/9–1/25', labelTw: '28 校核實最早 · 區間 1/9–1/25', labelEn: 'Earliest of 28 verified (Jan 9–25)' },
    ],
    nextCycle: {
      months: [
        { month: 1, labelZh: '1 月中下旬', labelTw: '1 月中下旬', labelEn: 'Mid–late Jan' },
      ],
      noteZh: '各校以当年官方校历为准',
      noteTw: '各校以當年官方校曆為準',
      noteEn: 'Check each school official calendar',
    },
  },
];

export function localTodayIso(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseIsoUtc(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function daysBetweenIso(fromIso, toIso) {
  const a = parseIsoUtc(fromIso);
  const b = parseIsoUtc(toIso);
  if (a === null || b === null) return null;
  return Math.round((b - a) / 86400000);
}

function langGroup(language) {
  const lang = String(language || 'zh-CN').toLowerCase();
  if (lang === 'zh-tw') return 'tw';
  if (lang.startsWith('zh')) return 'zh';
  return 'en';
}

function pickLabel(obj, base, group) {
  if (group === 'tw') return obj[`${base}Tw`] || obj[`${base}Zh`] || '';
  if (group === 'en') return obj[`${base}En`] || obj[`${base}Zh`] || '';
  return obj[`${base}Zh`] || '';
}

function uiCopy(group) {
  if (group === 'tw') {
    return { title: '重要日期倒數', checked: '核實日期', tbd: '待公布', today: '就是今天', daysUnit: '天', sourcePrefix: '來源', aria: '重要日期倒數' };
  }
  if (group === 'en') {
    return { title: 'Key dates', checked: 'Checked', tbd: 'TBD', today: 'Today', daysUnit: 'd', sourcePrefix: 'Source', aria: 'Important dates countdown' };
  }
  return { title: '重要日期倒计时', checked: '核实日期', tbd: '待公布', today: '就是今天', daysUnit: '天', sourcePrefix: '来源', aria: '重要日期倒计时' };
}

function resolveNextRough(nextCycle, todayIso, group) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(todayIso || ''));
  const todayYear = m ? Number(m[1]) : 2026;
  const todayMonth = m ? Number(m[2]) : 12;
  const months = Array.isArray(nextCycle?.months) ? nextCycle.months : [];
  for (const item of months) {
    if (item.month > todayMonth) {
      return `${todayYear} ${group === 'en' ? '' : '年 '}${pickLabel(item, 'label', group)}`.replace(/\s+/g, ' ').trim();
    }
  }
  const first = months[0] || { labelZh: '待定', labelTw: '待定', labelEn: 'TBD' };
  return `${todayYear + 1} ${group === 'en' ? '' : '年 '}${pickLabel(first, 'label', group)}`.replace(/\s+/g, ' ').trim();
}

export function computeDateEntry(entry, todayIso, language = 'zh-CN') {
  const group = langGroup(language);
  const label = pickLabel(entry, 'label', group);
  const sourceLabel = pickLabel(entry, 'sourceLabel', group);
  const sourceUrl = String(entry.sourceUrl || '').trim();
  const rounds = Array.isArray(entry.rounds)
    ? [...entry.rounds].filter(r => parseIsoUtc(r.date) !== null).sort((a, b) => a.date.localeCompare(b.date))
    : [];

  for (const round of rounds) {
    const days = daysBetweenIso(todayIso, round.date);
    if (days !== null && days >= 0) {
      return {
        id: entry.id,
        label,
        status: 'confirmed',
        date: round.date,
        daysLeft: days,
        displayDate: round.date,
        note: pickLabel(round, 'label', group),
        sourceLabel,
        sourceUrl,
      };
    }
  }

  return {
    id: entry.id,
    label,
    status: 'tbd',
    date: null,
    daysLeft: null,
    displayDate: resolveNextRough(entry.nextCycle, todayIso, group),
    note: pickLabel(entry.nextCycle || {}, 'note', group),
    sourceLabel,
    sourceUrl,
  };
}

export function computeAllImportantDates(todayIso = localTodayIso(), language = 'zh-CN', schoolWinter = null) {
  const group = langGroup(language);
  return IMPORTANT_DATES.map((entry) => {
    if (entry.id === 'winter-break' && schoolWinter?.date && parseIsoUtc(schoolWinter.date) !== null) {
      const days = daysBetweenIso(todayIso, schoolWinter.date);
      if (days !== null && days >= 0) {
        const sName = String(schoolWinter.schoolName || '').trim();
        return computeDateEntry({
          ...entry,
          labelZh: sName ? `寒假 · ${sName}` : '寒假 · 本校',
          labelTw: sName ? `寒假 · ${sName}` : '寒假 · 本校',
          labelEn: sName ? `Winter break · ${sName}` : 'Winter break',
          sourceLabelZh: '本校官方校历',
          sourceLabelTw: '本校官方校曆',
          sourceLabelEn: 'Official school calendar',
          sourceUrl: schoolWinter.sourceUrl || entry.sourceUrl,
          rounds: [
            {
              date: schoolWinter.date,
              labelZh: '已核实本校寒假开始',
              labelTw: '已核實本校寒假開始',
              labelEn: 'Verified school break start',
            },
          ],
        }, todayIso, language);
      }
    }
    return computeDateEntry(entry, todayIso, language);
  });
}

async function fetchSchoolWinterBreak(school, fetchImpl) {
  if (!school?.id || typeof fetchImpl !== 'function') return null;
  try {
    const res = await fetchImpl(`/campus/dashboard/${encodeURIComponent(school.id)}`);
    if (!res?.ok) return null;
    const data = await res.json();
    const events = data?.events && typeof data.events === 'object' ? data.events : {};
    const dates = Object.keys(events).sort();
    for (const d of dates) {
      const name = String(events[d] || '');
      if (name.includes('寒假') && name.includes('开始')) {
        return { date: d, sourceUrl: data.source || '', schoolName: school.name || school.id };
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function mountImportantDates(container, options = {}) {
  if (!container) return [];
  const language = options.language || 'zh-CN';
  const group = langGroup(language);
  const copy = uiCopy(group);
  const todayIso = options.today || localTodayIso();
  const schoolWinter = options.schoolWinter ?? (
    options.school?.id ? await fetchSchoolWinterBreak(options.school, options.fetchImpl ?? globalThis.fetch) : null
  );
  const items = computeAllImportantDates(todayIso, language, schoolWinter);

  container.setAttribute('aria-label', copy.aria);

  const head = document.createElement('div');
  head.className = 'dates-head';
  const title = document.createElement('span');
  title.className = 'dates-title';
  title.textContent = copy.title;
  const metaRight = document.createElement('div');
  metaRight.className = 'dates-meta-right';
  const checked = document.createElement('span');
  checked.className = 'dates-checked';
  checked.textContent = `${copy.checked} · ${VERIFIED_CHECKED_DATE}`;
  const grid = document.createElement('div');
  grid.className = 'dates-grid';
  const foldBtn = createFoldButton(document, 'importantDatesOpen', {
    collapse: group === 'en' ? 'Collapse' : '收起',
    expand: group === 'en' ? 'Expand' : '展开',
  }, {
    storage: options.storage ?? globalThis.localStorage,
    className: 'dates-toggle',
    onSync: (open) => {
      grid.hidden = !open;
      container.classList.toggle('is-collapsed', !open);
    },
  });
  metaRight.append(checked, foldBtn);
  head.append(title, metaRight);

  for (const item of items) {
    const card = document.createElement('article');
    card.className = 'date-card';
    card.dataset.dateId = item.id;
    card.dataset.status = item.status;

    const top = document.createElement('div');
    top.className = 'date-top';
    const nameEl = document.createElement('span');
    nameEl.className = 'date-name';
    nameEl.textContent = item.label;

    const valueEl = document.createElement('span');
    if (item.status === 'confirmed') {
      valueEl.className = 'date-count';
      valueEl.textContent = item.daysLeft === 0 ? copy.today : `${item.daysLeft} ${copy.daysUnit}`;
    } else {
      valueEl.className = 'date-tbd';
      valueEl.textContent = copy.tbd;
    }
    top.append(nameEl, valueEl);

    const whenEl = document.createElement('div');
    whenEl.className = 'date-when';
    whenEl.textContent = item.displayDate;

    const foot = document.createElement('div');
    foot.className = 'date-foot';
    const noteEl = document.createElement('span');
    noteEl.className = 'date-note';
    noteEl.textContent = item.note;
    foot.append(noteEl);
    if (item.sourceUrl) {
      const link = document.createElement('a');
      link.className = 'date-source';
      link.href = item.sourceUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = `${item.sourceLabel} ↗`;
      foot.append(link);
    }

    card.append(top, whenEl, foot);
    grid.append(card);
  }

  container.replaceChildren(head, grid);
  grid.hidden = !readUiPrefs(options.storage ?? globalThis.localStorage).importantDatesOpen;
  container.classList.toggle('is-collapsed', grid.hidden);
  container.hidden = false;
  return items;
}
