import { calendarText, calendarTimestamp, downloadFile, localDateISO, parseCalendarDate, serializeCalendar } from "./calendar.js";
import { formatDateInput, language, normalizeTimeInput, parseDateInput, translate } from "./i18n.js";
import { timetableCopy } from "./timetable-copy.js";
import { undoCopy } from "./planner-copy.js";
import { deletionUndo, checkSnapshot } from "./planner-store.js";
import {
  CALENDAR_DAYS, MAX_IMPORT_BYTES, MAX_IMPORT_ROWS, isTime, isWeekday,
  parseTimetableImport, previewImportRows, scheduleOverlaps,
} from "./timetable-import.js";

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

export function calendarFile(entries, startDate, weeks) {
  const date = parseCalendarDate(startDate);
  if (!date) throw new Error(copy("rangeDate"));
  if (!Number.isSafeInteger(weeks) || weeks < 1) throw new Error(copy("weeksError"));

  const timestamp = calendarTimestamp();
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Campus Agent//Weekly Timetable//ZH", "CALSCALE:GREGORIAN"];
  for (const course of entries) {
    if (!isWeekday(course.weekday) || !isTime(course.start) || !isTime(course.end) || course.start >= course.end) {
      throw new Error(copy("invalidSchedule"));
    }
    const daysAhead = (course.weekday % 7 - date.getUTCDay() + 7) % 7;
    const first = date.getTime() + daysAhead * DAY_MS;
    if (first + (weeks - 1) * 7 * DAY_MS > LAST_CALENDAR_DAY) {
      throw new Error(copy("dateRange"));
    }
    const day = new Date(first).toISOString().slice(0, 10).replace(/-/g, "");
    // Encode every non-token UTF-16 unit so restored IDs remain stable and cannot add properties.
    const id = course.id.replace(/[^a-zA-Z0-9-]/g, char => `%${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${id}@timetable.campus-agent.local`,
      `DTSTAMP:${timestamp}`,
      `DTSTART:${day}T${course.start.replace(":", "")}00`,
      `DTEND:${day}T${course.end.replace(":", "")}00`,
      `RRULE:FREQ=WEEKLY;COUNT=${weeks};BYDAY=${CALENDAR_DAYS[course.weekday - 1]}`,
      `SUMMARY:${calendarText(course.name)}`,
    );
    if (course.location) lines.push(`LOCATION:${calendarText(course.location)}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return serializeCalendar(lines);
}

function showStatus(node, message, isError = false) {
  node.toggleAttribute("data-error", isError);
  node.textContent = message;
}

function mountTimetableImport(root, store, persist) {
  root.innerHTML = `
    <h3 id="timetable-import-heading">${copy("importHeading")}</h3>
    <details class="timetable-import-help"><summary>${copy("importNote", IMPORT_LIMITS)}.</summary><p class="section-note" id="timetable-import-note">${copy("importNote", IMPORT_LIMITS)}</p></details>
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
    <p class="status" data-timetable-import-status role="status"></p>
    <section data-timetable-import-preview aria-labelledby="timetable-preview-heading" hidden>
      <h4 id="timetable-preview-heading" tabindex="-1">${copy("previewHeading")}</h4>
      <p class="section-note" data-import-ics-policy hidden>${copy("icsPolicy")}</p>
      <p class="section-note" data-import-summary></p>
      <ul class="item-list" data-import-list role="list"></ul>
      <div class="toolbar">
        <button type="button" data-action="confirm-import">${copy("confirmImport")}</button>
        <button type="button" class="secondary" data-action="cancel-import">${copy("cancelImport")}</button>
      </div>
    </section>`;

  const doc = root.ownerDocument;
  const form = root.querySelector("[data-timetable-import]");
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

  function renderPreview(result, saved, selected) {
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
          ? [source, slotLabel(row.course), row.course.location].filter(Boolean).join(" · ") : source;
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
    const result = parseTimetableImport(file.name, bytes);
    if (result.error) {
      reportError(result.error);
      return;
    }
    const saved = readSaved();
    if (saved) renderPreview(result, saved);
  });

  list.addEventListener("change", updateConfirm);
  cancel.addEventListener("click", () => {
    hidePreview();
    form.reset();
    showStatus(status, "");
    chooseFile.focus();
  });
  confirm.addEventListener("click", () => {
    const selected = new Set(Array.from(list.querySelectorAll("input:checked"), checkbox => Number(checkbox.value)));
    if (!selected.size) return;
    const saved = readSaved();
    if (!saved) return;
    if (saved.revision !== preview.revision) {
      renderPreview(preview.result, saved, selected);
      showStatus(status, copy("previewChanged"), true);
      return;
    }
    const additions = Array.from(selected, index => ({ id: newCourseId(), ...preview.rows[index].course }));
    if (!persist(saved.entries.concat(additions), status)) return;
    hidePreview();
    form.reset();
    showStatus(status, copy("imported", { count: additions.length }));
    chooseFile.focus();
  });
}

export function mountTimetable(root, store) {
  let entries = [...store.read()].sort(bySchedule);
  let editingId = null;
  root.innerHTML = `
    <h2 class="panel-heading" id="timetable-heading">${copy("heading")}</h2>
    <p class="section-note">${copy("manualNote")}</p>
    <form class="planner-form" data-timetable-form novalidate>
      <label class="field">${copy("courseName")} <input name="name" type="text" required></label>
      <label class="field">${copy("weekday")} <select name="weekday">
        ${WEEKDAYS.map((label, index) => `<option value="${index + 1}">${label}</option>`).join("")}
      </select></label>
      <label class="field">${copy("start")} <input name="start" type="text" inputmode="numeric" required placeholder="${copy("timePlaceholder")}" data-enhanced="time"></label>
      <label class="field">${copy("end")} <input name="end" type="text" inputmode="numeric" required placeholder="${copy("timePlaceholder")}" data-enhanced="time"></label>
      <label class="field">${copy("location")} <input name="location" type="text"></label>
      <div class="toolbar">
        <button type="submit" data-action="save">${copy("add")}</button>
        <button type="button" class="secondary" data-action="cancel" hidden>${copy("cancelEdit")}</button>
      </div>
    </form>
    <p class="status" data-timetable-status role="status"></p>
    <button type="button" class="secondary" data-undo hidden>${translate(undoCopy, "undo")}</button>
    <p class="empty" data-timetable-empty>${copy("empty")}</p>
    <ul class="item-list" data-timetable-list role="list"></ul>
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
  exportDate.value = formatDateInput(localDateISO(), language);

  function renderEntries() {
    const hasEntries = entries.length > 0;
    empty.hidden = hasEntries;
    clear.disabled = exportButton.disabled = !hasEntries;
    const rows = doc.createDocumentFragment();
    for (const course of entries) {
      const item = doc.createElement("li");
      item.className = "item";
      item.dataset.courseId = course.id;
      const details = doc.createElement("div");
      const name = doc.createElement("strong");
      name.textContent = course.name;
      const slot = doc.createElement("div");
      slot.textContent = slotLabel(course);
      details.append(name, slot);
      if (course.location) {
        const location = doc.createElement("div");
        location.className = "section-note";
        location.textContent = course.location;
        details.append(location);
      }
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
      item.append(details, actions);
      rows.append(item);
    }
    list.replaceChildren(rows);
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
    return true;
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    const name = nameField.value.trim();
    const weekday = Number(weekdayField.value);
    const start = normalizeTimeInput(startField.value);
    const end = normalizeTimeInput(endField.value);
    const location = locationField.value.trim();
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
    const course = { name, weekday, start, end, location };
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
      const isoDate = parseDateInput(exportDate.value, language);
      content = calendarFile(entries, isoDate ?? "", exportWeeks.valueAsNumber);
    } catch (error) {
      showStatus(exportStatus, error.message, true);
      return;
    }
    downloadFile("campus-timetable.ics", content, "text/calendar;charset=utf-8");
    showStatus(exportStatus, copy("downloadedCalendar"));
  });

  mountTimetableImport(root.querySelector("[data-timetable-import-root]"), store, persist);
  renderEntries();
}
