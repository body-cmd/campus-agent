import {robustFetch} from './fetch-utils.js';
import { translate } from './i18n.js';
import { accountCopy } from './account-copy.js';
import { createPlannerSync } from './planner-sync.js';

const t = (key, vars) => translate(accountCopy, key, vars);

async function accountRequest(action, data) {
  const options = { signal: AbortSignal.timeout(12000) };
  if (data) {
    options.method = 'POST';
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(data);
  }
  const response = await robustFetch(`/api/account${action ? `/${action}` : ''}`, options);
  const result = await response.json();
  if (!response.ok) throw new Error(typeof result.detail === 'string' ? result.detail : 'invalid_input');
  return result;
}

export function mountAccount({ onWorkspace, readGuest, scopeLabel, selectedScope, hasDraft }) {
  const byId = id => document.getElementById(`account-${id}`);
  const form = byId('form');
  const usernameField = form.elements.username;
  const passwordField = form.elements.password;
  const access = byId('access');
  const status = byId('status');
  const message = byId('message');
  const conflicts = byId('conflicts');
  const panel = document.getElementById('planner-panels');
  const privacy = document.getElementById('planner-privacy');
  const guestPrivacy = privacy.textContent;
  for (const node of document.querySelectorAll('[data-account-copy]')) node.textContent = t(node.dataset.accountCopy);

  let initialized = false;
  let busy = false;
  let guest = false;
  let workspace = null;
  let redrawQueued = false;

  function redraw() {
    if (redrawQueued) return;
    redrawQueued = true;
    queueMicrotask(() => {
      redrawQueued = false;
      if (workspace !== null) onWorkspace();
    });
  }

  function showMessage(text, error = false) {
    message.textContent = text;
    message.toggleAttribute('data-error', error);
  }

  function describeError(error) {
    const code = error.message;
    return Object.hasOwn(accountCopy['zh-CN'], code) ? t(code) : t('offline');
  }

  function mayReplaceDraft() {
    return !hasDraft() || window.confirm(t('drafts'));
  }

  function render(state) {
    const { username, phase, pending, error, remote } = state;
    const ready = phase === 'ready';
    const expired = phase === 'expired';
    const visibleGuest = guest && phase === 'idle';
    const nextWorkspace = ready ? username : visibleGuest ? '' : null;
    if (workspace !== nextWorkspace) {
      workspace = nextWorkspace;
      if (workspace !== null) redraw();
    }
    panel.hidden = workspace === null;
    privacy.textContent = ready ? t('privacy') : guestPrivacy;
    const statusKey = visibleGuest ? 'guest' : expired ? 'expired' : error || phase === 'error' ? 'offline'
      : ready ? (pending ? 'saving' : remote.length ? 'waiting' : 'ready') : 'opening';
    const summary = ready && state.conflicts.length ? t('pending') : t(statusKey, { username });
    if (status.textContent !== summary) status.textContent = summary;
    const wasHidden = access.hidden;
    access.hidden = !visibleGuest && !expired;
    if (expired && (wasHidden || pending && !usernameField.readOnly)) {
      access.open = true;
      usernameField.value = username;
    }
    usernameField.readOnly = expired && pending;
    byId('register').hidden = expired && pending;
    byId('login').disabled = busy;
    byId('register').disabled = busy;
    byId('logout').hidden = !(ready || phase === 'error' || expired);
    byId('logout').disabled = busy || pending;
    byId('refresh').hidden = !ready;
    byId('import').hidden = !ready;
    byId('import').disabled = busy || pending || Boolean(error);
    byId('apply').hidden = !ready || !remote.length;
    byId('retry').hidden = initialized && phase !== 'error' && !(ready && error);
    byId('retry').disabled = busy;
    byId('discard').hidden = !pending || !(error || expired || state.conflicts.length);
    byId('discard').disabled = state.saving;
    renderConflicts(ready ? state.conflicts : []);
  }

  function renderConflicts(entries) {
    const key = JSON.stringify(entries);
    if (conflicts.dataset.key === key) return;
    conflicts.dataset.key = key;
    conflicts.replaceChildren();
    conflicts.hidden = !entries.length;
    for (const { scope, section } of entries) {
      const row = document.createElement('li');
      row.className = 'item';
      const description = document.createElement('span');
      description.textContent = t('conflict', { scope: scopeLabel(scope), section: t(section) });
      const actions = document.createElement('div');
      actions.className = 'item-actions';
      for (const choice of ['remote', 'local']) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'secondary';
        button.textContent = t(choice);
        button.dataset.resolve = choice;
        button.addEventListener('click', () => {
          if (choice === 'local' ? !window.confirm(t('replaceConfirm')) : !mayReplaceDraft()) return;
          sync.resolveConflict(scope, section, choice);
        });
        actions.append(button);
      }
      row.append(description, actions);
      conflicts.append(row);
    }
  }

  const sync = createPlannerSync({
    onState: render,
    onChange({ scope }) { if (scope === selectedScope()) redraw(); },
  });
  const repaint = () => render(sync.getState());

  async function initialize() {
    if (!mayReplaceDraft()) return;
    busy = true;
    repaint();
    try {
      const { username } = await accountRequest();
      initialized = true;
      guest = !username;
      if (username) await sync.open(username);
      showMessage('');
    } catch (error) {
      if (sync.getState().phase === 'idle') guest = true;
      showMessage(describeError(error), true);
    } finally {
      busy = false;
      repaint();
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !mayReplaceDraft()) return;
    const action = event.submitter?.id === 'account-register' ? 'register' : 'login';
    const username = usernameField.value.trim().toLowerCase();
    const password = passwordField.value;
    const state = sync.getState();
    if (state.pending && state.username !== username) {
      showMessage(t('same', { username: state.username }), true);
      return;
    }
    busy = true;
    try {
      repaint();
      const result = await accountRequest(action, { username, password });
      form.reset();
      access.open = false;
      guest = false;
      await sync.open(result.username);
      showMessage('');
    } catch (error) {
      showMessage(describeError(error), true);
    } finally {
      passwordField.value = '';
      busy = false;
      repaint();
    }
  });

  byId('logout').addEventListener('click', async () => {
    if (busy || sync.hasPending() || !mayReplaceDraft()) return;
    busy = true;
    panel.inert = true;
    repaint();
    try {
      await accountRequest('logout', { username: sync.getState().username });
      guest = true;
      sync.close();
      showMessage('');
    } catch (error) {
      if (error.message === 'account_changed') {
        sync.close();
        await initialize();
      } else {
        showMessage(describeError(error), true);
      }
    } finally {
      panel.inert = false;
      busy = false;
      repaint();
    }
  });

  byId('refresh').addEventListener('click', checkUpdates);
  byId('apply').addEventListener('click', () => {
    if (mayReplaceDraft()) sync.applyRemote();
  });
  byId('retry').addEventListener('click', () => initialized ? sync.retry() : initialize());
  byId('discard').addEventListener('click', () => {
    if (!window.confirm(t('discardConfirm')) || !mayReplaceDraft()) return;
    if (sync.discardPending()) showMessage('');
    else showMessage(t('pending'), true);
  });
  byId('import').addEventListener('click', async () => {
    if (busy || sync.hasPending() || !mayReplaceDraft()) return;
    busy = true;
    panel.inert = true;
    repaint();
    try {
      await sync.refresh();
      if (sync.getState().phase !== 'ready' || sync.getState().error) return;
      const entries = readGuest();
      if (!entries.length) showMessage(t('nothing'));
      else {
        const result = sync.importLocal(entries);
        showMessage(t('imported', result));
        redraw();
      }
    } catch (error) {
      showMessage(describeError(error), true);
    } finally {
      panel.inert = false;
      busy = false;
      repaint();
    }
  });

  async function checkUpdates() {
    if (!busy && !document.hidden && sync.getState().phase === 'ready') {
      await sync.refresh();
      if (!busy && !hasDraft()) sync.applyRemote();
    }
  }
  window.setInterval(checkUpdates, 15000);
  window.addEventListener('focus', checkUpdates);
  window.addEventListener('online', () => sync.retry());
  window.addEventListener('pageshow', event => { if (event.persisted) checkUpdates(); });
  window.addEventListener('beforeunload', event => {
    if (sync.hasPending()) {
      event.preventDefault();
      event.returnValue = '';
    }
  });

  return {
    initialize,
    store(scope, section) {
      return workspace ? sync.store(scope || 'personal', section) : null;
    },
  };
}
