// Client-only Q&A history stored in localStorage for Day 51.
// Zero backend changes, zero data uploaded, zero external requests.

import { createFoldButton, readUiPrefs } from './qa-prefs.js';

export const QA_HISTORY_KEY = 'campus-agent:qa-history:v1';
export const MAX_QA_HISTORY = 30;

function normalizeItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const question = String(raw.question || '').trim();
  if (!question) return null;
  const schoolId = String(raw.schoolId || '').trim();
  const schoolName = String(raw.schoolName || '').trim();
  const askedAt = Number.isFinite(raw.askedAt) && raw.askedAt > 0 ? Math.floor(raw.askedAt) : Date.now();
  return { schoolId, schoolName, question, askedAt };
}

function dedupeKey(item) {
  return `${item.schoolId.toLowerCase()}\0${item.question}`;
}

export function readQaHistory(storage = globalThis.localStorage) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(QA_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    const out = [];
    for (const entry of parsed) {
      const item = normalizeItem(entry);
      if (!item) continue;
      const key = dedupeKey(item);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
      if (out.length >= MAX_QA_HISTORY) break;
    }
    return out;
  } catch {
    return [];
  }
}

function writeQaHistory(storage, items) {
  if (!storage) return false;
  try {
    storage.setItem(QA_HISTORY_KEY, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}

export function recordQaHistory(storage, entry, options = {}) {
  const max = Number.isFinite(options.max) && options.max > 0 ? Math.floor(options.max) : MAX_QA_HISTORY;
  const item = normalizeItem({
    ...entry,
    askedAt: Number.isFinite(entry?.askedAt) ? entry.askedAt : Date.now(),
  });
  const current = readQaHistory(storage);
  if (!item) return current;
  const key = dedupeKey(item);
  const next = [item, ...current.filter(existing => dedupeKey(existing) !== key)].slice(0, max);
  writeQaHistory(storage, next);
  return next;
}

export function clearQaHistory(storage = globalThis.localStorage) {
  if (storage) {
    try {
      storage.removeItem(QA_HISTORY_KEY);
    } catch {
      // Ignore storage removal errors in restricted environments.
    }
  }
  return [];
}

function labelsFor(language) {
  const lang = String(language || 'zh-CN').toLowerCase();
  if (lang === 'zh-tw') {
    return {
      title: '最近提問',
      clear: '清空歷史',
      cleared: '已清空歷史',
      allSchools: '全部 100 校',
    };
  }
  if (lang.startsWith('zh')) {
    return {
      title: '最近提问',
      clear: '清空历史',
      cleared: '已清空历史',
      allSchools: '全部 100 校',
    };
  }
  return {
    title: 'Recent questions',
    clear: 'Clear history',
    cleared: 'History cleared',
    allSchools: 'All 100 schools',
  };
}

export function mountQaHistory(container, options = {}) {
  if (!container) return { render() {}, showClearedToast() {} };
  const storage = options.storage ?? globalThis.localStorage;
  const text = labelsFor(options.language);
  const getSchoolLabel = typeof options.getSchoolLabel === 'function'
    ? options.getSchoolLabel
    : (schoolId, savedName) => savedName || schoolId || text.allSchools;
  const onSelect = typeof options.onSelect === 'function' ? options.onSelect : () => {};
  const onClear = typeof options.onClear === 'function' ? options.onClear : () => {};
  let toastTimer = 0;
  let showingCleared = false;

  function render() {
    const items = readQaHistory(storage);
    if (!items.length) {
      if (showingCleared) {
        container.hidden = false;
        const head = document.createElement('div');
        head.className = 'qa-history-head';
        const toast = document.createElement('span');
        toast.className = 'qa-history-toast';
        toast.setAttribute('role', 'status');
        toast.setAttribute('aria-live', 'polite');
        toast.textContent = text.cleared;
        head.append(toast);
        container.replaceChildren(head);
        return;
      }
      container.hidden = true;
      container.replaceChildren();
      return;
    }

    showingCleared = false;
    clearTimeout(toastTimer);
    container.hidden = false;

    const head = document.createElement('div');
    head.className = 'qa-history-head';

    const title = document.createElement('span');
    title.className = 'qa-history-title';
    title.textContent = `${text.title} (${items.length}/${MAX_QA_HISTORY})`;

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'qa-history-clear';
    if (options.clearBtnId) clearBtn.id = options.clearBtnId;
    clearBtn.textContent = text.clear;
    clearBtn.addEventListener('click', () => {
      clearQaHistory(storage);
      showClearedToast();
      onClear();
    });

    const list = document.createElement('div');
    list.className = 'qa-history-list';
    list.setAttribute('role', 'list');

    const foldBtn = createFoldButton(document, 'historyOpen', {
      collapse: text.title === 'Recent questions' ? 'Collapse' : '收起',
      expand: text.title === 'Recent questions' ? 'Expand' : '展开',
    }, {
      storage,
      className: 'qa-history-toggle',
      onSync: (open) => {
        list.hidden = !open;
        container.classList.toggle('is-collapsed', !open);
      },
    });

    head.append(title, foldBtn, clearBtn);

    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'qa-history-item';
      btn.setAttribute('role', 'listitem');
      btn.dataset.schoolId = item.schoolId;

      const schoolTag = document.createElement('span');
      schoolTag.className = 'qa-history-school';
      schoolTag.textContent = getSchoolLabel(item.schoolId, item.schoolName);

      const qText = document.createElement('span');
      qText.className = 'qa-history-text';
      qText.textContent = item.question;

      btn.title = `${schoolTag.textContent} · ${item.question}`;
      btn.append(schoolTag, qText);
      btn.addEventListener('click', () => onSelect(item));
      list.append(btn);
    }

    container.replaceChildren(head, list);
    list.hidden = !readUiPrefs(storage).historyOpen;
    container.classList.toggle('is-collapsed', list.hidden);
  }

  function showClearedToast() {
    showingCleared = true;
    clearTimeout(toastTimer);
    render();
    toastTimer = setTimeout(() => {
      showingCleared = false;
      render();
    }, 2400);
  }

  render();
  return { render, showClearedToast };
}
