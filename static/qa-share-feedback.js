// Client-only deep link helpers and localStorage answer feedback for Day 50.
// Zero backend changes, zero data uploaded, zero external requests.

export const FEEDBACK_KEY = 'campus-agent:answer-feedback:v1';

export function resolveDeepLinkSchool(search, validSchools) {
  const params = new URLSearchParams(search || '');
  const raw = params.get('school');
  if (typeof raw !== 'string') return '';
  const slug = raw.trim().toLowerCase();
  if (!slug) return '';
  if (validSchools instanceof Map) {
    if (validSchools.has(slug)) return slug;
    for (const id of validSchools.keys()) {
      if (String(id).toLowerCase() === slug) return id;
    }
    return '';
  }
  if (validSchools instanceof Set) {
    if (validSchools.has(slug)) return slug;
    for (const id of validSchools) {
      if (String(id).toLowerCase() === slug) return id;
    }
    return '';
  }
  if (Array.isArray(validSchools)) {
    const match = validSchools.find(id => String(id).toLowerCase() === slug);
    return match || '';
  }
  return '';
}

export function buildSchoolDeepLink(origin, schoolId) {
  const base = `${String(origin || '').replace(/\/+$/, '')}/`;
  const id = String(schoolId || '').trim();
  return id ? `${base}?school=${encodeURIComponent(id)}` : base;
}

