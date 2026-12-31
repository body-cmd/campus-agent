import { language } from './i18n.js';

// Device-only course v2. name, weekday (Mon=1), start/end (local HH:MM)
// are required. Optional teacher, location (room), campus, inclusive
// firstPeriod/lastPeriod, weeks (teaching-week expression), parity, interval
// and exdates (ISO dates) describe one meeting. id belongs to local storage.
// Unknown periods stay absent: never guess a bell schedule from wall time.
export function canonicalCourse(input, periods) {
  const course = { ...input };
  if (periods?.length) {
    const first = periods.find(p => p.start === input.start);
    const last = periods.find(p => p.end === input.end);
    delete course.firstPeriod;
    delete course.lastPeriod;
    if (first && last && first.n <= last.n) {
      course.firstPeriod = first.n;
      course.lastPeriod = last.n;
    }
  }
  return course;
}

export const COURSE_PROPERTY = 'X-CAMPUS-COURSE-V2';

// Keep standard ICS fields authoritative. Only carry fields without a
// portable iCalendar equivalent, never local IDs or arbitrary extra keys.
export function courseExtension(course) {
  const { teacher, campus, firstPeriod, lastPeriod, weeks, parity, interval, exdates } = course;
  return encodeURIComponent(JSON.stringify({ teacher, campus, firstPeriod, lastPeriod, weeks, parity, interval, exdates }));
}

export function readCourseExtension(value) {
  const data = JSON.parse(decodeURIComponent(value));
  if (!data || Array.isArray(data) || typeof data !== 'object') throw new TypeError();
  for (const key of ['teacher', 'campus', 'weeks']) {
    if (key in data && (typeof data[key] !== 'string' || data[key].length > 512)) throw new TypeError();
  }
  if ('firstPeriod' in data || 'lastPeriod' in data) {
    if (![data.firstPeriod, data.lastPeriod].every(Number.isSafeInteger) ||
        data.firstPeriod < 1 || data.lastPeriod < data.firstPeriod) throw new TypeError();
  }
  if ('parity' in data && !['all','odd','even'].includes(data.parity)) throw new TypeError();
  if ('interval' in data && ![1,2].includes(data.interval)) throw new TypeError();
  if ('exdates' in data && (!Array.isArray(data.exdates) ||
      !data.exdates.every(d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))) throw new TypeError();
  return JSON.parse(decodeURIComponent(courseExtension(data)));
}

export const MAX_WEEK = 52;

export function weeksCopy() {
  if (language.startsWith("zh")) {
    return {
      label: "周次（选填）",
      placeholder: "如 1-16、1-16单 或 1,3,5",
      invalid: "周次格式无效，请输入如 1-16、1-16单 或 1,3,5（1–52 周）。",
      manualPrivacy: "课表仅保存在此设备的浏览器中，不索要教务系统密码或 Cookie。",
      descPrefix: "周次：",
    };
  }
  return {
    label: "Weeks (optional)",
    placeholder: "e.g. 1-16, 1-16 odd, or 1,3,5",
    invalid: "Enter valid weeks (1–52), e.g. 1-16, 1-16 odd, or 1,3,5.",
    manualPrivacy: "Classes stay in this browser — never asks for university portal passwords or cookies.",
    descPrefix: "Weeks: ",
  };
}

