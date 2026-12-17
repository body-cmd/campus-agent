import { downloadFile, localDateISO, parseCalendarDate } from "./calendar.js";
import { deadlineCopy } from "./deadline-copy.js";
import { undoCopy } from "./planner-copy.js";
import { deletionUndo, checkSnapshot } from "./planner-store.js";
import { deadlineCalendar, DEFAULT_REMINDER_LEAD, reminderLead, reminderOverview, REMINDER_LEADS } from "./deadline-reminders.js";
import { formatDate, translate } from "./i18n.js";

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
      <label class="field">${t("dueDateOptional")}<input name="dueDate" type="date" min="0001-01-01" max="9999-12-31"></label>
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
    <div class="toolbar">
      <label class="field">${t("filter")}
        <select name="deadlineFilter">
          ${FILTERS.map(value => `<option value="${value}">${t(value)}</option>`).join("")}
        </select>
      </label>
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

    for (const item of items) {
      if (item.completed) {
        if (selection !== "pending") completed.push(item);
      } else if (selection !== "completed") {
        if (!item.dueDate) undated.push(item);
        else if (item.dueDate < today) overdue.push(item);
        else if (item.dueDate === today) dueToday.push(item);
        else upcoming.push(item);
      }
    }

    clear.hidden = !completed.length;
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
      empty.textContent = t(`empty_${selection}`);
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

  function syncDateInput() {
    dueDate.setCustomValidity("");
    lead.disabled = !dueDate.value;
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
    if (dueDate.validity.badInput || (dueDate.value && !parseCalendarDate(dueDate.value))) {
      dueDate.setCustomValidity(t("dateInvalid"));
      dueDate.reportValidity();
      return;
    }

    const fields = {
      title: name,
      dueDate: dueDate.value,
      category: category.value,
      reminderLeadDays: lead.value === "off" ? null : Number(lead.value),
    };
    const id = editingId;
    const next = id === null
      ? [{ id: newId(), ...fields, completed: false }, ...items]
      : items.map(item => item.id === id ? { ...item, ...fields } : item);
    if (!persist(next)) return;
    if (id === null && filter.value === "completed") filter.value = "all";
    resetEditor();
    render();
    report(t(id === null ? "added" : "saved"));
    if (id === null) title.focus();
    else focusItemAction(id, "edit");
  }, listeners);

  filter.addEventListener("change", () => renderList(displayedDay), listeners);
  clear.addEventListener("click", () => {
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
        dueDate.value = item.dueDate;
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
