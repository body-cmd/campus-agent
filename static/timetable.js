import { periodTimes, gdutPasteText, gdutSlot, gdutWarnings } from './timetable-gdut.js';
import { calendarText, calendarTimestamp, downloadFile, localDateISO, parseCalendarDate, serializeCalendar } from "./calendar.js";
import { formatDateInput, language, normalizeTimeInput, parseDateInput, translate } from "./i18n.js";
import { timetableCopy } from "./timetable-copy.js";
import { undoCopy } from "./planner-copy.js";
import { deletionUndo, checkSnapshot } from "./planner-store.js";
import {
  CALENDAR_DAYS, MAX_IMPORT_BYTES, MAX_IMPORT_ROWS, isTime, isWeekday,
  parseIcsText, parseTimetableImport, previewImportRows, scheduleOverlaps,
} from "./timetable-import.js";
import { courseDedupeKey, isDuplicateCourse, parseScheduleViaChat } from "./timetable-chat-parse.js";
import { mountMonthCalendar } from "./month-calendar.js";

const weekdayFormat = new Intl.DateTimeFormat(language, { weekday: "long", timeZone: "UTC" });
const WEEKDAYS = CALENDAR_DAYS.map((_, index) => weekdayFormat.format(Date.UTC(2024, 0, index + 1)));
const IMPORT_LIMITS = { size: MAX_IMPORT_BYTES / 1024, rows: MAX_IMPORT_ROWS };
const copy = (key, variables) => translate(timetableCopy, key, variables);
const DAY_MS = 86_400_000;
const LAST_CALENDAR_DAY = Date.UTC(9999, 11, 31);
let idSequence = 0;

function newCourseId() {
  return globalThis.crypto?.randomUUID?.()
    ?? `${Date.now().toString(36)}-${++idSequence}-${Math.random().toString(36).slice(2)}`;
}

function bySchedule(a, b) {
  return a.weekday - b.weekday || a.start.localeCompare(b.start) || a.end.localeCompare(b.end);
}

function slotLabel({ weekday, start, end }) {
  return `${WEEKDAYS[weekday - 1]} · ${start}–${end}`;
}

const MAX_WEEK = 52;

function weeksCopy() {
  if (language.startsWith("zh")) {
    return {
      label: "周次（选填）",
      placeholder: "如 1-16、1-16单 或 1,3,5",
      invalid: "周次格式无效，请输入如 1-16、1-16单 或 1,3,5（1–52 周）。",
      manualPrivacy: "仅手动录入并保存在浏览器 localStorage，不索要教务系统密码或 Cookie。",
      descPrefix: "周次：",
    };
  }
  return {
    label: "Weeks (optional)",
    placeholder: "e.g. 1-16, 1-16 odd, or 1,3,5",
    invalid: "Enter valid weeks (1–52), e.g. 1-16, 1-16 odd, or 1,3,5.",
    manualPrivacy: "Manual localStorage entry only — never asks for university portal passwords or cookies.",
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
    const rangeMatch = /^(\d+)\s*[-–~至到]\s*(\d+)$/.exec(seg);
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
    label = zh ? `${text.replace(/[–~至到]/g, "-")}周（${suffix}）` : `${text.replace(/[–~至到]/g, "-")}${suffix}`;
  } else {
    label = zh ? `${text.replace(/[，、]/g, ",").replace(/[–~至到]/g, "-")}周` : `W${text.replace(/[，、]/g, ",").replace(/[–~至到]/g, "-")}`;
  }

  return { weeks, step, parity, label };
}

export function activeWeeks(course, limit) {
  const parsed = parseCourseWeeks(course.weeks);
  const parity = parsed?.parity ?? course.parity;
  const weeks = parsed?.weeks ?? Array.from({ length: limit }, (_, i) => i + 1);
  return weeks.filter(w => parity === "odd" ? w % 2 : parity === "even" ? !(w % 2) : true);
}

function sameSlot(a, b) {
  return a.weekday === b.weekday && a.start === b.start && a.end === b.end
    && (a.location ?? "") === (b.location ?? "")
    && String(activeWeeks(a, MAX_WEEK)) === String(activeWeeks(b, MAX_WEEK))
    && JSON.stringify(a.exdates ?? []) === JSON.stringify(b.exdates ?? []);
}

// Consume exact matches first, so repeated meetings of one course keep their IDs.
export function timetableDiff(saved, incoming) {
  const remaining = [...saved];
  const changes = [];
  const unmatched = incoming.filter(course => {
    const i = remaining.findIndex(old => old.name === course.name && sameSlot(old, course));
    if (i < 0) return true;
    remaining.splice(i, 1);
    return false;
  });
  for (const after of unmatched) {
    const index = remaining.findIndex(old => old.name === after.name);
    if (index < 0) changes.push({ type: "add", after });
    else changes.push({ type: "change", before: remaining.splice(index, 1)[0], after });
  }
  return changes.concat(remaining.map(before => ({ type: "remove", before })));
}

export function applyTimetableDiff(saved, changes) {
  const edits = new Map(changes.filter(c => c.before).map(c => [c.before.id, c]));
  const next = [];
  for (const old of saved) {
    const edit = edits.get(old.id);
    if (!edit) next.push(old);
    else if (edit.type === "change") {
      const { weeks, parity, interval, exdates, location, ...rest } = old;
      next.push({ ...rest, ...edit.after, id: old.id });
    }
  }
  for (const c of changes) {
    if (c.type === "add") next.push({ ...c.after, id: newCourseId() });
  }
  return next;
}

export function gdutCalendarFile(entries, term, periods) {
  const courses = entries.map(course => {
    const first = periods.find(p => p.start === course.start);
    const last = periods.find(p => p.end === course.end);
    const times = first && last && periodTimes(periods, first.n, last.n);
    const weeks = activeWeeks(course, term.teaching_weeks).filter(w => {
      const date = new Date(+parseCalendarDate(term.start) + ((w - 1) * 7 + course.weekday - 1) * DAY_MS);
      const iso = date.toISOString().slice(0, 10);
      return iso <= term.end && !course.exdates?.includes(iso);
    });
    if (!weeks.length) throw new Error(copy("dateRange"));
    return { ...course, ...times, weeks: weeks.join(",") };
  });
  return calendarFile(courses, term.start, term.teaching_weeks);
}

