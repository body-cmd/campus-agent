import { courseDedupeKey, activeWeeks, MAX_WEEK, canonicalCourse, COURSE_PROPERTY, readCourseExtension } from './course-model.js';
import { campusDay } from './gdut-calendar.js';
import { parseCalendarDate } from "./calendar.js";

export const MAX_IMPORT_BYTES = 512 * 1024;
export const MAX_IMPORT_ROWS = 500;
export const CALENDAR_DAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];

const WEEKDAY_ALIASES = [
  "mo mon monday m 周一 週一 星期一 一 月 月曜 月曜日 월 월요일 lun lunes lundi",
  "tu tue tues tuesday 周二 週二 星期二 二 火 火曜 火曜日 화 화요일 mar martes mardi",
  "we wed weds wednesday w 周三 週三 星期三 三 水 水曜 水曜日 수 수요일 mie mié miércoles miercoles mer mercredi",
  "th thu thur thurs thursday 周四 週四 星期四 四 木 木曜 木曜日 목 목요일 jue jueves jeu jeudi",
  "fr fri friday f 周五 週五 星期五 五 金 金曜 金曜日 금 금요일 vie viernes ven vendredi",
  "sa sat saturday 周六 週六 星期六 六 土 土曜 土曜日 토 토요일 sab sáb sábado sabado sam samedi",
  "su sun sunday 周日 週日 星期日 周天 週天 星期天 日 天 日曜 日曜日 일 일요일 dom domingo dim dimanche",
].map(aliases => aliases.split(" "));
const CSV_HEADERS = ["name", "weekday", "start", "end"];
const EXCEPTION_PROPERTIES = ["RDATE", "EXRULE", "RECURRENCE-ID"];
const EVENT_PROPERTIES = new Set([
  COURSE_PROPERTY, "SUMMARY", "LOCATION", "DESCRIPTION", "DTSTART", "DTEND", "DURATION", "RRULE", "UID", "STATUS", "EXDATE", ...EXCEPTION_PROPERTIES,
]);
const RULE_PARTS = new Set(["FREQ", "INTERVAL", "COUNT", "UNTIL", "BYDAY", "WKST"]);

export function isWeekday(value) {
  return Number.isInteger(value) && value >= 1 && value <= CALENDAR_DAYS.length;
}

