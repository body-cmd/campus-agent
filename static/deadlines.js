import { downloadFile, localDateISO, parseCalendarDate } from "./calendar.js";
import { deadlineCopy, taskTools } from "./deadline-copy.js";
import { undoCopy } from "./planner-copy.js";
import { deletionUndo, checkSnapshot } from "./planner-store.js";
import { deadlineCalendar, DEFAULT_REMINDER_LEAD, reminderLead, reminderOverview, REMINDER_LEADS } from "./deadline-reminders.js";
import { formatDate, formatDateInput, language, parseDateInput, translate } from "./i18n.js";
import { timetableCopy } from "./timetable-copy.js";

const [searchLabel, rangeLabel, anyDate, todayLabel, tomorrow, week, noDate, reset, noMatch, later, unset] = taskTools[language];

export function offsetDate(today, days) {
  const date = parseCalendarDate(today);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function matchingTasks(items, text, range, today) {
  const normalize = value => value.normalize("NFKC").toLowerCase().trim();
  const query = normalize(text);
  const end = offsetDate(today, 7);
  const next = offsetDate(today, 1);
  return items.filter(item => {
    if (query && ![item.title, item.category, t(item.category)].some(value =>
      typeof value === "string" && normalize(value).includes(query))) return false;
    const date = item.dueDate;
    switch (range) {
      case "late": return !item.completed && date && date < today;
      case "today": return date === today;
      case "tomorrow": return date === next;
      case "week": return date >= today && date < end;
      case "none": return !date;
      default: return true;
    }
  });
}

const CATEGORIES = ["作业", "考试", "报名", "其他"];
const FILTERS = ["all", "pending", "completed"];
let fallbackSequence = 0;

function newId() {
  return crypto.randomUUID?.() ?? `${Date.now()}-${++fallbackSequence}`;
}

function t(key, vars) {
  return translate(deadlineCopy, key, vars);
}

function leadValue(lead) {
  return lead === null ? "off" : String(lead);
}

function leadLabel(lead) {
  return t(`lead_${leadValue(lead)}`);
}

function datedNote(doc, dueDate, label) {
  const time = doc.createElement("time");
  time.dateTime = dueDate;
  time.textContent = t(label, { date: formatDate(dueDate) });
  return time;
}

function renderItem(doc, item) {
  const row = doc.createElement("li");
  row.className = "item";
  row.dataset.itemId = item.id;

  const details = doc.createElement("div");
  const title = doc.createElement("strong");
  title.textContent = item.title;
  const metadata = doc.createElement("div");
  metadata.className = "section-note";
  metadata.textContent = t(item.category);
  if (item.dueDate) {
    metadata.append(" · ", datedNote(doc, item.dueDate, "dueDisplay"));
    if (!item.completed) {
      metadata.append(" · ", t("reminderSetting", { lead: leadLabel(reminderLead(item)) }));
    }
  }
  details.append(title, metadata);

  const actions = doc.createElement("div");
  actions.className = "item-actions";
  for (const [action, label, style] of [
    ["toggle", t(item.completed ? "reopen" : "complete"), "secondary"],
    ["edit", t("edit"), "secondary"],
    ["remove", t("remove"), "danger"],
  ]) {
    const button = doc.createElement("button");
    button.type = "button";
    button.className = `button ${style}`;
    button.dataset.action = action;
    button.textContent = label;
    button.setAttribute("aria-label", t("actionLabel", { action: label, title: item.title }));
    actions.append(button);
  }
  row.append(details, actions);
  return row;
}

export function clearCompleted(items, store, confirm, persist, reportError) {
  const remaining = items.filter(item => item.completed !== true);
  const count = items.length - remaining.length;
  if (!count || !confirm(count)) return 0;
  const problem = checkSnapshot(store, items);
  if (problem) {
    reportError(problem);
    return 0;
  }
  return persist(remaining) ? count : 0;
}

export function mountDeadlines(root, store) {
  let items = store.read();
  let editingId = null;
  const doc = root.ownerDocument;
  const view = doc.defaultView;
  const lifetime = new view.AbortController();
  const listeners = { signal: lifetime.signal };

  root.innerHTML = `
    <h2 class="panel-heading">${t("heading")}</h2>
    <form class="planner-form" novalidate>
      <label class="field">${t("title")}<input name="title" required></label>
      <label class="field">${t("dueDateOptional")}<input name="dueDate" type="text" inputmode="numeric" placeholder="${translate(timetableCopy, "datePlaceholder")}" data-enhanced="date"></label>
      <div class="quick-dates">
        ${[[0,todayLabel],[1,tomorrow],[7,later],["",unset]].map(([days,label]) =>
          `<button type="button" class="secondary" data-days="${days}">${label}</button>`).join("")}
      </div>
      <label class="field">${t("category")}
        <select name="category">
          ${CATEGORIES.map(value => `<option value="${value}"${value === "其他" ? " selected" : ""}>${t(value)}</option>`).join("")}
        </select>
      </label>
      <label class="field">${t("lead")}
        <select name="reminderLead" disabled>
          ${REMINDER_LEADS.map(lead => `<option value="${leadValue(lead)}"${lead === DEFAULT_REMINDER_LEAD ? " selected" : ""}>${leadLabel(lead)}</option>`).join("")}
        </select>
      </label>
      <div class="toolbar">
        <button class="button" type="submit">${t("add")}</button>
      </div>
    </form>
    <section class="deadline-reminder-panel" aria-labelledby="deadline-reminder-heading">
      <div class="panel-heading">
        <h3 id="deadline-reminder-heading">${t("remindersHeading")}</h3>
        <button class="button secondary" type="button" data-deadline-export disabled>${t("exportReminders")}</button>
      </div>
      <p class="section-note">${t("calendarHint")}</p>
      <p class="status" role="status" data-deadline-export-status></p>
      <div data-deadline-reminders aria-live="polite"></div>
    </section>
    <div class="deadline-filters">
      <label class="field">${searchLabel}<input type="search" name="taskSearch"></label>
      <label class="field">${t("filter")}
        <select name="deadlineFilter">
          ${FILTERS.map(value => `<option value="${value}">${t(value)}</option>`).join("")}
        </select>
      </label>
      <label class="field">${rangeLabel}
        <select name="taskRange">
          ${[["all",anyDate],["late",t("overdue")],["today",todayLabel],["tomorrow",tomorrow],["week",week],["none",noDate]]
            .map(([key,label]) => `<option value="${key}">${label}</option>`).join("")}
        </select>
      </label>
      <button type="button" class="secondary" data-reset-filters hidden>${reset}</button>
      <button type="button" class="danger" data-clear-completed hidden></button>
    </div>
    <p class="status" role="status" data-deadline-status></p>
    <button type="button" class="secondary" data-undo hidden>${translate(undoCopy, "undo")}</button>
    <div data-deadline-results></div>`;

  const form = root.querySelector("form");
  const title = form.elements.namedItem("title");
  const dueDate = form.elements.namedItem("dueDate");
  const category = form.elements.namedItem("category");
  const lead = form.elements.namedItem("reminderLead");
  const submit = form.querySelector('[type="submit"]');
  const filter = root.querySelector('[name="deadlineFilter"]');
  const search = root.querySelector('[name="taskSearch"]');
  const range = root.querySelector('[name="taskRange"]');
  const resetButton = root.querySelector('[data-reset-filters]');
  const narrowed = () => Boolean(search.value.trim()) || range.value !== "all";
  const clear = root.querySelector("[data-clear-completed]");
  const status = root.querySelector("[data-deadline-status]");
  const results = root.querySelector("[data-deadline-results]");
  const undo = root.querySelector("[data-undo]");
  const recordSave = deletionUndo(store, undo, previous => {
    if (!persist(previous)) return;
    render();
    report(translate(undoCopy, "done"));
    filter.focus();
  }, key => report(translate(undoCopy, key), true));
  const reminderResults = root.querySelector("[data-deadline-reminders]");
  const exportButton = root.querySelector("[data-deadline-export]");
  const exportStatus = root.querySelector("[data-deadline-export-status]");
  const cancel = doc.createElement("button");
  cancel.className = "button secondary";
  cancel.type = "button";
  cancel.textContent = t("cancel");
  let displayedDay;
  let rollover;

  function renderList(today) {
    const overdue = [];
    const dueToday = [];
    const upcoming = [];
    const undated = [];
    const completed = [];
    const selection = filter.value;

    for (const item of matchingTasks(items, search.value, range.value, today)) {
      if (item.completed) {
        if (selection !== "pending") completed.push(item);
      } else if (selection !== "completed") {
        if (!item.dueDate) undated.push(item);
        else if (item.dueDate < today) overdue.push(item);
        else if (item.dueDate === today) dueToday.push(item);
        else upcoming.push(item);
      }
    }

    clear.hidden = narrowed() || !completed.length;
    resetButton.hidden = !narrowed() && selection === "all";
    clear.textContent = t("clearCompleted", { count: completed.length });
    const byDueDate = (left, right) => left.dueDate.localeCompare(right.dueDate);
    const content = doc.createDocumentFragment();
    for (const [label, group] of [
      ["overdue", overdue.sort(byDueDate)],
      ["dueToday", dueToday],
      ["upcoming", upcoming.sort(byDueDate)],
      ["undated", undated],
      ["completed", completed],
    ]) {
      if (!group.length) continue;
      const heading = doc.createElement("h3");
      heading.textContent = t(label);
      const list = doc.createElement("ul");
      list.className = "item-list";
      for (const item of group) list.append(renderItem(doc, item));
      content.append(heading, list);
    }
    if (!content.hasChildNodes()) {
      const empty = doc.createElement("p");
      empty.className = "empty";
      empty.textContent = narrowed() ? noMatch : t(`empty_${selection}`);
      content.append(empty);
    }
    results.replaceChildren(content);
  }

  function renderReminders(today) {
    const { reminders, exportable } = reminderOverview(items, today);
    exportButton.disabled = !exportable;

    if (!reminders.length) {
      const empty = doc.createElement("p");
      empty.className = "empty";
      empty.textContent = t("noReminders");
      reminderResults.replaceChildren(empty);
      return;
    }

    const list = doc.createElement("ul");
    list.className = "item-list";
    for (const { item, state } of reminders) {
      const row = doc.createElement("li");
      row.className = "item";
      row.dataset.reminderState = state;
      const title = doc.createElement("strong");
      title.textContent = item.title;
      const message = datedNote(doc, item.dueDate, `reminder_${state}`);
      message.className = "section-note";
      row.append(title, message);
      list.append(row);
    }
    reminderResults.replaceChildren(list);
  }

  function render(today = localDateISO()) {
    renderList(today);
    renderReminders(today);
    displayedDay = today;
  }

  function report(message, isError = false) {
    status.toggleAttribute("data-error", isError);
    status.textContent = message;
  }

  function persist(next) {
    try {
      store.write(next);
    } catch {
      report(t("writeError"), true);
      return false;
    }
    recordSave(items, next);
    items = next;
    exportStatus.textContent = "";
    return true;
  }

  function readDueDate() {
    return parseDateInput(dueDate.value, language);
  }

  function syncDateInput() {
    dueDate.setCustomValidity("");
    lead.disabled = !readDueDate();
  }

  function resetEditor() {
    editingId = null;
    form.reset();
    title.setCustomValidity("");
    syncDateInput();
    submit.textContent = t("add");
    cancel.remove();
  }

  function focusItemAction(id, action, options) {
    const button = results.querySelector(`[data-item-id="${CSS.escape(id)}"] [data-action="${action}"]`);
    (button ?? filter).focus(options);
  }

  function syncLocalDay() {
    const now = new Date();
    const today = localDateISO(now);
    if (today !== displayedDay) {
      const focused = results.contains(doc.activeElement) ? doc.activeElement : null;
      render(today);
      if (focused) {
        const id = focused.closest("[data-item-id]").dataset.itemId;
        focusItemAction(id, focused.dataset.action, { preventScroll: true });
      }
    }
    const midnight = now.setHours(24, 0, 0, 0);
    view.clearTimeout(rollover);
    rollover = view.setTimeout(syncLocalDay, Math.max(1, midnight - Date.now()));
  }

  title.addEventListener("input", () => title.setCustomValidity(""), listeners);
  dueDate.addEventListener("input", syncDateInput, listeners);
  for (const button of form.querySelectorAll("[data-days]")) {
    button.addEventListener("click", () => {
      const days = button.dataset.days;
      dueDate.value = days === "" ? "" : formatDateInput(offsetDate(localDateISO(), Number(days)), language);
      dueDate.dispatchEvent(new view.Event("input", { bubbles: true }));
    }, listeners);
  }
  cancel.addEventListener("click", () => {
    const id = editingId;
    resetEditor();
    report("");
    focusItemAction(id, "edit");
  }, listeners);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = title.value.trim();
    if (!name) {
      title.setCustomValidity(t("titleRequired"));
      title.reportValidity();
      return;
    }
    const parsedDue = readDueDate();
    if (parsedDue === null) {
      dueDate.setCustomValidity(t("dateInvalid"));
      dueDate.reportValidity();
      return;
    }

    const fields = {
      title: name,
      dueDate: parsedDue,
      category: category.value,
      reminderLeadDays: lead.value === "off" ? null : Number(lead.value),
    };
    const id = editingId;
    const next = id === null
      ? [{ id: newId(), ...fields, completed: false }, ...items]
      : items.map(item => item.id === id ? { ...item, ...fields } : item);
    if (!persist(next)) return;
    if (id === null) resetFilters();
    resetEditor();
    render();
    report(t(id === null ? "added" : "saved"));
    if (id === null) title.focus();
    else focusItemAction(id, "edit");
  }, listeners);

  function resetFilters() {
    search.value = "";
    range.value = filter.value = "all";
  }
  resetButton.addEventListener("click", () => {
    resetFilters();
    renderList(displayedDay);
    search.focus();
  }, listeners);
  search.addEventListener("input", () => renderList(displayedDay), listeners);
  range.addEventListener("change", () => renderList(displayedDay), listeners);
  filter.addEventListener("change", () => renderList(displayedDay), listeners);
  clear.addEventListener("click", () => {
    if (narrowed() || filter.value === "pending") return;
    if (items.some(item => item.completed && item.id === editingId)) {
      report(t("finishEdit"), true);
      title.focus();
      return;
    }
    const count = clearCompleted(items, store,
      count => view.confirm(t("confirmCompleted", { count })),
      persist, key => report(translate(undoCopy, key), true));
    if (!count) return;
    render();
    report(t("clearedCompleted", { count }));
    undo.focus();
  }, listeners);

  results.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const { itemId } = button.closest("[data-item-id]").dataset;
    const item = items.find(entry => entry.id === itemId);

    switch (button.dataset.action) {
      case "edit":
        if (form.classList.contains('draft-ready')) form.reset();
        editingId = itemId;
        title.value = item.title;
        title.setCustomValidity("");
        dueDate.value = item.dueDate ? formatDateInput(item.dueDate, language) : "";
        syncDateInput();
        category.value = item.category;
        lead.value = leadValue(reminderLead(item));
        submit.textContent = t("save");
        submit.after(cancel);
        report("");
        title.focus();
        break;
      case "toggle":
        if (!persist(items.map(entry => entry === item ? { ...item, completed: !item.completed } : entry))) return;
        render();
        report(t(item.completed ? "reopened" : "markedComplete"));
        focusItemAction(itemId, "toggle");
        break;
      case "remove": {
        const problem = checkSnapshot(store, items);
        if (problem) {
          report(translate(undoCopy, problem), true);
          return;
        }
        if (!persist(items.filter(entry => entry !== item))) return;
        if (editingId === itemId) resetEditor();
        render();
        report(t("removed"));
        undo.focus();
        break;
      }
    }
  }, listeners);

  exportButton.addEventListener("click", () => {
    downloadFile("campus-deadline-reminders.ics", deadlineCalendar(items), "text/calendar;charset=utf-8");
    exportStatus.textContent = t("calendarReady");
  }, listeners);

  syncLocalDay();
  doc.addEventListener("visibilitychange", syncLocalDay, listeners);
  view.addEventListener("pageshow", syncLocalDay, listeners);
  view.addEventListener("focus", syncLocalDay, listeners);
  return () => {
    lifetime.abort();
    view.clearTimeout(rollover);
  };
}