export function calendarFile(entries, startDate, weeks) {
  const date = parseCalendarDate(startDate);
  if (!date) throw new Error(copy("rangeDate"));
  if (!Number.isSafeInteger(weeks) || weeks < 1) throw new Error(copy("weeksError"));

  const timestamp = calendarTimestamp();
  const wkText = weeksCopy();
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Campus Agent//Weekly Timetable//ZH", "CALSCALE:GREGORIAN"];
  for (const course of entries) {
    if (!isWeekday(course.weekday) || !isTime(course.start) || !isTime(course.end) || course.start >= course.end) {
      throw new Error(copy("invalidSchedule"));
    }
    const daysAhead = (course.weekday % 7 - date.getUTCDay() + 7) % 7;
    const baseFirst = date.getTime() + daysAhead * DAY_MS;
    const parsedWeeks = parseCourseWeeks(course.weeks);
    const first = parsedWeeks ? baseFirst + (parsedWeeks.weeks[0] - 1) * 7 * DAY_MS : baseFirst;
    const last = parsedWeeks
      ? baseFirst + (parsedWeeks.weeks[parsedWeeks.weeks.length - 1] - 1) * 7 * DAY_MS
      : baseFirst + (weeks - 1) * 7 * DAY_MS;
    if (last > LAST_CALENDAR_DAY) {
      throw new Error(copy("dateRange"));
    }
    const day = new Date(first).toISOString().slice(0, 10).replace(/-/g, "");
    const startCompact = course.start.replace(":", "");
    const endCompact = course.end.replace(":", "");
    // Encode every non-token UTF-16 unit so restored IDs remain stable and cannot add properties.
    const id = course.id.replace(/[^a-zA-Z0-9-]/g, char => `%${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
    const byDay = CALENDAR_DAYS[course.weekday - 1];
    lines.push(
      "BEGIN:VEVENT",
      `UID:${id}@timetable.campus-agent.local`,
      `DTSTAMP:${timestamp}`,
      `DTSTART:${day}T${startCompact}00`,
      `DTEND:${day}T${endCompact}00`,
    );
    if (!parsedWeeks) {
      lines.push(`RRULE:FREQ=WEEKLY;COUNT=${weeks};BYDAY=${byDay}`);
    } else if (parsedWeeks.weeks.length === 1) {
      // Single week occurrence: DTSTART/DTEND already pin the exact date.
    } else if (parsedWeeks.step === 1) {
      lines.push(`RRULE:FREQ=WEEKLY;COUNT=${parsedWeeks.weeks.length};BYDAY=${byDay}`);
    } else if (parsedWeeks.step === 2) {
      lines.push(`RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=${parsedWeeks.weeks.length};BYDAY=${byDay}`);
    } else {
      const rdates = parsedWeeks.weeks.slice(1).map(w => {
        const dStr = new Date(baseFirst + (w - 1) * 7 * DAY_MS).toISOString().slice(0, 10).replace(/-/g, "");
        return `${dStr}T${startCompact}00`;
      });
      lines.push(`RDATE;VALUE=DATE-TIME:${rdates.join(",")}`);
    }
    lines.push(`SUMMARY:${calendarText(course.name)}`);
    if (course.location) lines.push(`LOCATION:${calendarText(course.location)}`);
    if (parsedWeeks) lines.push(`DESCRIPTION:${calendarText(wkText.descPrefix + parsedWeeks.label)}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return serializeCalendar(lines);
}

function showStatus(node, message, isError = false) {
  node.toggleAttribute("data-error", isError);
  node.textContent = message;
}

function minutesOf(hhmm) {
  return Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
}

function parityBadge(parity) {
  if (parity === "odd") return language.startsWith("zh") ? "单" : "Odd";
  if (parity === "even") return language.startsWith("zh") ? "双" : "Even";
  return "";
}

let gdutPromise;
export function gdutContext() {
  return gdutPromise ??= loadGdutContext().catch(() => {
    gdutPromise = undefined;
    return null;
  });
}

async function loadGdutContext() {
  const load = async file => {
    const res = await fetch('/static/data/' + file + '.json');
    if (!res.ok) throw new Error(file);
    return res.json();
  };
  const [times, calendar] = await Promise.all([load('gdut-class-times'), load('gdut-calendar-2026-2027')]);
  return { periods: times.variants.find(v => v.id === 'standard').periods, times, calendar, parseWeeks: parseCourseWeeks };
}

function mountTimetableParse(root, store, persist, getEntries, compare) {
  const zh = language.startsWith("zh");
  const txt = zh ? {
    heading: "粘贴课表智能解析",
    privacy: "仅解析本次粘贴的文本，不索要教务密码或 Cookie，不写入服务端；预览确认后才保存到浏览器本地。",
    preset: "上课时间预设",
    placeholder: "例如：\n周一 08:30-10:05 物理实验（单周） @实验楼301\n周二 第1-2节 计算机网络 @理教201\n周三 19:00-21:35 软件工程 @教二101",
    inputLabel: "粘贴课表文本",
    parseBtn: "解析预览",
    parseChatBtn: "用 /chat 模型解析",
    confirmBtn: "添加选中课程",
    cancelBtn: "取消预览",
    emptyText: "请先粘贴课表文本。",
    parsing: "正在解析…",
    error: "解析服务暂不可用，请稍后重试。",
    summary: "解析方式：{mode} · 候选 {c} 条 · 警告 {w} 条（未写入服务端）",
    modeLlm: "模型解析",
    modeRules: "规则解析",
    dupBadge: "重复课程（已跳过）",
    editName: "课程名",
    editWeekday: "星期",
    editStart: "开始",
    editEnd: "结束",
    editLocation: "地点",
    editWeeks: "周次",
    skippedDup: "（已跳过 {d} 门重复课程）",
    invalidRow: "第 {n} 项修改后的时间或周次无效，请检查后再添加。",
    verified: "已核实",
    unverified: "未核实",
    source: "作息来源 ↗",
    added: "已添加 {n} 门课程到当前浏览器。",
    noSelection: "请先勾选至少一门课程。",
    autoNone: "不指定学校预设（直接识别 HH:MM）",
  } : {
    heading: "Paste & parse schedule",
    privacy: "Only the pasted text is parsed. No passwords or cookies are requested and nothing is saved on the server; save to localStorage only after preview confirmation.",
    preset: "Bell-schedule preset",
    placeholder: "Example:\nMon 08:30-10:05 Physics Lab (odd) @Lab 301\nTue 19:00-21:35 Software Engineering @Room 101",
    inputLabel: "Schedule text",
    parseBtn: "Parse preview",
    parseChatBtn: "Parse via /chat LLM",
    confirmBtn: "Add selected",
    cancelBtn: "Cancel preview",
    emptyText: "Paste schedule text first.",
    parsing: "Parsing…",
    error: "Parsing service is unavailable. Please try again later.",
    summary: "Mode: {mode} · {c} candidate(s) · {w} warning(s) (not persisted server-side)",
    modeLlm: "LLM",
    modeRules: "Rules",
    dupBadge: "Duplicate (skipped)",
    editName: "Course",
    editWeekday: "Day",
    editStart: "Start",
    editEnd: "End",
    editLocation: "Location",
    editWeeks: "Weeks",
    skippedDup: " ({d} duplicate skipped)",
    invalidRow: "Row {n} has invalid time or weeks. Please fix before adding.",
    verified: "Verified",
    unverified: "Unverified",
    source: "Bell source ↗",
    added: "Added {n} course(s) to this browser.",
    noSelection: "Select at least one course first.",
    autoNone: "No preset (use explicit HH:MM)",
  };

  root.innerHTML = `
    <h3 id="timetable-parse-heading">${txt.heading}</h3>
    <p class="section-note">${txt.privacy}</p>
    <form class="planner-form tt-parse-form" data-timetable-parse novalidate>
      <label class="field">${txt.preset}
        <select name="preset"></select>
      </label>
      <div class="field tt-preset-meta"><span class="section-note" data-preset-note></span><a data-preset-source target="_blank" rel="noopener" hidden>${txt.source}</a></div>
      <label class="field tt-parse-text">${txt.inputLabel}
        <textarea name="text" rows="4" placeholder="${txt.placeholder}"></textarea>
      </label>
      <div class="toolbar">
        <button type="submit" data-action="parse-preview">${txt.parseBtn}</button>
        <button type="button" class="secondary" data-action="parse-chat-preview">${txt.parseChatBtn}</button>
      </div>
    </form>
    <p class="status" data-parse-status role="status"></p>
    <section data-parse-preview hidden>
      <p class="section-note" data-parse-summary></p>
      <ul class="tt-parse-warnings" data-parse-warnings></ul>
      <ul class="item-list" data-parse-list role="list"></ul>
      <div class="toolbar">
        <button type="button" data-action="parse-confirm">${txt.confirmBtn}</button>
        <button type="button" class="secondary" data-action="parse-cancel">${txt.cancelBtn}</button>
      </div>
    </section>`;

  const doc = root.ownerDocument;
  const form = root.querySelector("[data-timetable-parse]");
  const presetSelect = form.elements.namedItem("preset");
  const presetNote = form.querySelector("[data-preset-note]");
  const presetSource = form.querySelector("[data-preset-source]");
  const textField = form.elements.namedItem("text");
  const status = root.querySelector("[data-parse-status]");
  const panel = root.querySelector("[data-parse-preview]");
  const summary = root.querySelector("[data-parse-summary]");
  const warningList = root.querySelector("[data-parse-warnings]");
  const list = root.querySelector("[data-parse-list]");
  const chatBtn = root.querySelector('[data-action="parse-chat-preview"]');
  const confirm = root.querySelector('[data-action="parse-confirm"]');
  const cancel = root.querySelector('[data-action="parse-cancel"]');
  const compareButton = doc.createElement("button");
  compareButton.type = "button";
  compareButton.className = "secondary";
  compareButton.textContent = zh ? "按完整课表对比全部行" : "Compare all rows as a full timetable";
  compareButton.hidden = true;
  confirm.before(compareButton);
  let presets = {};
  let gdut;
  let candidates = [];

  function updatePresetMeta() {
    const entry = presets[presetSelect.value];
    if (!entry) {
      presetNote.textContent = "";
      presetSource.hidden = true;
      return;
    }
    presetNote.textContent = `${entry.verified ? txt.verified : txt.unverified} · ${entry.note}`;
    presetSource.hidden = !entry.source;
    if (entry.source) presetSource.href = entry.source;
  }

  presetSelect.append(new Option(txt.autoNone, ""));
  fetch("/static/data/bell-schedules.json")
    .then(r => (r.ok ? r.json() : {}))
    .then(async data => {
      gdut = await gdutContext();
      if (gdut && data.gdut) {
        Object.assign(data.gdut, { verified: true, source: gdut.times.source_url, note: gdut.times.source_desc });
      }
      presets = data;
      for (const [code, entry] of Object.entries(data)) {
        const tag = entry.verified ? txt.verified : txt.unverified;
        presetSelect.append(new Option(`${entry.name}（${tag}）`, code));
      }
      const querySchool = new URLSearchParams(location.search).get("school") ?? "";
      if (querySchool && data[querySchool]) presetSelect.value = querySchool;
      updatePresetMeta();
    })
    .catch(() => {});
  presetSelect.addEventListener("change", updatePresetMeta);

  function hide() {
    candidates = [];
    panel.hidden = true;
    warningList.replaceChildren();
    list.replaceChildren();
  }

  function updateConfirm() {
    confirm.disabled = !list.querySelector('input[type="checkbox"]:checked:not(:disabled)');
  }

  function renderParsedPreview(data) {
    candidates = data.candidates ?? [];
    const warnings = data.warnings ?? [];
    const existing = getEntries();
    compareButton.hidden = !compare || !existing.length || !candidates.length ||
      warnings.some(w => w.line || w.code === "truncated");
    const rows = previewImportRows(candidates.map((course, i) => ({ number: i + 1, course })), existing);
    let dupCount = 0;

    summary.textContent = txt.summary
      .replace("{mode}", data.mode === "llm" ? txt.modeLlm : txt.modeRules)
      .replace("{c}", String(candidates.length))
      .replace("{w}", String(warnings.length));
    warningList.replaceChildren(...warnings.map(w => {
      const li = doc.createElement("li");
      li.textContent = (w.line ? (zh ? `第 ${w.line} 行：` : `Line ${w.line}: `) : "") + w.message;
      return li;
    }));
    list.replaceChildren(...candidates.map((course, index) => {
      const dup = rows[index].state === "duplicate" || isDuplicateCourse(existing, course);
      if (dup) dupCount += 1;
      const li = doc.createElement("li");
      li.className = "item tt-parse-row";
      li.dataset.parseIndex = String(index);
      li.dataset.parseState = dup ? "duplicate" : rows[index].state;

      const label = doc.createElement("label");
      label.className = "import-choice";
      const box = doc.createElement("input");
      box.type = "checkbox";
      box.value = String(index);
      box.disabled = dup;
      box.checked = !box.disabled && rows[index].state !== "conflict" && !warnings.some(w => w.code === "conflict" && w.indices?.includes(index));
      const name = doc.createElement("strong");
      name.textContent = course.name;
      label.append(box, name);
      const pTag = parityBadge(course.parity);
      if (pTag) {
        const badge = doc.createElement("span");
        badge.className = "tt-parity";
        badge.textContent = pTag;
        label.append(" ", badge);
      }
      if (dup) {
        const dBadge = doc.createElement("span");
        dBadge.className = "tt-dup-badge";
        dBadge.textContent = txt.dupBadge;
        label.append(" ", dBadge);
      }
      li.append(label);
      if (gdut && presetSelect.value === "gdut") {
        const slot = doc.createElement("small");
        slot.textContent = gdutSlot(course, gdut.periods);
        li.append(slot);
      }

      if (dup) {
        const detail = doc.createElement("div");
        detail.className = "section-note";
        detail.textContent = [slotLabel(course), course.location, course.weeks].filter(Boolean).join(" · ");
        li.append(detail);
      } else {
        const grid = doc.createElement("div");
        grid.className = "tt-parse-edit-grid";

        const makeInput = (field, labelText, value, type = "text") => {
          const wrap = doc.createElement("label");
          wrap.className = "tt-parse-field";
          wrap.textContent = labelText;
          const input = doc.createElement("input");
          input.type = type;
          input.dataset.editField = field;
          input.value = value ?? "";
          wrap.append(input);
          return wrap;
        };

        const dayWrap = doc.createElement("label");
        dayWrap.className = "tt-parse-field";
        dayWrap.textContent = txt.editWeekday;
        const daySel = doc.createElement("select");
        daySel.dataset.editField = "weekday";
        WEEKDAYS.forEach((wdLabel, i) => daySel.append(new Option(wdLabel, String(i + 1))));
        daySel.value = String(course.weekday);
        dayWrap.append(daySel);

        grid.append(
          makeInput("name", txt.editName, course.name),
          dayWrap,
          makeInput("start", txt.editStart, course.start),
          makeInput("end", txt.editEnd, course.end),
          makeInput("location", txt.editLocation, course.location ?? ""),
          makeInput("weeks", txt.editWeeks, course.weeks ?? ""),
        );
        li.append(grid);
      }
      return li;
    }));
    if (dupCount > 0) {
      summary.textContent += txt.skippedDup.replace("{d}", String(dupCount));
    }
    panel.hidden = false;
    updateConfirm();
    showStatus(status, "");
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const raw = textField.value.trim();
    hide();
    if (!raw) {
      showStatus(status, txt.emptyText, true);
      textField.focus();
      return;
    }
    showStatus(status, txt.parsing);
    const existing = getEntries().map(c => ({
      name: c.name, weekday: c.weekday, start: c.start, end: c.end,
      parity: c.parity === "odd" || c.parity === "even" ? c.parity : "all",
    }));
    try {
      const school = presetSelect.value;
      const response = await fetch("/planner/parse-schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: school === "gdut" && gdut ? gdutPasteText(raw, gdut.periods) : raw,
          school: school || null,
          existing,
          language,
        }),
      });
      if (response.status === 429) {
        showStatus(status, zh ? "解析请求太频繁，请稍后再试。" : "Too many parse requests. Please wait.", true);
        return;
      }
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();
      if (gdut && school === "gdut") {
        data.warnings = gdutWarnings(data.warnings, gdut.periods, zh);
      }
      renderParsedPreview(data);
    } catch {
      showStatus(status, txt.error, true);
    }
  });

  chatBtn.addEventListener("click", async () => {
    const raw = textField.value.trim();
    hide();
    if (!raw) {
      showStatus(status, txt.emptyText, true);
      textField.focus();
      return;
    }
    showStatus(status, txt.parsing);
    chatBtn.disabled = true;
    try {
      const result = await parseScheduleViaChat(raw, {
        school: presetSelect.value || null,
        language,
      });
      if (!result.ok) {
        showStatus(status, result.error || txt.error, true);
        return;
      }
      renderParsedPreview(result);
    } catch (error) {
      showStatus(status, error?.message || txt.error, true);
    } finally {
      chatBtn.disabled = false;
    }
  });

  list.addEventListener("change", updateConfirm);
  cancel.addEventListener("click", () => {
    hide();
    showStatus(status, "");
    textField.focus();
  });
  compareButton.onclick = () => collect(true);
  confirm.onclick = () => collect(false);
  function collect(comparing) {
    const checkedBoxes = Array.from(list.querySelectorAll(comparing ? 'input[type="checkbox"]' : 'input[type="checkbox"]:checked:not(:disabled)'));
    if (!checkedBoxes.length) {
      showStatus(status, txt.noSelection, true);
      return;
    }
    const saved = store.read();
    const seenKeys = new Set(saved.map(courseDedupeKey));
    const additions = [];
    let skipped = 0;

    for (const box of checkedBoxes) {
      const idx = Number(box.value);
      const base = candidates[idx];
      if (!base) continue;
      const li = box.closest("[data-parse-index]");
      const readField = field => li?.querySelector(`[data-edit-field="${field}"]`)?.value;
      const name = String(readField("name") ?? base.name).trim();
      const weekday = Number(readField("weekday") ?? base.weekday);
      const start = normalizeTimeInput(readField("start") ?? base.start);
      const end = normalizeTimeInput(readField("end") ?? base.end);
      const location = String(readField("location") ?? base.location ?? "").trim();
      const rawWeeks = String(readField("weeks") ?? base.weeks ?? "").trim();

      if (!name || !isWeekday(weekday) || !isTime(start) || !isTime(end) || start >= end) {
        showStatus(status, txt.invalidRow.replace("{n}", String(idx + 1)), true);
        return;
      }
      let parsedWeeks = null;
      if (rawWeeks) {
        try {
          parsedWeeks = parseCourseWeeks(rawWeeks);
        } catch {
          showStatus(status, txt.invalidRow.replace("{n}", String(idx + 1)), true);
          return;
        }
      }
      const row = { id: newCourseId(), name, weekday, start, end, location };
      if (parsedWeeks) row.weeks = parsedWeeks.label;
      const parity = parsedWeeks?.parity ?? base.parity;
      if (parity === "odd" || parity === "even") row.parity = parity;
      const key = courseDedupeKey(row);
      if (!comparing && seenKeys.has(key)) {
        skipped += 1;
        continue;
      }
      seenKeys.add(key);
      additions.push(row);
    }

    if (!additions.length) {
      showStatus(status, txt.skippedDup.replace("{d}", String(skipped)).trim() || txt.noSelection, true);
      return;
    }
    if (comparing) {
      compare(additions);
      hide();
      return;
    }
    if (!persist(saved.concat(additions), status)) return;
    hide();
    textField.value = "";
    const msg = txt.added.replace("{n}", String(additions.length))
      + (skipped > 0 ? txt.skippedDup.replace("{d}", String(skipped)) : "");
    showStatus(status, msg);
  }
}