export function isTime(value) {
  return typeof value === "string" && value.length === 5 && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function scheduleOverlaps(left, right) {
  if (left.weekday !== right.weekday) return false;
  if ((left.parity === "odd" && right.parity === "even") || (left.parity === "even" && right.parity === "odd")) return false;
  if (left.start >= right.end || right.start >= left.end) return false;
  if (left.weeks && right.weeks) {
    try {
      const rightWeeks = new Set(activeWeeks(right, MAX_WEEK));
      return activeWeeks(left, MAX_WEEK).some(w => rightWeeks.has(w));
    } catch { /* Unknown legacy weeks may overlap. */ }
  }
  return true;
}

function csvWeekday(value) {
  const key = value.normalize("NFKC").trim().toLowerCase().replace(/\.$/, "");
  if (/^[1-7]$/.test(key)) return Number(key);
  return WEEKDAY_ALIASES.findIndex(aliases => aliases.includes(key)) + 1;
}

function csvTime(value) {
  const time = value.trim();
  return /^\d:\d{2}$/.test(time) ? `0${time}` : time;
}

function cleanText(value) {
  return value.replace(/\r\n?/g, "\n").trim();
}

function isNewline(char) {
  return char === "\r" || char === "\n";
}

function* csvRecords(text) {
  let index = 0;
  let line = 1;
  function skipNewline() {
    index += text[index] === "\r" && text[index + 1] === "\n" ? 2 : 1;
    line++;
  }
  while (index < text.length) {
    const number = line;
    const fields = [];
    let malformed = false;
    for (;;) {
      if (text[index] === '"') {
        let start = ++index;
        let value = "";
        while (index < text.length) {
          if (text[index] === '"') {
            if (text[index + 1] !== '"') break;
            value += text.slice(start, index + 1);
            start = index += 2;
          } else if (isNewline(text[index])) {
            skipNewline();
          } else {
            index++;
          }
        }
        fields.push(value + text.slice(start, index));
        if (index < text.length) index++;
        else malformed = true;
      } else {
        const start = index;
        while (index < text.length && text[index] !== "," && !isNewline(text[index])) {
          malformed ||= text[index] === '"';
          index++;
        }
        fields.push(text.slice(start, index));
      }
      if (!malformed && text[index] === ",") {
        index++;
        continue;
      }
      if (index < text.length && !isNewline(text[index])) {
        malformed = true;
        while (index < text.length && !isNewline(text[index])) index++;
      }
      if (index < text.length) skipNewline();
      break;
    }
    if (malformed || fields.length > 1 || fields[0].trim()) yield { number, fields, malformed };
  }
}

function parseCsv(text, context) {
  const records = csvRecords(text);
  const { value: header } = records.next();
  if (!header) return { error: "emptyImport" };
  const columns = header.fields.map(value => value.trim().toLowerCase());
  const [nameCol, weekdayCol, startCol, endCol] = CSV_HEADERS.map(key => columns.indexOf(key));
  const locationCol = columns.indexOf("location");
  if (header.malformed || columns.includes("") || new Set(columns).size !== columns.length
      || [nameCol, weekdayCol, startCol, endCol].includes(-1)) return { error: "csvHeader" };

  const rows = [];
  for (const { number, fields, malformed } of records) {
    if (rows.length === MAX_IMPORT_ROWS) return { error: "tooManyRows" };
    const source = { number };
    const name = cleanText(fields[nameCol] ?? "");
    const missingOptionalLocation = locationCol === columns.length - 1 && fields.length === locationCol;
    if (malformed) rows.push({ ...source, name, error: "csvQuotes" });
    else if (fields.length !== columns.length && !missingOptionalLocation) {
      rows.push({ ...source, name, error: "csvColumns" });
    } else {
      const weekday = csvWeekday(fields[weekdayCol]);
      const start = csvTime(fields[startCol]);
      const end = csvTime(fields[endCol]);
      const location = cleanText(fields[locationCol] ?? "");
      const error = !name ? "nameRequired" : !weekday ? "csvWeekday"
        : !isTime(start) || !isTime(end) || start >= end ? "csvTime" : null;
      const course = { name, weekday, start, end, location };
      for (const key of ["teacher", "campus"]) {
        const text = fields[columns.indexOf(key)]?.trim();
        if (text) course[key] = text;
      }
      const weeks = fields[columns.indexOf("weeks")]?.trim();
      if (!error && weeks && !context.parseWeeks) course.weeks = weeks;
      if (!error && weeks && context.parseWeeks) {
        try {
          const parsed = context.parseWeeks(weeks);
          course.weeks = parsed.label;
          if (parsed.parity) course.parity = parsed.parity;
        } catch {
          rows.push({ ...source, name, error: "weeksError" });
          continue;
        }
      }
      rows.push(error ? { ...source, name, error } : { ...source, course });
    }
  }
  return { rows };
}

function unfoldCalendar(bytes) {
  // Unfold before UTF-8 decoding so folds inside a multibyte character are also restored.
  let unfolded;
  let start = 0;
  let length = 0;
  for (let index = 0; index < bytes.length; index++) {
    if (bytes[index] !== 13 && bytes[index] !== 10) continue;
    const next = index + (bytes[index] === 13 && bytes[index + 1] === 10 ? 2 : 1);
    if (bytes[next] === 32 || bytes[next] === 9) {
      unfolded ??= new Uint8Array(bytes.length);
      unfolded.set(bytes.subarray(start, index), length);
      length += index - start;
      start = next + 1;
    }
    index = next - 1;
  }
  if (!unfolded) return bytes;
  unfolded.set(bytes.subarray(start), length);
  return unfolded.subarray(0, length + bytes.length - start);
}

function calendarProperty(line) {
  let name;
  let valueType;
  let start = 0;
  let quoted = false;
  for (let index = 0; index < line.length; index++) {
    const char = line[index];
    if (char === '"') quoted = !quoted;
    if (quoted || (char !== ";" && char !== ":")) continue;
    if (name === undefined) {
      name = line.slice(0, index).toUpperCase();
      if (!/^[A-Z0-9-]+$/.test(name)) return null;
    } else if (line.slice(start, start + 6).toUpperCase() === "VALUE=") {
      if (valueType !== undefined) return null;
      valueType = line.slice(start + 6, index).replace(/^"|"$/g, "").toUpperCase();
    }
    if (char === ":") return { name, valueType, value: line.slice(index + 1) };
    start = index + 1;
  }
  return null;
}

function calendarTextValue(property) {
  return property ? cleanText(property.value.replace(/\\([nN\\,;])/g, (_, char) => /[nN]/.test(char) ? "\n" : char)) : "";
}

function calendarDateTime(value) {
  const parts = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z?$/i.exec(value);
  if (!parts) return null;
  const date = `${parts[1]}-${parts[2]}-${parts[3]}`;
  const day = parseCalendarDate(date);
  const time = `${parts[4]}:${parts[5]}`;
  const seconds = Number(parts[6]);
  return day && isTime(time) && seconds <= 60 ? { date, weekday: day.getUTCDay() || 7, time, seconds } : null;
}

function positiveInteger(value) {
  return /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0;
}

function isoWeekNumber(dateText) {
  const day = parseCalendarDate(dateText);
  if (!day) return null;
  const target = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()));
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  return Math.ceil((((target - yearStart) / 86_400_000) + 1) / 7);
}

