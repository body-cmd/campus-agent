import { entrySchool, visibleSchools } from './entry-config.js';
import { canonicalSemesterKey, degreeCopy, formatDegreeSummary, formatSemester, parseSemesterSeason } from './degree-copy.js';
import {
  computeCreditSummary,
  degreeStore,
  formatCredits,
  parseCredits,
  parseTargetCredits,
} from './degree-store.js';
import { installLanguagePicker, language, regionName, schoolName, translate } from './i18n.js';
import { plannerCopy } from './planner-copy.js';
import { requestedSchool } from './school-choice.js';

const t = (key, vars) => translate(degreeCopy, key, vars);
const tp = (key, vars) => translate(plannerCopy, key, vars);
const $ = id => document.getElementById(id);

document.title = t('title');
for (const node of document.querySelectorAll('[data-copy]')) node.textContent = tp(node.dataset.copy);
for (const node of document.querySelectorAll('[data-label]')) node.setAttribute('aria-label', tp(node.dataset.label));
for (const node of document.querySelectorAll('[data-degree]')) node.textContent = t(node.dataset.degree);
for (const node of document.querySelectorAll('[data-degree-label]')) node.setAttribute('aria-label', t(node.dataset.degreeLabel));

$('course-name').placeholder = t('courseNamePlaceholder');
$('course-code').placeholder = t('courseCodePlaceholder');
$('course-credits').placeholder = t('creditsPlaceholder');
$('course-semester').placeholder = t('semesterPlaceholder');
$('course-grade').placeholder = t('gradePlaceholder');
$('target-input').placeholder = t('targetPlaceholder');
$('target-input').setAttribute('aria-label', t('targetLabel'));
installLanguagePicker($('planner-language'));

const schoolPicker = $('degree-school');
const statusEl = $('degree-status');
const undoBtn = $('degree-undo');
const form = $('course-form');
const cancelBtn = $('course-cancel');
const submitBtn = $('course-submit');
const targetForm = $('target-form');
const targetInput = $('target-input');
const filterSelect = $('status-filter');
const semesterList = $('semester-list');
const datalist = $('semester-suggestions');

let state = { targetCredits: null, courses: [] };
let editingId = null;
let undoSnapshot = null;
let fallbackSeq = 0;

function newId() {
  return crypto.randomUUID?.() ?? `${Date.now()}-${++fallbackSeq}`;
}

function store() {
  return degreeStore(localStorage, schoolPicker.value);
}

function report(message, isError = false) {
  statusEl.toggleAttribute('data-error', isError);
  statusEl.textContent = message;
}

function saveState(next, { trackUndo = false } = {}) {
  const prev = state;
  try {
    state = store().write(next);
  } catch {
    report(t('writeError'), true);
    return false;
  }
  if (trackUndo) {
    undoSnapshot = prev;
    undoBtn.hidden = false;
  } else {
    undoSnapshot = null;
    undoBtn.hidden = true;
  }
  return true;
}

function syncNavLinks() {
  const school = schoolPicker.value;
  for (const link of document.querySelectorAll('header nav a')) {
    if (!['/', '/campus', '/life', '/learn', '/studio', '/planner', '/degree', '/books'].includes(link.pathname)) continue;
    const url = new URL(link.href);
    if (school) url.searchParams.set('school', school);
    else url.searchParams.set('school', '');
    link.href = url.pathname + url.search;
  }
}

function makeEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function displaySemesters(semesters) {
  const merged = new Map();
  for (const sem of semesters) {
    const key = sem.semester ? canonicalSemesterKey(sem.semester) : '';
    const label = sem.semester ? formatSemester(sem.semester, language) : '';
    if (!merged.has(key)) {
      merged.set(key, {
        key,
        label,
        raw: sem.semester,
        parsed: parseSemesterSeason(sem.semester),
        courses: [],
        earnedHundredths: 0,
        inProgressHundredths: 0,
        plannedHundredths: 0,
      });
    }
    const bucket = merged.get(key);
    for (const course of sem.courses) {
      bucket.courses.push(course);
      const units = Math.round(course.credits * 100);
      if (course.status === 'earned') bucket.earnedHundredths += units;
      else if (course.status === 'in_progress') bucket.inProgressHundredths += units;
      else bucket.plannedHundredths += units;
    }
  }
  return [...merged.values()]
    .sort((left, right) => {
      if (!left.raw && right.raw) return 1;
      if (left.raw && !right.raw) return -1;
      if (left.parsed && right.parsed) {
        return (left.parsed.year - right.parsed.year) || (left.parsed.order - right.parsed.order);
      }
      return left.label.localeCompare(right.label, undefined, { numeric: true, sensitivity: 'base' });
    })
    .map(bucket => {
      const earnedCredits = bucket.earnedHundredths / 100;
      const inProgressCredits = bucket.inProgressHundredths / 100;
      const totalCredits = (bucket.earnedHundredths + bucket.inProgressHundredths + bucket.plannedHundredths) / 100;
      return {
        semester: bucket.label,
        courses: bucket.courses,
        earnedCredits,
        inProgressCredits,
        totalCredits,
        earnedRatio: totalCredits > 0 ? earnedCredits / totalCredits : 0,
        inProgressRatio: totalCredits > 0 ? inProgressCredits / totalCredits : 0,
      };
    });
}