export function readFeedbackStore(storage = globalThis.localStorage) {
  const empty = { votes: {}, totals: { up: 0, down: 0 } };
  if (!storage) return empty;
  try {
    const raw = storage.getItem(FEEDBACK_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return empty;
    const votes = parsed.votes && typeof parsed.votes === 'object' ? { ...parsed.votes } : {};
    const up = Number.isFinite(parsed.totals?.up) && parsed.totals.up >= 0 ? Math.floor(parsed.totals.up) : 0;
    const down = Number.isFinite(parsed.totals?.down) && parsed.totals.down >= 0 ? Math.floor(parsed.totals.down) : 0;
    return { votes, totals: { up, down } };
  } catch {
    return empty;
  }
}

export function writeFeedbackStore(storage, store) {
  if (!storage) return false;
  try {
    storage.setItem(FEEDBACK_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

export function recordAnswerFeedback(storage, answerId, vote) {
  if (!answerId || (vote !== 'up' && vote !== 'down')) {
    return readFeedbackStore(storage);
  }
  const store = readFeedbackStore(storage);
  const prev = store.votes[answerId] || null;
  if (prev === vote) {
    // Clicking the active vote again cleanly clears it.
    delete store.votes[answerId];
    store.totals[prev] = Math.max(0, store.totals[prev] - 1);
  } else {
    if (prev === 'up' || prev === 'down') {
      store.totals[prev] = Math.max(0, store.totals[prev] - 1);
    }
    store.votes[answerId] = vote;
    store.totals[vote] += 1;
  }
  writeFeedbackStore(storage, store);
  return store;
}

export function hashAnswerId(question, answer) {
  const input = `${String(question || '').trim()}\n---\n${String(answer || '').trim()}`;
  let h = 5381;
  for (let i = 0; i < input.length; i += 1) {
    h = ((h << 5) + h + input.charCodeAt(i)) >>> 0;
  }
  return `a_${h.toString(36)}`;
}

export function copyTextSafe(text, nav = globalThis.navigator) {
  if (nav?.clipboard?.writeText) {
    return nav.clipboard.writeText(text).then(() => true).catch(() => false);
  }
  return Promise.resolve(false);
}

export function mountFeedbackBar(container, answerId, options = {}) {
  if (!container || !answerId) return null;
  const storage = options.storage ?? globalThis.localStorage;
  const zh = String(options.language || 'zh-CN').toLowerCase().startsWith('zh');

  const wrap = document.createElement('div');
  wrap.className = 'answer-feedback';
  wrap.setAttribute('role', 'group');
  wrap.setAttribute('aria-label', zh ? '回答反馈' : 'Answer feedback');
  wrap.dataset.answerId = answerId;

  const upBtn = document.createElement('button');
  upBtn.type = 'button';
  upBtn.className = 'fb-btn';
  upBtn.dataset.vote = 'up';

  const downBtn = document.createElement('button');
  downBtn.type = 'button';
  downBtn.className = 'fb-btn';
  downBtn.dataset.vote = 'down';

  const note = document.createElement('small');
  note.className = 'fb-note';
  note.textContent = zh ? '仅存本机' : 'Local only';

  function render() {
    const store = readFeedbackStore(storage);
    const active = store.votes[answerId] || null;

    upBtn.setAttribute('aria-pressed', active === 'up' ? 'true' : 'false');
    upBtn.classList.toggle('is-active', active === 'up');
    upBtn.replaceChildren(
      document.createTextNode(zh ? '有帮助 ' : 'Helpful '),
      Object.assign(document.createElement('span'), { className: 'fb-count', textContent: String(store.totals.up) }),
    );

    downBtn.setAttribute('aria-pressed', active === 'down' ? 'true' : 'false');
    downBtn.classList.toggle('is-active', active === 'down');
    downBtn.replaceChildren(
      document.createTextNode(zh ? '没帮助 ' : 'Not helpful '),
      Object.assign(document.createElement('span'), { className: 'fb-count', textContent: String(store.totals.down) }),
    );
  }

  upBtn.addEventListener('click', () => {
    recordAnswerFeedback(storage, answerId, 'up');
    render();
  });
  downBtn.addEventListener('click', () => {
    recordAnswerFeedback(storage, answerId, 'down');
    render();
  });

  render();
  wrap.append(upBtn, downBtn, note);
  container.append(wrap);
  return wrap;
}

export function extractAnswerPlainText(answerItem, fallbackText = '') {
  const bodyEl = answerItem?.querySelector?.('.message-body');
  const raw = typeof bodyEl?.innerText === 'string' && bodyEl.innerText.trim()
    ? bodyEl.innerText
    : (typeof bodyEl?.textContent === 'string' && bodyEl.textContent.trim() ? bodyEl.textContent : fallbackText);
  return String(raw || '').trim();
}

export function mountCopyAnswerButton(feedbackBar, answerText, options = {}) {
  if (!feedbackBar) return null;
  const doc = options.document ?? globalThis.document;
  const nav = options.navigator ?? globalThis.navigator;
  const lang = String(options.language || 'zh-CN').toLowerCase();
  const labels = lang === 'zh-tw'
    ? { idle: '複製', copied: '已複製', fail: '複製失敗，請手動複製', failTitle: '無法存取剪貼簿，請手動選取回答文字複製' }
    : lang.startsWith('zh')
      ? { idle: '复制', copied: '已复制', fail: '复制失败，请手动复制', failTitle: '无法访问剪贴板，请手动选中回答文字复制' }
      : { idle: 'Copy', copied: 'Copied', fail: 'Copy failed — select manually', failTitle: 'Clipboard unavailable; select answer text to copy manually' };

  const btn = doc.createElement('button');
  btn.type = 'button';
  btn.className = 'copy-answer-btn';
  btn.textContent = labels.idle;
  btn.setAttribute('aria-live', 'polite');

  let resetTimer = 0;
  btn.addEventListener('click', async () => {
    const text = extractAnswerPlainText(options.answerItem, answerText);
    const ok = text ? await copyTextSafe(text, nav) : false;
    clearTimeout(resetTimer);
    btn.classList.toggle('is-copied', ok);
    btn.classList.toggle('is-failed', !ok);
    btn.dataset.copyState = ok ? 'copied' : 'failed';
    if (ok) {
      btn.dataset.lastCopiedText = text;
      btn.textContent = labels.copied;
      btn.removeAttribute?.('title');
      resetTimer = setTimeout(() => {
        btn.classList.remove('is-copied', 'is-failed');
        btn.textContent = labels.idle;
        delete btn.dataset.copyState;
      }, 2200);
    } else {
      btn.textContent = labels.fail;
      btn.setAttribute('title', labels.failTitle);
      resetTimer = setTimeout(() => {
        btn.classList.remove('is-copied', 'is-failed');
        btn.textContent = labels.idle;
        btn.removeAttribute?.('title');
        delete btn.dataset.copyState;
      }, 3200);
    }
  });

  const note = feedbackBar.querySelector('.fb-note');
  if (note) feedbackBar.insertBefore(btn, note);
  else feedbackBar.append(btn);
  return btn;
}
