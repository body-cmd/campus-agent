// Client-only UI visibility & collapse preferences stored in localStorage (Day 58).
// Only controls show/hide state — never alters feature logic, data, or backend requests.

export const UI_PREFS_KEY = 'campus-agent:ui-prefs:v1';

export const DEFAULT_UI_PREFS = Object.freeze({
  auxVisible: true,
  promptsOpen: false,
  historyOpen: true,
  relatedOpen: true,
  todayCampusOpen: true,
  importantDatesOpen: true,
});

export function readUiPrefs(storage = globalThis.localStorage) {
  const out = { ...DEFAULT_UI_PREFS };
  if (!storage) return out;
  try {
    const raw = storage.getItem(UI_PREFS_KEY);
    if (!raw) return out;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return out;
    for (const key of Object.keys(DEFAULT_UI_PREFS)) {
      if (typeof parsed[key] === 'boolean') out[key] = parsed[key];
    }
    return out;
  } catch {
    return out;
  }
}

export function setUiPref(key, value, storage = globalThis.localStorage) {
  const prefs = readUiPrefs(storage);
  if (Object.prototype.hasOwnProperty.call(DEFAULT_UI_PREFS, key)) {
    prefs[key] = Boolean(value);
  }
  if (storage) {
    try {
      storage.setItem(UI_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage write errors in restricted environments.
    }
  }
  return prefs;
}

export function applyAuxVisibility(doc = globalThis.document, storage = globalThis.localStorage) {
  const prefs = readUiPrefs(storage);
  if (doc?.body?.classList) {
    doc.body.classList.toggle('aux-hidden', !prefs.auxVisible);
  }
  return prefs;
}

export function createFoldButton(doc, prefKey, labels = {}, options = {}) {
  const storage = options.storage ?? globalThis.localStorage;
  const collapseLabel = labels.collapse || '收起';
  const expandLabel = labels.expand || '展开';
  const btn = doc.createElement('button');
  btn.type = 'button';
  btn.className = options.className ? `fold-toggle ${options.className}` : 'fold-toggle';
  btn.dataset.prefKey = prefKey;

  function sync() {
    const open = readUiPrefs(storage)[prefKey];
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.textContent = open ? collapseLabel : expandLabel;
    if (typeof options.onSync === 'function') options.onSync(open);
    return open;
  }

  btn.addEventListener('click', () => {
    const next = !readUiPrefs(storage)[prefKey];
    setUiPref(prefKey, next, storage);
    sync();
    if (typeof options.onToggle === 'function') options.onToggle(next);
  });

  sync();
  return btn;
}