function render() {
  const summary = computeCreditSummary(state.courses, state.targetCredits);
  const unit = t('creditsUnit');
  const summaryEl = $('degree-summary');
  if (summaryEl) {
    summaryEl.textContent = formatDegreeSummary(
      summary.courseCount,
      formatCredits(summary.totalCredits),
      language,
    );
  }

  $('metric-total').textContent = formatCredits(summary.totalCredits);
  $('metric-count').textContent = `${summary.courseCount} · ${unit}`;
  $('metric-earned').textContent = formatCredits(summary.earnedCredits);
  const pct = Math.round(summary.earnedRatio * 100);
  $('metric-earned-pct').textContent = `${pct}%`;
  $('metric-planned').textContent = formatCredits(summary.uncompletedCredits);
  $('metric-planned-split').textContent =
    `${t('inProgressShort')} ${formatCredits(summary.inProgressCredits)} · ${t('plannedShort')} ${formatCredits(summary.plannedCredits)}`;

  targetInput.value = summary.targetCredits !== null ? formatCredits(summary.targetCredits) : '';
  if (summary.targetCredits === null) {
    $('metric-target-note').textContent = t('targetUnset');
  } else if (summary.remainingToTarget === 0) {
    $('metric-target-note').textContent = t('targetMet');
  } else {
    $('metric-target-note').textContent = t('remaining', { n: formatCredits(summary.remainingToTarget) });
  }

  $('overall-progress-track').setAttribute('aria-valuenow', String(pct));
  $('bar-earned').style.width = `${(summary.earnedRatio * 100).toFixed(2)}%`;
  $('bar-in-progress').style.width = `${(summary.inProgressRatio * 100).toFixed(2)}%`;
  $('bar-planned').style.width = `${(summary.plannedRatio * 100).toFixed(2)}%`;
  const denom = summary.targetCredits !== null ? summary.targetCredits : summary.totalCredits;
  $('overall-progress-text').textContent = denom > 0
    ? `${formatCredits(summary.earnedCredits)} / ${formatCredits(denom)} ${unit} (${pct}%)`
    : `0 ${unit}`;

  $('legend-earned').textContent = `${t('earnedShort')} ${formatCredits(summary.earnedCredits)}`;
  $('legend-in-progress').textContent = `${t('inProgressShort')} ${formatCredits(summary.inProgressCredits)}`;
  $('legend-planned').textContent = `${t('plannedShort')} ${formatCredits(summary.plannedCredits)}`;

  const semesters = displaySemesters(summary.semesters);

  // Populate localized semester suggestions from user's own entries
  const suggestions = document.createDocumentFragment();
  const seenSuggestions = new Set();
  for (const sem of semesters) {
    if (!sem.semester || seenSuggestions.has(sem.semester)) continue;
    seenSuggestions.add(sem.semester);
    const option = document.createElement('option');
    option.value = sem.semester;
    suggestions.append(option);
  }
  datalist.replaceChildren(suggestions);

  const selectedFilter = filterSelect.value;
  if (!semesters.length) {
    semesterList.replaceChildren(makeEl('p', 'empty', t('empty')));
    return;
  }

  const fragment = document.createDocumentFragment();
  let visibleCount = 0;
  for (const sem of semesters) {
    const visibleCourses = selectedFilter === 'all'
      ? sem.courses
      : sem.courses.filter(course => course.status === selectedFilter);
    if (!visibleCourses.length) continue;
    visibleCount += visibleCourses.length;

    const card = makeEl('article', 'semester-card');
    const head = makeEl('div', 'semester-head');
    head.append(
      makeEl('h3', '', sem.semester || t('unassignedSemester')),
      makeEl('span', 'semester-totals', `${t('earnedShort')} ${formatCredits(sem.earnedCredits)} / ${formatCredits(sem.totalCredits)} ${unit}`),
    );
    const track = makeEl('div', 'progress-track progress-track--sm');
    track.setAttribute('aria-hidden', 'true');
    const fillEarned = makeEl('span', 'progress-fill progress-fill--earned');
    fillEarned.style.width = `${(sem.earnedRatio * 100).toFixed(2)}%`;
    const fillProg = makeEl('span', 'progress-fill progress-fill--in_progress');
    fillProg.style.width = `${(sem.inProgressRatio * 100).toFixed(2)}%`;
    track.append(fillEarned, fillProg);

    const ul = makeEl('ul', 'item-list');
    for (const course of visibleCourses) {
      const li = makeEl('li', 'item');
      li.dataset.courseId = course.id;

      const info = makeEl('div');
      const titleRow = makeEl('div');
      titleRow.append(makeEl('span', `course-badge course-badge--${course.status}`, t(`status_${course.status}`)));
      if (course.code) titleRow.append(makeEl('span', 'course-code', course.code));
      titleRow.append(makeEl('strong', '', course.name));

      const metaParts = [`${formatCredits(course.credits)} ${unit}`];
      if (course.grade) metaParts.push(course.grade);
      info.append(titleRow, makeEl('div', 'course-meta', metaParts.join(' · ')));

      const actions = makeEl('div', 'item-actions');
      const toggle = makeEl('button', 'secondary', t(course.status === 'earned' ? 'markPlanned' : 'markEarned'));
      toggle.type = 'button';
      toggle.dataset.action = 'toggle';
      const edit = makeEl('button', 'secondary', t('edit'));
      edit.type = 'button';
      edit.dataset.action = 'edit';
      const remove = makeEl('button', 'danger', t('remove'));
      remove.type = 'button';
      remove.dataset.action = 'remove';
      actions.append(toggle, edit, remove);

      li.append(info, actions);
      ul.append(li);
    }

    card.append(head, track, ul);
    fragment.append(card);
  }

  if (!visibleCount) {
    semesterList.replaceChildren(makeEl('p', 'empty', t('emptyFiltered')));
    return;
  }
  semesterList.replaceChildren(fragment);
}

function resetEditor() {
  editingId = null;
  form.reset();
  submitBtn.textContent = t('addCourse');
  cancelBtn.hidden = true;
}

function loadWorkspace() {
  resetEditor();
  undoSnapshot = null;
  undoBtn.hidden = true;
  syncNavLinks();
  try {
    state = store().read();
    report('');
  } catch {
    state = { targetCredits: null, courses: [] };
    report(t('readError'), true);
  }
  render();
}

targetForm.addEventListener('submit', event => {
  event.preventDefault();
  const raw = targetInput.value.trim();
  if (!raw) {
    if (saveState({ ...state, targetCredits: null })) {
      report(t('targetCleared'));
      render();
    }
    return;
  }
  const parsed = parseTargetCredits(raw);
  if (parsed === null) {
    targetInput.setCustomValidity(t('targetInvalid'));
    targetInput.reportValidity();
    report(t('targetInvalid'), true);
    return;
  }
  targetInput.setCustomValidity('');
  if (saveState({ ...state, targetCredits: parsed })) {
    report(t('targetSaved'));
    render();
  }
});
targetInput.addEventListener('input', () => targetInput.setCustomValidity(''));

