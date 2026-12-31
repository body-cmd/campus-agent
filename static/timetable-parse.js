export { courseDedupeKey } from "./course-model.js";
import { canonicalCourse, courseDedupeKey } from './course-model.js';

export function isDuplicateCourse(existingList, candidate) {
  if (!Array.isArray(existingList) || !candidate) return false;
  const targetKey = courseDedupeKey(candidate, !candidate.weeks);
  return existingList.some(item => courseDedupeKey(item, !candidate.weeks) === targetKey);
}

const days = [/星期一|[周週]一|\bmon(day)?\b/i, /星期二|[周週]二|\btue(s(day)?)?\b/i,
  /星期三|[周週]三|\bwed(s|nesday)?\b/i, /星期四|[周週]四|\bthu(rs?(day)?)?\b/i,
  /星期五|[周週]五|\bfri(day)?\b/i, /星期六|[周週]六|\bsat(urday)?\b/i,
  /(?:星期|[周週])[日天]|\bsun(day)?\b/i];
const clock = /(?<!\d)([01]?\d|2[0-3])[:：]([0-5]\d)\s*[-~～—–至到]\s*([01]?\d|2[0-3])[:：]([0-5]\d)(?!\d)/;
const period = /第?\s*(\d{1,2})(?:\s*[-~～—–至到、,]\s*(\d{1,2}))*\s*节/;
const minutes = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

export function parseSchedule(text, preset, existing = [], zh = true) {
  const candidates = [], warnings = [];
  const warn = (code, cn, en, extra = {}) => warnings.push({ code, message: zh ? cn : en, ...extra });
  if (text.length > 12000 || /password|passwd|密码|cookie|jsessionid|sso_token/i.test(text))
    throw new Error('Invalid schedule input');
  for (const [n, raw] of text.split(/\r?\n/).entries()) {
    if (!raw.trim() || raw.trimStart().startsWith("#")) continue;
    const line = n + 1;
    const reject = (code = 'unparsed_line') => warn(code, '无法识别，请核对时间和课程格式或改用文件导入。',
      'Check the time and course format or use file import.', { line });
    if (candidates.length >= 100) {
      warn('truncated', '超出 100 条，请分批或用文件导入。', 'Split into batches of 100 or import a file.', { line });
      break;
    }
    const weekday = days.findIndex(d => d.test(raw)) + 1;
    const time = raw.match(clock), slot = raw.match(period);
    if (!weekday || (!time && !slot)) { reject(); continue; }
    let start, end;
    if (time) {
      start = time[1].padStart(2, '0') + ':' + time[2];
      end = time[3].padStart(2, '0') + ':' + time[4];
    } else {
      const first = Number(slot[1]), last = Number(slot[2] ?? first);
      if (!preset?.verified || !preset.periods.length) { reject('missing_bell_schedule'); continue; }
      start = preset.periods[first - 1]?.[0];
      end = preset.periods[last - 1]?.[1];
    }
    if (!start || !end || start >= end) { reject('invalid_time'); continue; }
    const parity = /单周|[（(]\s*单\s*[）)]|\bodd\b/i.test(raw) ? 'odd'
      : /双周|[（(]\s*双\s*[）)]|\beven\b/i.test(raw) ? 'even' : 'all';
    const weeks = raw.match(/(?:第\s*)?\d{1,2}\s*[-~～—–至到]\s*\d{1,2}\s*周/)?.[0] ?? '';
    const teacher = raw.match(/(?:教师|老师|teacher)\s*[:：]\s*([^\s@|，,;；]+)/i);
    const campus = raw.match(/(?:校区|campus)\s*[:：]\s*([^\s@|，,;；]+)/i);
    const rest = raw.replace(teacher?.[0] ?? '', '').replace(campus?.[0] ?? '', '').replace(days[weekday - 1], '').replace((time ?? slot)[0], '').replace(weeks, '')
      .replace(/[（(]?\s*(?:[单双]周|\bodd\b|\beven\b)\s*[）)]?|[（(]\s*[单双]\s*[）)]/i, ' ')
      .replace(/[｜|·•,，;；/\\]+/g, ' ').replace(/\s+/g, ' ')
      .replace(/^[ .:：–—-]+|[ :：–—-]+$/g, '').trim();
    const room = rest.match(/(?:@|地点[:：]|教室[:：])\s*(.+)$/) ?? rest.match(/\s+([A-Za-z0-9教实楼北南东西馆室-]+(?:楼|室|馆|厅|\d{3,4}[A-Za-z]?))$/);
    const name = rest.slice(0, room?.index ?? rest.length).trim(), location = room?.[1].trim() ?? '';
    if (!name || name.length > 120 || location.length > 160 || clock.test(rest) || days.some(d => d.test(rest))) {
      reject(); continue;
    }
    const i = candidates.length;
    for (const [j, c] of [...candidates, ...existing].entries()) {
      if (c.weekday === weekday && start < c.end && end > c.start &&
          (parity === 'all' || c.parity === 'all' || !c.parity || parity === c.parity))
        warn('conflict', name + ' 与 ' + c.name + ' 时间重叠', name + ' overlaps ' + c.name, { indices: j < i ? [j, i] : [i] });
    }
    if (parity !== 'all') warn('parity_detected', name + ' 请核对单双周', 'Check alternating weeks for ' + name);
    if (start < '13:00' && end > '12:00' && minutes(end) - minutes(start) >= 90)
      warn('lunch_span', name + ' 跨午休', name + ' spans lunch');
    if (start >= '18:00' || end > '19:00') warn('evening_class', name + ' 为晚课', name + ' is an evening class');
    const course = { weekday, start, end, name, location, parity, weeks };
    if (teacher) course.teacher = teacher[1];
    if (campus) course.campus = campus[1];
    if (slot && !time) {
      course.firstPeriod = Number(slot[1]);
      course.lastPeriod = Number(slot[2] ?? slot[1]);
    }
    candidates.push(canonicalCourse(course));
  }
  return { candidates, warnings };
}