function parseDurationEnd(start, rawValue) {
  const match = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(rawValue);
  if (!match || rawValue.toUpperCase() === "P" || rawValue.toUpperCase() === "PT") return { error: "calendarTime" };
  const [weeks, days, hours, minutes, seconds] = match.slice(1).map(part => Number(part ?? 0));
  if (seconds) return { error: "calendarSeconds" };
  if (weeks || days) return { error: "crossMidnight" };
  const totalMinutes = hours * 60 + minutes;
  if (totalMinutes <= 0) return { error: "calendarTime" };
  const startMinutes = Number(start.time.slice(0, 2)) * 60 + Number(start.time.slice(3, 5));
  const endMinutes = startMinutes + totalMinutes;
  if (endMinutes >= 24 * 60) return { error: "crossMidnight" };
  const endTime = `${String(Math.floor(endMinutes / 60)).padStart(2, "0")}:${String(endMinutes % 60).padStart(2, "0")}`;
  return { date: start.date, weekday: start.weekday, time: endTime, seconds: 0 };
}

function parseExdates(exdateProperties) {
  const dates = new Set();
  for (const prop of exdateProperties) {
    for (const token of prop.value.split(",")) {
      const item = token.trim();
      if (!item) return null;
      if (prop.valueType === "DATE" || /^\d{8}$/.test(item)) {
        const match = /^(\d{4})(\d{2})(\d{2})$/.exec(item);
        if (!match) return null;
        const iso = `${match[1]}-${match[2]}-${match[3]}`;
        if (!parseCalendarDate(iso)) return null;
        dates.add(iso);
      } else {
        const parsed = calendarDateTime(item);
        if (!parsed) return null;
        dates.add(parsed.date);
      }
    }
  }
  return [...dates].sort();
}

