// Pure client-side custom important dates module (Day 73).
// Persists strictly in localStorage: zero backend changes, zero accounts.

import { daysBetweenIso, localTodayIso } from './important-dates.js';

export const CUSTOM_DATES_STORAGE_KEY = 'campus-agent:custom-dates:v1';

let idSeq = 0;

function makeId() {
  return globalThis.crypto?.randomUUID?.()
    ?? `cd-${Date.now().toString(36)}-${++idSeq}`;
}

export function isValidIsoDate(iso) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function validateCustomDate(input, language = 'zh-CN') {
  const zh = String(language || 'zh-CN').toLowerCase().startsWith('zh');
  const title = String(input?.title ?? '').trim();
  const date = String(input?.date ?? '').trim();
  const note = String(input?.note ?? '').trim();

  if (!title) {
    return { ok: false, error: zh ? '请输入日子名称。' : 'Enter a title.' };
  }
  if (!date) {
    return { ok: false, error: zh ? '请选择或输入日期（YYYY-MM-DD）。' : 'Enter a date (YYYY-MM-DD).' };
  }
  if (!isValidIsoDate(date)) {
    return { ok: false, error: zh ? '日期格式非法，请使用有效的 YYYY-MM-DD 日期。' : 'Invalid date. Use a real YYYY-MM-DD date.' };
  }
  return { ok: true, error: null, value: { title, date, note } };
}

export function readCustomDates(storage) {
  if (!storage || typeof storage.getItem !== 'function') return [];
  try {
    const raw = storage.getItem(CUSTOM_DATES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(item => item && typeof item === 'object' && item.id && String(item.title || '').trim() && isValidIsoDate(item.date))
      .map(item => ({
        id: String(item.id),
        title: String(item.title).trim(),
        date: String(item.date).trim(),
        note: String(item.note ?? '').trim(),
      }));
  } catch {
    return [];
  }
}

export function writeCustomDates(storage, list) {
  const safe = Array.isArray(list) ? list : [];
  if (storage && typeof storage.setItem === 'function') {
    try {
      storage.setItem(CUSTOM_DATES_STORAGE_KEY, JSON.stringify(safe));
    } catch {
      // Ignore quota / private mode failures safely.
    }
  }
  return safe;
}

export function addCustomDate(storage, input, options = {}) {
  const checked = validateCustomDate(input, options.language);
  if (!checked.ok) return { ok: false, error: checked.error, items: readCustomDates(storage) };
  const idFactory = options.idFactory ?? makeId;
  const current = readCustomDates(storage);
  const record = { id: idFactory(), ...checked.value };
  const items = writeCustomDates(storage, [...current, record]);
  return { ok: true, error: null, record, items };
}

export function updateCustomDate(storage, id, input, options = {}) {
  const checked = validateCustomDate(input, options.language);
  if (!checked.ok) return { ok: false, error: checked.error, items: readCustomDates(storage) };
  const current = readCustomDates(storage);
  const idx = current.findIndex(item => item.id === id);
  if (idx === -1) {
    const zh = String(options.language || 'zh-CN').toLowerCase().startsWith('zh');
    return { ok: false, error: zh ? '未找到要编辑的日期记录。' : 'Entry not found.', items: current };
  }
  const updated = { id, ...checked.value };
  const next = current.map((item, i) => (i === idx ? updated : item));
  writeCustomDates(storage, next);
  return { ok: true, error: null, record: updated, items: next };
}

export function deleteCustomDate(storage, id) {
  const current = readCustomDates(storage);
  const next = current.filter(item => item.id !== id);
  writeCustomDates(storage, next);
  return next;
}

export function formatCountdownLabel(daysLeft, language = 'zh-CN') {
  const zh = String(language || 'zh-CN').toLowerCase().startsWith('zh');
  if (daysLeft === null || daysLeft === undefined || !Number.isFinite(daysLeft)) {
    return zh ? '待公布' : 'TBD';
  }
  if (daysLeft === 0) return zh ? '今天' : 'Today';
  if (daysLeft > 0) return zh ? `还有 ${daysLeft} 天` : `In ${daysLeft}d`;
  return zh ? `已过 ${Math.abs(daysLeft)} 天` : `${Math.abs(daysLeft)}d ago`;
}

export function mergeImportantDates(presetItems = [], customItems = [], todayIso = localTodayIso(), language = 'zh-CN') {
  const presets = Array.isArray(presetItems)
    ? presetItems.map(item => ({
        ...item,
        isCustom: false,
        countdownText: item.status === 'confirmed'
          ? formatCountdownLabel(item.daysLeft, language)
          : formatCountdownLabel(null, language),
      }))
    : [];

  const customs = Array.isArray(customItems)
    ? customItems
        .filter(item => item && isValidIsoDate(item.date))
        .map(item => {
          const daysLeft = daysBetweenIso(todayIso, item.date);
          return {
            id: item.id,
            label: item.title,
            date: item.date,
            displayDate: item.date,
            note: item.note || '',
            status: 'custom',
            isCustom: true,
            daysLeft,
            countdownText: formatCountdownLabel(daysLeft, language),
          };
        })
    : [];

  const all = [...customs, ...presets];
  return all.sort((a, b) => {
    const aHas = isValidIsoDate(a.date);
    const bHas = isValidIsoDate(b.date);
    if (aHas && !bHas) return -1;
    if (!aHas && bHas) return 1;
    if (!aHas && !bHas) return 0;

    const aPast = (a.daysLeft ?? 0) < 0;
    const bPast = (b.daysLeft ?? 0) < 0;
    if (aPast !== bPast) return aPast ? 1 : -1;
    if (aPast && bPast) return b.date.localeCompare(a.date);
    return a.date.localeCompare(b.date) || String(a.label || '').localeCompare(String(b.label || ''));
  });
}