export function parseCourseWeeks(raw) {
  const input = String(raw ?? "").trim();
  if (!input) return null;

  let text = input.replace(/^(?:第|W(?=\s*\d))/i, "").trim();

  // Check optional odd/even suffix FIRST so normalized labels like "1-8周（单）" round-trip cleanly.
  let parity = null;
  const parityMatch = /\s*(?:[（(]\s*(单周?|双周?|odd|even)\s*[）)]|\s*(单周?|双周?|odd|even))\s*$/i.exec(text);
  if (parityMatch) {
    const token = (parityMatch[1] || parityMatch[2]).toLowerCase();
    parity = token.startsWith("单") || token === "odd" ? "odd" : "even";
    text = text.slice(0, parityMatch.index).trim();
  }
  text = text.replace(/周次?$/, "").trim();

  const weekSet = new Set();
  const segments = text.split(/[,，、]+/).map(s => s.trim()).filter(Boolean);
  if (!segments.length) throw new Error(weeksCopy().invalid);

  for (const seg of segments) {
    const rangeMatch = /^(\d+)\s*[-–—~～至到]\s*(\d+)$/.exec(seg);
    if (rangeMatch) {
      const a = Number(rangeMatch[1]);
      const b = Number(rangeMatch[2]);
      if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a < 1 || b > MAX_WEEK || a > b) {
        throw new Error(weeksCopy().invalid);
      }
      for (let w = a; w <= b; w++) {
        if (parity === "odd" && w % 2 === 0) continue;
        if (parity === "even" && w % 2 === 1) continue;
        weekSet.add(w);
      }
      continue;
    }
    if (/^\d+$/.test(seg)) {
      const w = Number(seg);
      if (!Number.isSafeInteger(w) || w < 1 || w > MAX_WEEK) {
        throw new Error(weeksCopy().invalid);
      }
      if (parity === "odd" && w % 2 === 0) continue;
      if (parity === "even" && w % 2 === 1) continue;
      weekSet.add(w);
      continue;
    }
    throw new Error(weeksCopy().invalid);
  }

  const weeks = [...weekSet].sort((a, b) => a - b);
  if (!weeks.length) throw new Error(weeksCopy().invalid);

  let step = null;
  if (weeks.length === 1) {
    step = 1;
  } else {
    const diff = weeks[1] - weeks[0];
    if ((diff === 1 || diff === 2) && weeks.every((w, i) => i === 0 || w - weeks[i - 1] === diff)) {
      step = diff;
    }
  }

  const zh = language.startsWith("zh");
  let label;
  if (segments.length === 1 && /^\d+$/.test(segments[0]) && !parity) {
    label = zh ? `第${weeks[0]}周` : `W${weeks[0]}`;
  } else if (parity) {
    const suffix = zh ? (parity === "odd" ? "单" : "双") : ` ${parity}`;
    label = zh ? `${text.replace(/[–—~～至到]/g, "-")}周（${suffix}）` : `${text.replace(/[–—~～至到]/g, "-")}${suffix}`;
  } else {
    label = zh ? `${text.replace(/[，、]/g, ",").replace(/[–—~～至到]/g, "-")}周` : `W${text.replace(/[，、]/g, ",").replace(/[–—~～至到]/g, "-")}`;
  }

  return { weeks, step, parity, label };
}

export function activeWeeks(course, limit) {
  const parsed = parseCourseWeeks(course.weeks);
  const parity = parsed?.parity ?? course.parity;
  const weeks = parsed?.weeks ?? Array.from({ length: limit }, (_, i) => i + 1);
  return weeks.filter(w => parity === "odd" ? w % 2 : parity === "even" ? !(w % 2) : true);
}

export function courseDedupeKey(course, ignoreWeeks = false) {
  let weeks = course?.weeks ?? "";
  if (weeks && !ignoreWeeks) {
    try { weeks = activeWeeks(course, MAX_WEEK); }
    catch { /* Compare unsupported legacy week expressions literally. */ }
  }
  return JSON.stringify([
    ignoreWeeks ? "" : weeks, course?.exdates ?? [],
    course?.teacher ?? "", course?.campus ?? "",
    Number(course?.weekday),
    String(course?.start ?? "").trim(),
    String(course?.end ?? "").trim(),
    String(course?.name ?? "").trim().normalize("NFC"),
    String(course?.location ?? "").trim().normalize("NFC"),
    course?.parity === "odd" || course?.parity === "even" ? course.parity : "all",
  ]);
}