function recurrenceRule(rule, start) {
  if (!rule) return { days: [start.weekday], interval: 1 };
  if (rule.valueType !== undefined && rule.valueType !== "RECUR") return null;
  const settings = new Map();
  for (const part of rule.value.toUpperCase().split(";")) {
    const equals = part.indexOf("=");
    const key = part.slice(0, equals);
    if (equals < 1 || !RULE_PARTS.has(key) || settings.has(key)) return null;
    settings.set(key, part.slice(equals + 1));
  }
  const intervalRaw = settings.get("INTERVAL");
  const interval = intervalRaw === undefined ? 1 : Number(intervalRaw);
  const count = settings.get("COUNT");
  const until = settings.get("UNTIL");
  const weekStart = settings.get("WKST");
  if (settings.get("FREQ") !== "WEEKLY"
      || (intervalRaw !== undefined && (!positiveInteger(intervalRaw) || (interval !== 1 && interval !== 2)))
      || (count !== undefined && (!positiveInteger(count) || until !== undefined))
      || (until !== undefined && !calendarDateTime(until))
      || (weekStart !== undefined && !CALENDAR_DAYS.includes(weekStart))) return null;
  const byDay = settings.get("BYDAY");
  const limit = until && calendarDateTime(until);
  const weekly = { interval, count: count && Number(count), until: limit && limit.date + limit.time,
    weekStart: CALENDAR_DAYS.indexOf(weekStart ?? "MO") + 1 };
  if (byDay === undefined) return { days: [start.weekday], ...weekly };
  const days = byDay.split(",").map(day => CALENDAR_DAYS.indexOf(day) + 1);
  if (days.includes(0) || !days.includes(start.weekday) || new Set(days).size !== days.length) return null;
  return { days, ...weekly };
}