function mountTimetableImport(root, store, persist) {
  const isGdut = new URLSearchParams(location.search).get('school') === 'gdut';
  const context = isGdut ? gdutContext() : Promise.resolve({});
  let periods = [];
  const zh = language.startsWith("zh");
  const pasteTxt = zh ? {
    label: "或直接粘贴 ICS 文本",
    placeholder: "BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nSUMMARY:高等数学\nDTSTART:20260921T083000\nDTEND:20260921T100500\nRRULE:FREQ=WEEKLY;COUNT=10;BYDAY=MO\nLOCATION:教一201\nDESCRIPTION:周次：3-12周\nEND:VEVENT\nEND:VCALENDAR",
    btn: "预览粘贴的 ICS",
    privacy: "仅在浏览器本地解析用户提供的 .ics 文件或文本，不索要教务系统密码或 Cookie。",
    emptyPaste: "请先粘贴 ICS 文本。",
  } : {
    label: "Or paste ICS text directly",
    placeholder: "BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nSUMMARY:Calculus\nDTSTART:20260921T083000\nDTEND:20260921T100500\nRRULE:FREQ=WEEKLY;COUNT=10;BYDAY=MO\nLOCATION:Room 201\nDESCRIPTION:Weeks: 3-12\nEND:VEVENT\nEND:VCALENDAR",
    btn: "Preview pasted ICS",
    privacy: "Parsed locally in your browser only — never asks for university portal passwords or cookies.",
    emptyPaste: "Paste ICS text first.",
  };
  root.innerHTML = `
    <h3 id="timetable-import-heading">${copy("importHeading")}</h3>
    <p class="section-note">${pasteTxt.privacy}</p>
    <details class="timetable-import-help"><summary>${copy("importNote", IMPORT_LIMITS)}</summary><p class="section-note" id="timetable-import-note">${copy("importNote", IMPORT_LIMITS)}</p></details>
    <form class="planner-form" data-timetable-import aria-describedby="timetable-import-note" novalidate>
      <div class="field import-file">
        <label for="timetable-import-file">${copy("importFile")}</label>
        <div class="planner-file-control">
          <button type="button" class="secondary" data-action="choose-file">${copy("chooseFile")}</button>
          <span data-file-name>${copy("noFileChosen")}</span>
        </div>
        <input id="timetable-import-file" name="file" type="file" accept=".csv,.ics,text/csv,text/calendar" required hidden tabindex="-1" aria-hidden="true">
      </div>
      <div class="toolbar">
        <button type="submit" data-action="import-preview">${copy("previewAction")}</button>
        <button type="button" class="secondary" data-action="csv-template">${copy("downloadCsv")}</button>
      </div>
    </form>
    <form class="planner-form" data-timetable-ics-paste novalidate>
      <label class="field">${pasteTxt.label}
        <textarea name="icsText" rows="5" placeholder="${pasteTxt.placeholder}"></textarea>
      </label>
      <div class="toolbar">
        <button type="submit" class="secondary" data-action="paste-ics-preview">${pasteTxt.btn}</button>
      </div>
    </form>
    <p class="status" data-timetable-import-status role="status"></p>
    <section data-timetable-import-preview aria-labelledby="timetable-preview-heading" hidden>
      <h4 id="timetable-preview-heading" tabindex="-1">${copy("previewHeading")}</h4>
      <p class="section-note" data-import-ics-policy hidden>${isGdut && zh ? "广工按校历换算教学单双周。按 COUNT 或 UNTIL 推算重复周次，保留文件中的本地时间。" : copy("icsPolicy")}</p>
      <p class="section-note" data-import-summary></p>
      <ul class="item-list" data-import-list role="list"></ul>
      <div class="toolbar">
        <button type="button" data-action="confirm-import">${copy("confirmImport")}</button>
        <button type="button" class="secondary" data-action="cancel-import">${copy("cancelImport")}</button>
      </div>
    </section>`;

  const doc = root.ownerDocument;
  const form = root.querySelector("[data-timetable-import]");
  const pasteForm = root.querySelector("[data-timetable-ics-paste]");
  const pasteField = pasteForm.elements.namedItem("icsText");
  const fileField = form.elements.namedItem("file");
  const chooseFile = form.querySelector('[data-action="choose-file"]');
  const fileName = form.querySelector("[data-file-name]");
  const downloadTemplate = form.querySelector('[data-action="csv-template"]');
  const status = root.querySelector("[data-timetable-import-status]");
  const panel = root.querySelector("[data-timetable-import-preview]");
  const heading = panel.querySelector("#timetable-preview-heading");
  const policy = panel.querySelector("[data-import-ics-policy]");
  const summary = panel.querySelector("[data-import-summary]");
  const list = panel.querySelector("[data-import-list]");
  const confirm = panel.querySelector('[data-action="confirm-import"]');
  const cancel = panel.querySelector('[data-action="cancel-import"]');
  let preview;
  let request = 0;

  function reportError(key) {
    showStatus(status, copy(key, IMPORT_LIMITS), true);
  }

  function readSaved() {
    try {
      const entries = store.read();
      return { entries, revision: JSON.stringify(entries) };
    } catch {
      reportError("readStorage");
      return null;
    }
  }

  function hidePreview() {
    preview = undefined;
    panel.hidden = true;
    list.replaceChildren();
  }

  function updateConfirm() {
    confirm.disabled = !list.querySelector("input:checked");
  }

  const append = doc.createElement("button");
  append.type = "button";
  append.className = "secondary";
  append.textContent = zh ? "改为仅追加" : "Append only";
  append.hidden = true;
  confirm.before(append);
  append.onclick = () => renderPreview(preview.result, readSaved(), undefined, true);

  function renderDiff(result, saved) {
    const changes = timetableDiff(saved.entries, result.rows.map(r => r.course));
    preview = { result, revision: saved.revision, changes };
    const labels = zh ? { add: "新增", change: "变更", remove: "删除" }
      : { add: "Add", change: "Change", remove: "Delete" };
    const describe = c => [slotLabel(c), gdutSlot(c, periods), c.location, c.weeks || (zh ? "全学期" : "Whole term"),
      /[单双]|odd|even/i.test(c.weeks ?? "") ? "" : parityBadge(c.parity)].filter(Boolean).join(" · ");
    heading.textContent = zh ? "课表差异预览" : "Timetable changes";
    summary.textContent = changes.length ? Object.entries(labels).map(([key, label]) =>
      label + " " + changes.filter(c => c.type === key).length).join(" · ")
      + (zh ? "。确认后将应用全部差异，包括删除。" : ". Confirmation applies all changes including deletions.")
      : (zh ? "课表一致，无差异。" : "No changes.");
    list.replaceChildren(...changes.map(({ type, before, after }) => {
      const item = doc.createElement("li");
      item.className = "item";
      item.dataset.diff = type;
      const body = doc.createElement("div");
      const name = doc.createElement("strong");
      name.textContent = labels[type] + " · " + (after ?? before).name;
      body.append(name);
      for (const c of [before, after].filter(Boolean)) {
        const line = doc.createElement("div");
        line.className = "section-note";
        line.textContent = (c === before ? (zh ? "原　" : "Before · ") : (zh ? "新　" : "After · ")) + describe(c);
        body.append(line);
      }
      item.append(body);
      return item;
    }));
    policy.hidden = true;
    confirm.disabled = !changes.length;
    confirm.textContent = zh ? "确认应用差异" : "Apply changes";
    append.hidden = !changes.length;
    panel.hidden = false;
    heading.focus();
  }

  function renderPreview(result, saved, selected, appendOnly = false) {
    if (!saved) return;
    if (isGdut && !appendOnly && saved.entries.length && result.rows.length &&
        previewImportRows(result.rows, []).every(r => r.state === "addable")) {
      try { return renderDiff(result, saved); }
      catch { hidePreview(); return reportError("weeksError"); }
    }
    heading.textContent = copy("previewHeading");
    confirm.textContent = copy("confirmImport");
    append.hidden = true;
    const rows = previewImportRows(result.rows, saved.entries);
    preview = { result, revision: saved.revision, rows };
    const isCalendar = result.format === "ics";
    const sourceLabel = number => copy(isCalendar ? "calendarRow" : "csvRow", { number });
    const counts = { addable: 0, invalid: 0, duplicate: 0, conflict: 0 };
    const items = doc.createDocumentFragment();
    rows.forEach((row, index) => {
      counts[row.state]++;
      const item = doc.createElement("li");
      item.className = "item";
      item.dataset.importRow = row.number;
      item.dataset.importState = row.state;
      const details = doc.createElement("div");
      const source = sourceLabel(row.number);
      const name = doc.createElement("strong");
      name.textContent = row.course?.name || row.name || source;
      if (row.state === "addable") {
        const choice = doc.createElement("label");
        choice.className = "import-choice";
        const checkbox = doc.createElement("input");
        checkbox.type = "checkbox";
        checkbox.value = index;
        checkbox.checked = selected ? selected.has(index) : true;
        checkbox.setAttribute("aria-describedby", `timetable-import-slot-${index}`);
        choice.append(checkbox, name);
        details.append(choice);
      } else {
        details.append(name);
      }
      if (row.course || row.name) {
        const description = doc.createElement("div");
        description.className = "section-note";
        description.id = `timetable-import-slot-${index}`;
        description.textContent = row.course
          ? [source, slotLabel(row.course), gdutSlot(row.course, periods), row.course.location, row.course.weeks, /[单双]|odd|even/i.test(row.course.weeks ?? "") ? "" : parityBadge(row.course.parity)].filter(Boolean).join(" · ") : source;
        details.append(description);
      }
      const note = doc.createElement("div");
      note.className = "section-note";
      if (row.error) note.textContent = copy("skipped", { reason: copy(row.error) });
      else if (row.clash) note.textContent = copy("storedClash", row.clash);
      else if (row.incomingClash) {
        note.textContent = copy("incomingClash", { name: row.incomingClash.name, source: sourceLabel(row.incomingClash.number) });
      } else note.textContent = copy(row.state);
      details.append(note);
      item.append(details);
      items.append(item);
    });
    list.replaceChildren(items);
    summary.textContent = copy("summary", counts);
    policy.hidden = !isCalendar;
    panel.hidden = false;
    updateConfirm();
    heading.focus();
  }

  chooseFile.addEventListener("click", () => fileField.click());
  fileField.addEventListener("change", () => {
    request++;
    hidePreview();
    showStatus(status, "");
    fileName.textContent = fileField.files[0]?.name || copy("noFileChosen");
  });
  form.addEventListener("reset", () => {
    queueMicrotask(() => { fileName.textContent = copy("noFileChosen"); });
  });

  downloadTemplate.addEventListener("click", () => {
    const quoted = key => `"${copy(key).replaceAll('"', '""')}"`;
    const content = `\ufeffname,weekday,start,end,location\r\n${quoted("templateName")},1,09:00,10:30,${quoted("templateLocation")}\r\n`;
    downloadFile("campus-timetable-template.csv", content, "text/csv;charset=utf-8");
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const attempt = ++request;
    hidePreview();
    showStatus(status, "");
    const file = fileField.files[0];
    if (!file) {
      reportError("fileRequired");
      chooseFile.focus();
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      reportError("fileTooLarge");
      return;
    }
    let bytes;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch {
      if (attempt === request) reportError("fileRead");
      return;
    }
    if (attempt !== request || !root.isConnected) return;
    const options = await context;
    if (attempt !== request || !root.isConnected) return;
    if (!options) return reportError("fileRead");
    periods = options.periods ?? [];
    const result = parseTimetableImport(file.name, bytes, options);
    if (result.error) {
      reportError(result.error);
      return;
    }
    const saved = readSaved();
    if (saved) renderPreview(result, saved);
  });

  list.addEventListener("change", updateConfirm);
  pasteForm.addEventListener("submit", async event => {
    event.preventDefault();
    const attempt = ++request;
    hidePreview();
    showStatus(status, "");
    const raw = pasteField.value;
    if (!raw.trim()) {
      showStatus(status, pasteTxt.emptyPaste, true);
      pasteField.focus();
      return;
    }
    const options = await context;
    if (attempt !== request || !root.isConnected) return;
    if (!options) return reportError("fileRead");
    periods = options.periods ?? [];
    const result = parseIcsText(raw, options);
    if (result.error) {
      reportError(result.error);
      return;
    }
    const saved = readSaved();
    if (!saved) return;
    renderPreview(result, saved);
  });

  cancel.addEventListener("click", () => {
    hidePreview();
    form.reset();
    showStatus(status, "");
    chooseFile.focus();
  });
  confirm.addEventListener("click", () => {
    const selected = new Set(Array.from(list.querySelectorAll("input:checked"), checkbox => Number(checkbox.value)));
    if (!preview || (!preview.changes && !selected.size)) return;
    const saved = readSaved();
    if (!saved) return;
    if (saved.revision !== preview.revision) {
      renderPreview(preview.result, saved, selected);
      showStatus(status, copy("previewChanged"), true);
      return;
    }
    if (preview.changes) {
      if (!preview.changes.length || !persist(applyTimetableDiff(saved.entries, preview.changes), status)) return;
      hidePreview();
      form.reset();
      pasteForm.reset();
      showStatus(status, zh ? "已应用课表差异。" : "Changes applied.");
      return;
    }
    const additions = Array.from(selected, index => ({ id: newCourseId(), ...preview.rows[index].course }));
    if (!persist(saved.entries.concat(additions), status)) return;
    hidePreview();
    form.reset();
    pasteForm.reset();
    showStatus(status, copy("imported", { count: additions.length }));
    chooseFile.focus();
  });
  if (isGdut) return async courses => {
    const attempt = ++request;
    hidePreview();
    const options = await context;
    if (attempt !== request || !root.isConnected) return;
    if (!options) return reportError("fileRead");
    periods = options.periods;
    const rows = courses.map(({ id, ...course }, i) => ({ number: i + 1, course }));
    renderPreview({ format: "text", rows }, readSaved());
  };
}