form.addEventListener('submit', event => {
  event.preventDefault();
  const name = $('course-name').value.trim();
  if (!name) {
    $('course-name').setCustomValidity(t('nameRequired'));
    $('course-name').reportValidity();
    return;
  }
  const credits = parseCredits($('course-credits').value);
  if (credits === null) {
    $('course-credits').setCustomValidity(t('creditsInvalid'));
    $('course-credits').reportValidity();
    return;
  }

  const record = {
    id: editingId ?? newId(),
    name,
    code: $('course-code').value.trim(),
    credits,
    semester: $('course-semester').value.trim(),
    status: $('course-status').value,
    grade: $('course-grade').value.trim(),
  };

  const nextCourses = editingId === null
    ? [...state.courses, record]
    : state.courses.map(item => item.id === editingId ? record : item);

  const wasEditing = editingId !== null;
  if (!saveState({ ...state, courses: nextCourses })) return;
  resetEditor();
  render();
  report(t(wasEditing ? 'saved' : 'added'));
  $('course-name').focus();
});

$('course-name').addEventListener('input', () => $('course-name').setCustomValidity(''));
$('course-credits').addEventListener('input', () => $('course-credits').setCustomValidity(''));
cancelBtn.addEventListener('click', () => {
  resetEditor();
  report('');
  $('course-name').focus();
});
filterSelect.addEventListener('change', render);

undoBtn.addEventListener('click', () => {
  if (!undoSnapshot) return;
  if (saveState(undoSnapshot)) {
    report(t('restored'));
    render();
  }
});

semesterList.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const id = button.closest('[data-course-id]')?.dataset.courseId;
  const course = state.courses.find(item => item.id === id);
  if (!course) return;

  switch (button.dataset.action) {
    case 'toggle': {
      const nextStatus = course.status === 'earned' ? 'planned' : 'earned';
      const nextCourses = state.courses.map(item => item.id === id ? { ...item, status: nextStatus } : item);
      if (saveState({ ...state, courses: nextCourses })) {
        report(t('statusUpdated'));
        render();
      }
      break;
    }
    case 'edit':
      editingId = id;
      $('course-name').value = course.name;
      $('course-code').value = course.code;
      $('course-credits').value = formatCredits(course.credits);
      $('course-semester').value = formatSemester(course.semester, language);
      $('course-status').value = course.status;
      $('course-grade').value = course.grade;
      submitBtn.textContent = t('saveCourse');
      cancelBtn.hidden = false;
      report('');
      $('course-name').focus();
      break;
    case 'remove': {
      const nextCourses = state.courses.filter(item => item.id !== id);
      if (saveState({ ...state, courses: nextCourses }, { trackUndo: true })) {
        if (editingId === id) resetEditor();
        report(t('removed'));
        render();
        undoBtn.focus();
      }
      break;
    }
  }
});

schoolPicker.addEventListener('change', () => {
  const url = new URL(location.href);
  if (schoolPicker.value) url.searchParams.set('school', schoolPicker.value);
  else url.searchParams.set('school', '');
  history.replaceState(null, '', url);
  loadWorkspace();
});

async function init() {
  const requested = entrySchool(requestedSchool());
  try {
    const response = await fetch(`/campus/schools?lang=${encodeURIComponent(language)}`);
    if (response.ok) {
      const groups = new Map();
      for (const school of visibleSchools(await response.json(), requested)) {
        if (!groups.has(school.region)) {
          const group = document.createElement('optgroup');
          group.label = regionName(school.region);
          groups.set(school.region, group);
          schoolPicker.append(group);
        }
        groups.get(school.region).append(new Option(schoolName(school), school.id));
        if (school.id === requested) schoolPicker.value = requested;
      }
    }
  } catch {
    // Degree tracker works completely offline in the personal workspace.
  }
  loadWorkspace();
}

init();