function parseEvent({ number, properties, exdates: exdateProps, error, calendar }, overriddenIds, context) {
  const summary = properties.get("SUMMARY");
  const name = calendarTextValue(summary);
  const invalid = reason => [{ number, name, error: reason }];
  const rule = properties.get("RRULE");
  const extension = properties.get(COURSE_PROPERTY);
  if (EXCEPTION_PROPERTIES.some(key => properties.has(key) && !(extension && key === "RDATE"))
      || (rule && overriddenIds.has(properties.get("UID")?.value))) return invalid("recurrence");
  const exdates = exdateProps.length ? parseExdates(exdateProps) : [];
  if (exdates === null) return invalid("recurrence");
  if (error) return invalid(error);
  if (calendar.method === "CANCEL" || properties.get("STATUS")?.value.toUpperCase() === "CANCELLED") {
    return invalid("cancelledEvent");
  }
  if (!name) return invalid("nameRequired");
  const location = properties.get("LOCATION");
  if ([summary, location].some(property => property?.valueType !== undefined && property.valueType !== "TEXT")) return invalid("calendarEvent");
  const dateStart = properties.get("DTSTART");
  const dateEnd = properties.get("DTEND");
  const duration = properties.get("DURATION");
  if ([dateStart, dateEnd].some(property => property?.valueType === "DATE" || /^\d{8}$/.test(property?.value ?? ""))) {
    return invalid("allDay");
  }
  if (!dateStart || Boolean(dateEnd) === Boolean(duration)
      || [dateStart, dateEnd].some(prop => prop && prop.valueType !== undefined && prop.valueType !== "DATE-TIME")) {
    return invalid("calendarTime");
  }
  const start = calendarDateTime(dateStart.value);
  if (!start) return invalid("calendarTime");
  if (start.seconds) return invalid("calendarSeconds");
  let end;
  if (duration) {
    if (duration.valueType !== undefined && duration.valueType !== "DURATION") return invalid("calendarTime");
    const computed = parseDurationEnd(start, duration.value.trim());
    if (computed.error) return invalid(computed.error);
    end = computed;
  } else {
    end = calendarDateTime(dateEnd.value);
    if (!end) return invalid("calendarTime");
    if (start.date !== end.date) return invalid("crossMidnight");
    if (end.seconds) return invalid("calendarSeconds");
    if (start.time >= end.time) return invalid("calendarTime");
  }
  const recurrence = recurrenceRule(rule, start);
  if (!recurrence) return invalid("recurrence");
  const course = { name, start: start.time, end: end.time, location: calendarTextValue(location) };
  if (extension) {
    try {
      const extra = readCourseExtension(extension.value);
      if (extra.weeks) context.parseWeeks?.(extra.weeks);
      if (recurrence.days.length !== 1 || recurrence.days[0] !== start.weekday) return invalid("recurrence");
      const rdate = properties.get("RDATE");
      if (rdate && (rule || (!extra.weeks && !extra.exdates?.length) || !rdate.value.split(",").every(value => {
        const date = calendarDateTime(value);
        return date && date.weekday === start.weekday && date.time === start.time && !date.seconds;
      }))) return invalid("recurrence");
      if (recurrence.interval === 2 && !context.calendar) extra.interval ??= 2;
      if (exdates.length) extra.exdates = [...new Set([...(extra.exdates ?? []), ...exdates])];
      return [{ number, course: { ...course, weekday: start.weekday, ...extra } }];
    } catch { return invalid("calendarEvent"); }
  }
  const descText = calendarTextValue(properties.get("DESCRIPTION"));
  const teacher = /(?:教师|Teacher)\s*[：:]\s*([^\r\n;；]+)/i.exec(descText);
  const campus = /(?:校区|Campus)\s*[：:]\s*([^\r\n;；]+)/i.exec(descText);
  if (teacher) course.teacher = teacher[1].trim();
  if (campus) course.campus = campus[1].trim();
  const weeksMatch = /(?:周次|Weeks)\s*[：:]\s*([^\r\n;；]{1,160})/i.exec(descText);
  if (weeksMatch) course.weeks = weeksMatch[1].trim();
  if (recurrence.interval === 2) {
    course.interval = 2;
    course.parity = isoWeekNumber(start.date) % 2 === 1 ? "odd" : "even";
  }
  // ISO week parity can be the inverse of the school's teaching week.
  if (context.calendar && rule) {
    const term = context.calendar.semesters.find(t => t.start <= start.date && start.date <= t.end);
    if (term) {
      const { week } = campusDay(start.date, context.calendar);
      if (recurrence.interval === 2) course.parity = week % 2 ? "odd" : "even";
      // COUNT counts occurrences across BYDAY, not weeks per weekday.
      if (!course.weeks && (recurrence.count || recurrence.until || recurrence.days.length > 1)) {
        const slots = new Map();
        const origin = +parseCalendarDate(start.date);
        const offset = (start.weekday - recurrence.weekStart + 7) % 7;
        let remaining = recurrence.count ?? Infinity;
        for (let i = 0; remaining && i < term.teaching_weeks * 7; i++) {
          const date = new Date(origin + i * 86400000);
          const iso = date.toISOString().slice(0, 10);
          if (iso > term.end || (recurrence.until && iso + start.time > recurrence.until)) break;
          const weekday = date.getUTCDay() || 7;
          if (Math.floor((offset + i) / 7) % recurrence.interval || !recurrence.days.includes(weekday)) continue;
          remaining--;
          const n = week + Math.floor((start.weekday - 1 + i) / 7);
          if (!slots.has(weekday)) slots.set(weekday, []);
          slots.get(weekday).push(n);
        }
        if (!slots.size || (recurrence.count && remaining)) return invalid("recurrence");
        return [...slots].map(([weekday, weeks]) => {
          const meeting = { ...course, weekday, weeks: weeks[0] + "-" + weeks.at(-1) + "周" };
          if (recurrence.interval === 2) meeting.parity = weeks[0] % 2 ? "odd" : "even";
          if (exdates.length) meeting.exdates = exdates;
          return { number, course: meeting };
        });
      }
    }
  }
  if (exdates.length) course.exdates = exdates;
  return recurrence.days.map(weekday => ({ number, course: { ...course, weekday } }));
}