export function mountTimetable(root, store) {
  let entries = [...store.read()].sort(bySchedule);
  let editingId = null;
  const wkText = weeksCopy();
  root.innerHTML = `
    <h2 class="panel-heading" id="timetable-heading">${copy("heading")}</h2>
    <p class="section-note">${copy("manualNote")} ${wkText.manualPrivacy}</p>
    <form class="planner-form" data-timetable-form novalidate>
      <label class="field">${copy("courseName")} <input name="name" type="text" required></label>
      <label class="field">${copy("weekday")} <select name="weekday">
        ${WEEKDAYS.map((label, index) => `<option value="${index + 1}">${label}</option>`).join("")}
      </select></label>
      <label class="field">${copy("start")} <input name="start" type="text" inputmode="numeric" required placeholder="${copy("timePlaceholder")}" data-enhanced="time"></label>
      <label class="field">${copy("end")} <input name="end" type="text" inputmode="numeric" required placeholder="${copy("timePlaceholder")}" data-enhanced="time"></label>
      <label class="field">${copy("location")} <input name="location" type="text"></label>
      <label class="field">${wkText.label} <input name="weeks" type="text" placeholder="${wkText.placeholder}"></label>
      <div class="toolbar">
        <button type="submit" data-action="save">${copy("add")}</button>
        <button type="button" class="secondary" data-action="cancel" hidden>${copy("cancelEdit")}</button>
      </div>
    </form>
    <p class="status" data-timetable-status role="status"></p>
    <button type="button" class="secondary" data-undo hidden>${translate(undoCopy, "undo")}</button>
    <p class="empty" data-timetable-empty>${copy("empty")}</p>
    <div class="tt-week-view" data-timetable-list role="region" aria-label="${copy("heading")}"></div>
    <div class="toolbar">
      <button type="button" class="danger" data-action="clear">${copy("clear")}</button>
    </div>
    <div data-timetable-clear-confirm hidden>
      <p class="section-note">${copy("clearPrompt")}</p>
      <div class="toolbar">
        <button type="button" class="danger" data-action="confirm-clear">${copy("confirmClear")}</button>
        <button type="button" class="secondary" data-action="cancel-clear">${copy("cancelClear")}</button>
      </div>
    </div>
    <section data-timetable-month-root aria-labelledby="timetable-month-heading"></section>
    <section data-timetable-parse-root aria-labelledby="timetable-parse-heading"></section>
    <section data-timetable-import-root aria-labelledby="timetable-import-heading"></section>
    <h3>${copy("exportHeading")}</h3>
    <p class="section-note">${copy("exportNote")}</p>
    <form class="planner-form" data-timetable-export novalidate>
      <label class="field">${copy("startDate")} <input name="date" type="text" inputmode="numeric" placeholder="${copy("datePlaceholder")}" data-enhanced="date" required></label>
      <label class="field">${copy("weeks")} <input name="weeks" type="number" min="1" step="1" value="16" required></label>
      <div class="toolbar"><button type="submit" class="secondary" data-action="export">${copy("downloadIcs")}</button></div>
    </form>
    <p class="status" data-timetable-export-status role="status"></p>`;
  root.setAttribute("aria-labelledby", "timetable-heading");

  const form = root.querySelector("[data-timetable-form]");
  const fields = form.elements;
  const nameField = fields.namedItem("name");
  const weekdayField = fields.namedItem("weekday");
  const startField = fields.namedItem("start");
  const endField = fields.namedItem("end");
  const locationField = fields.namedItem("location");
  const weeksField = fields.namedItem("weeks");
  const save = form.querySelector('[data-action="save"]');
  const cancel = form.querySelector('[data-action="cancel"]');
  const status = root.querySelector("[data-timetable-status]");
  const undo = root.querySelector("[data-undo]");
  const recordSave = deletionUndo(store, undo, previous => {
    if (!persist(previous)) return;
    showStatus(status, translate(undoCopy, "done"));
    nameField.focus();
  }, key => showStatus(status, translate(undoCopy, key), true));
  const empty = root.querySelector("[data-timetable-empty]");
  const list = root.querySelector("[data-timetable-list]");
  const clear = root.querySelector('[data-action="clear"]');
  const clearPrompt = root.querySelector("[data-timetable-clear-confirm]");
  const confirmClear = clearPrompt.querySelector('[data-action="confirm-clear"]');
  const cancelClear = clearPrompt.querySelector('[data-action="cancel-clear"]');
  const exportForm = root.querySelector("[data-timetable-export]");
  const exportDate = exportForm.elements.namedItem("date");
  const exportWeeks = exportForm.elements.namedItem("weeks");
  const exportButton = exportForm.querySelector('[data-action="export"]');
  const exportStatus = root.querySelector("[data-timetable-export-status]");
  const doc = root.ownerDocument;
  const gdut = new URLSearchParams(location.search).get("school") === "gdut";
  const termSelect = doc.createElement("select");
  let exportContext;
  if (gdut) {
    const zh = language.startsWith("zh");
    const label = doc.createElement("label");
    label.className = "field";
    label.textContent = zh ? "导出学期" : "Export semester";
    termSelect.name = "semester";
    label.append(termSelect);
    exportForm.id = 'gdut-export';
    exportForm.prepend(label);
    exportDate.closest("label").hidden = true;
    exportWeeks.closest("label").hidden = true;
    exportForm.previousElementSibling.textContent = zh
      ? "按广工校历和课程周次生成本地 ICS，请核对学期。" : "Choose a GDUT semester for local ICS export.";
    gdutContext().then(context => {
      if (!context) return showStatus(exportStatus, copy("fileRead"), true);
      exportContext = context;
      const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
      for (const term of context.calendar.semesters) {
        termSelect.append(new Option(term.name + " · " + term.start + " – " + term.end, term.id));
        if (term.start <= today && today <= term.end) termSelect.value = term.id;
      }
    });
  }
  exportDate.value = formatDateInput(localDateISO(), language);
  let activeDay = new Date().getDay() || 7;
  const shortDayFormat = new Intl.DateTimeFormat(language, { weekday: "short", timeZone: "UTC" });
  const SHORT_DAYS = CALENDAR_DAYS.map((_, i) => shortDayFormat.format(Date.UTC(2024, 0, i + 1)));

  function buildCourseActions(course) {
    const actions = doc.createElement("div");
    actions.className = "item-actions";
    for (const [action, style] of [["edit", "secondary"], ["remove", "danger"]]) {
      const button = doc.createElement("button");
      button.type = "button";
      button.className = style;
      button.dataset.action = action;
      button.textContent = copy(action);
      button.setAttribute("aria-label", copy(`${action}Label`, course));
      actions.append(button);
    }
    return actions;
  }

  function renderEntries() {
    const hasEntries = entries.length > 0;
    empty.hidden = hasEntries;
    clear.disabled = exportButton.disabled = !hasEntries;
    if (!hasEntries) {
      list.replaceChildren();
      return;
    }

    const startMin = Math.min(8 * 60, ...entries.map(c => Math.floor(minutesOf(c.start) / 60) * 60));
    const endMin = Math.max(22 * 60, ...entries.map(c => Math.ceil(minutesOf(c.end) / 60) * 60));
    const slotCount = Math.ceil((endMin - startMin) / 30);
    const pxPer30 = 48;
    const totalHeight = slotCount * pxPer30;
    const now = new Date();
    const todayNum = now.getDay() || 7;
    const nowTime = now.toTimeString().slice(0, 5);
    const nextToday = entries.find(c => c.weekday === todayNum && c.end > nowTime);

    // Desktop 12-column-spirit week grid (48px / 30 minutes).
    const gridWrap = doc.createElement("div");
    gridWrap.className = "tt-week-desktop";
    const head = doc.createElement("div");
    head.className = "tt-week-head";
    head.append(doc.createElement("div"));
    for (let d = 1; d <= 7; d++) {
      const cell = doc.createElement("div");
      cell.className = "tt-week-day-head" + (d === todayNum ? " is-today" : "");
      cell.textContent = SHORT_DAYS[d - 1];
      head.append(cell);
    }
    const body = doc.createElement("div");
    body.className = "tt-week-body";
    body.style.height = `${totalHeight}px`;

    const ruler = doc.createElement("div");
    ruler.className = "tt-week-ruler";
    for (let s = 0; s < slotCount; s += 2) {
      const mins = startMin + s * 30;
      const tick = doc.createElement("span");
      tick.style.top = `${s * pxPer30}px`;
      tick.textContent = `${String(Math.floor(mins / 60)).padStart(2, "0")}:00`;
      ruler.append(tick);
    }
    body.append(ruler);

    for (let d = 1; d <= 7; d++) {
      const col = doc.createElement("div");
      col.className = "tt-week-col";
      col.style.backgroundSize = `100% ${pxPer30}px`;
      for (const course of entries.filter(c => c.weekday === d)) {
        const block = doc.createElement("article");
        block.className = "tt-block" + (course === nextToday ? " is-next" : "");
        block.dataset.courseId = course.id;
        const top = ((minutesOf(course.start) - startMin) / 30) * pxPer30;
        const height = Math.max(pxPer30, ((minutesOf(course.end) - minutesOf(course.start)) / 30) * pxPer30);
        block.style.top = `${top}px`;
        block.style.height = `${height}px`;
        const title = doc.createElement("strong");
        title.textContent = course.name;
        const pTag = parityBadge(course.parity);
        if (pTag) {
          const badge = doc.createElement("span");
          badge.className = "tt-parity";
          badge.textContent = pTag;
          title.append(" ", badge);
        }
        const meta = doc.createElement("div");
        meta.className = "tt-block-meta";
        meta.textContent = [`${course.start}–${course.end}`, course.location, course.weeks].filter(Boolean).join(" · ");
        block.append(title, meta, buildCourseActions(course));
        col.append(block);
      }
      body.append(col);
    }
    gridWrap.append(head, body);

    // Mobile <= 540px agenda + 44px day chips.
    const mobile = doc.createElement("div");
    mobile.className = "tt-week-mobile";
    const chips = doc.createElement("div");
    chips.className = "tt-day-chips";
    chips.setAttribute("role", "tablist");
    for (let d = 1; d <= 7; d++) {
      const chip = doc.createElement("button");
      chip.type = "button";
      chip.role = "tab";
      chip.className = "secondary tt-day-chip";
      chip.setAttribute("aria-selected", String(d === activeDay));
      chip.textContent = SHORT_DAYS[d - 1];
      chip.addEventListener("click", () => {
        activeDay = d;
        renderEntries();
      });
      chips.append(chip);
    }
    const agendaList = doc.createElement("ul");
    agendaList.className = "item-list";
    agendaList.setAttribute("role", "list");
    const dayCourses = entries.filter(c => c.weekday === activeDay);
    if (!dayCourses.length) {
      const emptyDay = doc.createElement("li");
      emptyDay.className = "empty";
      emptyDay.textContent = copy("empty");
      agendaList.append(emptyDay);
    } else {
      for (const course of dayCourses) {
        const item = doc.createElement("li");
        item.className = "item" + (course === nextToday ? " is-next" : "");
        item.dataset.courseId = course.id;
        const details = doc.createElement("div");
        const name = doc.createElement("strong");
        name.textContent = course.name;
        const pTag = parityBadge(course.parity);
        if (pTag) {
          const badge = doc.createElement("span");
          badge.className = "tt-parity";
          badge.textContent = pTag;
          name.append(" ", badge);
        }
        const slot = doc.createElement("div");
        slot.textContent = slotLabel(course);
        details.append(name, slot);
        if (course.location || course.weeks) {
          const location = doc.createElement("div");
          location.className = "section-note";
          location.textContent = [course.location, course.weeks].filter(Boolean).join(" · ");
          details.append(location);
        }
        item.append(details, buildCourseActions(course));
        agendaList.append(item);
      }
    }
    mobile.append(chips, agendaList);

    list.replaceChildren(gridWrap, mobile);
  }

  function resetDraft() {
    form.reset();
    editingId = null;
    save.textContent = copy("add");
    cancel.hidden = true;
  }

  function persistDeletion(next) {
    const problem = checkSnapshot(store, entries, bySchedule);
    if (problem) {
      showStatus(status, translate(undoCopy, problem), true);
      return false;
    }
    return persist(next);
  }

  function persist(next, feedback = status) {
    next.sort(bySchedule);
    try {
      store.write(next);
    } catch {
      showStatus(feedback, copy("saveError"), true);
      return false;
    }
    recordSave(entries, next);
    entries = next;
    clearPrompt.hidden = true;
    showStatus(exportStatus, "");
    renderEntries();
    monthCalendar?.refresh();
    return true;
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    const name = nameField.value.trim();
    const weekday = Number(weekdayField.value);
    const start = normalizeTimeInput(startField.value);
    const end = normalizeTimeInput(endField.value);
    const location = locationField.value.trim();
    const rawWeeks = weeksField.value.trim();
    if (!name) {
      showStatus(status, copy("nameRequired"), true);
      nameField.focus();
      return;
    }
    if (!isWeekday(weekday) || !isTime(start) || !isTime(end) || start >= end) {
      showStatus(status, copy("manualTime"), true);
      (isTime(start) ? endField : startField).focus();
      return;
    }
    let parsedWeeks = null;
    if (rawWeeks) {
      try {
        parsedWeeks = parseCourseWeeks(rawWeeks);
      } catch (error) {
        showStatus(status, error.message, true);
        weeksField.focus();
        return;
      }
    }
    const prior = editingId === null ? null : entries.find(entry => entry.id === editingId);
    const course = { name, weekday, start, end, location };
    if (parsedWeeks) course.weeks = parsedWeeks.label;
    if (prior?.parity) course.parity = prior.parity;
    if (prior?.interval) course.interval = prior.interval;
    if (prior?.exdates) course.exdates = prior.exdates;
    const conflict = entries.find(entry => entry.id !== editingId && scheduleOverlaps(entry, course));
    if (conflict) {
      showStatus(status, copy("manualClash", conflict), true);
      return;
    }
    course.id = editingId ?? newCourseId();
    const next = editingId === null ? [...entries, course] : entries.map(entry => entry.id === editingId ? course : entry);
    if (persist(next)) {
      showStatus(status, copy(editingId === null ? "added" : "updated"));
      resetDraft();
      nameField.focus();
    }
  });

  cancel.addEventListener("click", () => {
    resetDraft();
    showStatus(status, copy("cancelledEdit"));
    nameField.focus();
  });

  list.addEventListener("click", event => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const { courseId } = button.closest("[data-course-id]").dataset;
    const index = entries.findIndex(course => course.id === courseId);
    const course = entries[index];
    if (button.dataset.action === "edit") {
      if (form.classList.contains('draft-ready')) form.reset();
      editingId = course.id;
      nameField.value = course.name;
      weekdayField.value = course.weekday;
      startField.value = course.start;
      endField.value = course.end;
      locationField.value = course.location ?? "";
      weeksField.value = course.weeks ?? "";
      save.textContent = copy("saveChanges");
      cancel.hidden = false;
      showStatus(status, copy("editing", course));
      nameField.focus();
    } else if (button.dataset.action === "remove" && persistDeletion(entries.filter(entry => entry.id !== courseId))) {
      showStatus(status, copy("removed"));
      if (editingId === courseId) resetDraft();
      undo.focus();
    }
  });

  clear.addEventListener("click", () => {
    clearPrompt.hidden = false;
    cancelClear.focus();
  });
  cancelClear.addEventListener("click", () => {
    clearPrompt.hidden = true;
    clear.focus();
  });
  confirmClear.addEventListener("click", () => {
    if (!persistDeletion([])) return;
    resetDraft();
    showStatus(status, copy("cleared"));
    undo.focus();
  });

  exportForm.addEventListener("submit", event => {
    event.preventDefault();
    let content;
    try {
      if (gdut) {
        const term = exportContext?.calendar.semesters.find(t => t.id === termSelect.value);
        if (!term) throw new Error(copy("rangeDate"));
        content = gdutCalendarFile(entries, term, exportContext.periods);
      } else {
        const isoDate = parseDateInput(exportDate.value, language);
        content = calendarFile(entries, isoDate ?? "", exportWeeks.valueAsNumber);
      }
    } catch (error) {
      showStatus(exportStatus, error.message, true);
      return;
    }
    downloadFile("campus-timetable.ics", content, "text/calendar;charset=utf-8");
    showStatus(exportStatus, copy("downloadedCalendar"));
  });

  const monthCalendar = mountMonthCalendar(root.querySelector("[data-timetable-month-root]"), {
    language,
    getCourses: () => entries,
  });
  const compare = mountTimetableImport(root.querySelector("[data-timetable-import-root]"), store, persist);
  mountTimetableParse(root.querySelector("[data-timetable-parse-root]"), store, persist, () => entries, compare);
  renderEntries();
}
