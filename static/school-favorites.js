// Pure client-side favorite schools helper (Day 65).
// Persists strictly in localStorage: zero backend requests, zero accounts.

export const FAVORITES_STORAGE_KEY = 'campus-agent:favorite-schools';

function normalizeId(schoolId) {
  return String(schoolId ?? '').trim().toLowerCase();
}

function dedupeIds(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const id = normalizeId(raw);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export function readFavorites(storage) {
  if (!storage || typeof storage.getItem !== 'function') return [];
  try {
    const raw = storage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return dedupeIds(parsed);
  } catch {
    return [];
  }
}

export function writeFavorites(storage, ids) {
  const clean = dedupeIds(ids);
  if (!storage || typeof storage.setItem !== 'function') return clean;
  try {
    storage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota or private-mode errors safely.
  }
  return clean;
}

export function isFavorite(storage, schoolId) {
  const id = normalizeId(schoolId);
  if (!id) return false;
  return readFavorites(storage).includes(id);
}

export function addFavorite(storage, schoolId) {
  const id = normalizeId(schoolId);
  const current = readFavorites(storage);
  if (!id || current.includes(id)) return current;
  return writeFavorites(storage, [...current, id]);
}

export function removeFavorite(storage, schoolId) {
  const id = normalizeId(schoolId);
  const current = readFavorites(storage);
  if (!id || !current.includes(id)) return current;
  return writeFavorites(storage, current.filter(item => item !== id));
}

export function toggleFavorite(storage, schoolId) {
  const id = normalizeId(schoolId);
  const current = readFavorites(storage);
  if (!id) return { ids: current, favorited: false };
  if (current.includes(id)) {
    const ids = writeFavorites(storage, current.filter(item => item !== id));
    return { ids, favorited: false };
  }
  const ids = writeFavorites(storage, [...current, id]);
  return { ids, favorited: true };
}

export function getFavoriteSchools(schools, favoriteIds) {
  if (!Array.isArray(schools) || !Array.isArray(favoriteIds)) return [];
  const byId = new Map();
  for (const s of schools) {
    const id = normalizeId(s?.id);
    if (id && !byId.has(id)) byId.set(id, s);
  }
  const seen = new Set();
  const resolved = [];
  for (const rawId of favoriteIds) {
    const id = normalizeId(rawId);
    if (!id || seen.has(id)) continue;
    const match = byId.get(id);
    if (match) {
      seen.add(id);
      resolved.push(match);
    }
  }
  return resolved;
}

export function createStarSvg(filled) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('fav-star-icon');

  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M12 3.2l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.5l-5.2 2.8 1-5.8-4.3-4.1 5.9-.9L12 3.2z');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.8');
  path.setAttribute('stroke-linejoin', 'round');
  path.setAttribute('fill', filled ? 'currentColor' : 'none');
  svg.append(path);
  return svg;
}

export function updateFavoriteButton(btn, { schoolLabel, favorited, showText = false }) {
  if (!btn) return btn;
  const active = Boolean(favorited);
  btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  const label = active ? `取消收藏 ${schoolLabel}` : `收藏 ${schoolLabel}`;
  btn.setAttribute('aria-label', label);
  btn.title = label;
  btn.classList.toggle('is-favorited', active);
  const icon = createStarSvg(active);
  if (showText) {
    const text = document.createElement('span');
    text.textContent = active ? '已收藏' : '收藏';
    btn.replaceChildren(icon, text);
  } else {
    btn.replaceChildren(icon);
  }
  return btn;
}