function parseCalendar(text, context) {
  const components = [];
  const events = [];
  let calendar;
  let event;
  let seenCalendar = false;
  for (const line of text.split(/\r\n|[\r\n]/)) {
    if (!line) continue;
    const boundary = /^(BEGIN|END):([A-Z0-9-]+)$/i.exec(line);
    if (boundary) {
      const name = boundary[2].toUpperCase();
      if (boundary[1].toUpperCase() === "BEGIN") {
        if ((components.length === 0) !== (name === "VCALENDAR")) return { error: "calendarStructure" };
        if (name === "VCALENDAR") {
          calendar = {};
          seenCalendar = true;
        } else if (name === "VEVENT") {
          if (components.length !== 1) return { error: "calendarStructure" };
          if (events.length === MAX_IMPORT_ROWS) return { error: "tooManyRows" };
          event = { calendar, number: events.length + 1, properties: new Map(), exdates: [] };
        }
        components.push(name);
      } else {
        if (components.pop() !== name) return { error: "calendarStructure" };
        if (name === "VEVENT") {
          events.push(event);
          event = undefined;
        }
      }
    } else if (components.length === 0) {
      return { error: "calendarStructure" };
    } else if (components.length === 1) {
      const property = calendarProperty(line);
      if (property?.name === "METHOD") {
        if (calendar.method !== undefined) return { error: "calendarStructure" };
        calendar.method = property.value.toUpperCase();
      }
    } else if (event && components.length === 2) {
      const property = calendarProperty(line);
      if (!property) event.error ??= "calendarEvent";
      else if (EVENT_PROPERTIES.has(property.name)) {
        if (property.name === "EXDATE") event.exdates.push(property);
        else if (event.properties.has(property.name)) event.error ??= property.name === "RRULE" ? "recurrence" : "calendarEvent";
        else event.properties.set(property.name, property);
      }
    }
  }
  if (components.length || !seenCalendar) return { error: "calendarStructure" };
  const overriddenIds = new Set();
  for (const { properties } of events) {
    if (properties.has("RECURRENCE-ID") && properties.has("UID")) overriddenIds.add(properties.get("UID").value);
  }
  const rows = [];
  for (const event of events) {
    rows.push(...parseEvent(event, overriddenIds, context));
    if (rows.length > MAX_IMPORT_ROWS) return { error: "tooManyRows" };
  }
  return { rows };
}

export function parseTimetableImport(filename, bytes, context = {}) {
  const format = /\.(csv|ics)$/i.exec(filename)?.[1].toLowerCase();
  if (!format) return { error: "fileType" };
  if (bytes.length > MAX_IMPORT_BYTES) return { error: "fileTooLarge" };
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(format === "ics" ? unfoldCalendar(bytes) : bytes);
  } catch {
    return { error: "fileEncoding" };
  }
  if (!text.trim()) return { error: "emptyImport" };
  const result = format === "csv" ? parseCsv(text, context) : parseCalendar(text, context);
  if (result.error) return result;
  for (const row of result.rows) {
    if (row.course) row.course = canonicalCourse(row.course, context.periods);
  }
  return result.rows.length ? { format, rows: result.rows } : { error: "emptyImport" };
}

export function parseIcsText(rawText, context) {
  const text = String(rawText ?? "");
  if (!text.trim()) return { error: "emptyImport" };
  return parseTimetableImport("pasted.ics", new TextEncoder().encode(text), context);
}

export function previewImportRows(rows, existing) {
  const keys = new Set(existing.map(c => courseDedupeKey(c)));
  const candidates = [];
  const preview = rows.map(row => {
    if (row.error) return { ...row, state: "invalid" };
    const key = courseDedupeKey(row.course);
    if (keys.has(key)) return { ...row, state: "duplicate" };
    keys.add(key);
    const clash = existing.find(course => scheduleOverlaps(course, row.course));
    if (clash) return { ...row, state: "conflict", clash };
    const candidate = { ...row, state: "addable" };
    candidates.push(candidate);
    return candidate;
  });
  // Neither side of an unresolved clash between eligible incoming courses takes precedence.
  for (let left = 0; left < candidates.length; left++) {
    for (let right = left + 1; right < candidates.length; right++) {
      const a = candidates[left];
      const b = candidates[right];
      if (!scheduleOverlaps(a.course, b.course)) continue;
      a.state = b.state = "conflict";
      a.incomingClash ??= { number: b.number, name: b.course.name };
      b.incomingClash ??= { number: a.number, name: a.course.name };
    }
  }
  return preview;
}
