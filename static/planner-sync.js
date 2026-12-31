const EMPTY_SECTION = { revision: 0, items: [] };
const NETWORK_ERROR = 'network_error';

function isSectionSnapshot(value) {
  return typeof value?.scope === 'string' && typeof value.section === 'string'
    && Number.isSafeInteger(value.revision) && value.revision >= 0 && Array.isArray(value.items);
}

function sameJson(left, right) {
  if (left === right) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object'
      || Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length
    && keys.every(key => Object.hasOwn(right, key) && sameJson(left[key], right[key]));
}

export function createPlannerSync({
  fetch: fetchImpl = (url, options) => globalThis.fetch(url, options),
  onState = () => {},
  onChange = () => {},
} = {}) {
  let active = null;

  function getSection(workspace, scope, section) {
    const key = `${scope}/${section}`;
    let record = workspace.sections.get(key);
    if (!record) {
      // Keep the visible base until the user accepts a staged remote revision.
      record = { scope, section, base: EMPTY_SECTION, remote: null, draft: null, attempted: null, error: null, view: 0 };
      workspace.sections.set(key, record);
    }
    return record;
  }

  function hasPending() {
    if (!active) return false;
    for (const record of active.sections.values()) {
      if (record.draft !== null) return true;
    }
    return false;
  }

  function address({ scope, section }) {
    return { scope, section };
  }

  function getState() {
    const state = {
      username: active?.username ?? null,
      phase: active?.phase ?? 'idle',
      pending: false,
      saving: active?.saving ?? false,
      error: active?.pullError ?? null,
      conflicts: [],
      remote: [],
    };
    if (!active) return state;
    for (const record of active.sections.values()) {
      if (record.draft !== null) state.pending = true;
      if (record.remote) {
        const list = record.draft === null ? state.remote : state.conflicts;
        list.push(address(record));
      }
      state.error ??= record.error;
    }
    return state;
  }

  function notify(changed = []) {
    onState(getState());
    for (const record of changed) onChange(address(record));
  }

  async function request(path, method, body) {
    let status = 0;
    try {
      const options = {
        method, credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(15_000),
      };
      if (body) {
        options.headers = { 'Content-Type': 'application/json' };
        options.body = JSON.stringify(body);
      }
      const response = await fetchImpl(path, options);
      status = response.status;
      if (status === 401) return { status };
      const data = await response.json();
      if (response.ok) return { status, data };
      const error = typeof data?.detail === 'string' ? data.detail : status === 422 ? 'invalid_input' : NETWORK_ERROR;
      return { status, error, current: data?.current };
    } catch {
      return { status, error: NETWORK_ERROR };
    }
  }

  function expired(result) {
    return result.status === 401 || (result.status === 409 && result.error === 'account_changed');
  }

  function acknowledge(record, snapshot, sent) {
    record.base = snapshot;
    record.remote = null;
    if (record.draft === sent) record.draft = null;
    record.attempted = null;
    record.error = null;
  }

  function stage(record, snapshot) {
    // Only the revision changed from the editor's perspective.
    if (sameJson(snapshot.items, record.draft ?? record.base.items)) {
      acknowledge(record, snapshot, record.draft);
      return;
    }
    // A response can be lost after a commit. Recognize that exact PUT before
    // treating the revision as another device's update.
    if (record.attempted && snapshot.revision === record.base.revision + 1
        && sameJson(snapshot.items, record.attempted)) {
      acknowledge(record, snapshot, record.attempted);
      return;
    }
    record.remote = snapshot;
    record.attempted = null;
    record.error = null;
  }

  async function pull(workspace, pending) {
    const result = await request('/api/planner', 'GET');
    if (workspace !== active) return;
    const data = result.data;
    const username = data?.username;
    let loaded = false;
    if (expired(result) || (typeof username === 'string' && username !== workspace.username)) {
      workspace.phase = 'expired';
    } else if (username === workspace.username && Array.isArray(data?.sections) && data.sections.every(isSectionSnapshot)) {
      for (const snapshot of data.sections) {
        if (snapshot.section === 'timetable') continue;
        const record = getSection(workspace, snapshot.scope, snapshot.section);
        if (!workspace.loaded) record.base = snapshot;
        else if (snapshot.revision > (record.remote ?? record.base).revision) stage(record, snapshot);
      }
      if (pending.resume) {
        for (const record of workspace.sections.values()) record.error = null;
      }
      workspace.loaded = true;
      workspace.phase = 'ready';
      loaded = true;
    } else if (workspace.phase === 'loading') {
      workspace.phase = 'error';
    }
    workspace.pullError = loaded || workspace.phase === 'expired' ? null : result.error ?? NETWORK_ERROR;
    workspace.pull = null;
    pending.resolve(loaded);
    notify();
  }

  async function save(workspace, record) {
    const sent = record.draft;
    const revision = record.base.revision;
    const path = `/api/planner/${encodeURIComponent(record.scope)}/${encodeURIComponent(record.section)}`;
    workspace.saving = true;
    notify();
    const result = await request(path, 'PUT', { username: workspace.username, revision, items: sent });
    workspace.saving = false;

    const snapshot = result.data ?? result.current;
    const matches = isSectionSnapshot(snapshot) && snapshot.scope === record.scope && snapshot.section === record.section;
    if (expired(result)) {
      workspace.phase = 'expired';
      workspace.pullError = null;
      workspace.pull?.resolve(false);
      workspace.pull = null;
    } else if (result.data && matches && snapshot.revision === revision + 1) {
      acknowledge(record, snapshot, sent);
    } else if (result.status === 409 && result.error === 'revision_conflict' && matches) {
      stage(record, snapshot);
    } else {
      const uncertain = !result.status || result.status >= 500 || (result.status >= 200 && result.status < 300);
      record.attempted = uncertain ? sent : null;
      record.error = result.error === 'revision_conflict' ? NETWORK_ERROR : result.error ?? NETWORK_ERROR;
    }
    notify();
  }

  function nextSave(workspace) {
    for (const record of workspace.sections.values()) {
      if (record.draft !== null && !record.remote && !record.error) return record;
    }
    return null;
  }

  async function drain(workspace) {
    try {
      // A pull waits for the current PUT. Edits made while pulling retain
      // their previous base revision until that pull has been processed.
      while (workspace === active) {
        if (workspace.pull) {
          await pull(workspace, workspace.pull);
          continue;
        }
        const record = workspace.phase === 'ready' && nextSave(workspace);
        if (!record) break;
        await save(workspace, record);
      }
    } finally {
      workspace.running = false;
    }
  }

  function run(workspace) {
    if (workspace !== active || workspace.running) return;
    workspace.running = true;
    void drain(workspace);
  }

  function queuePull(workspace, resume = false) {
    if (workspace.pull) {
      workspace.pull.resume ||= resume;
      return workspace.pull.done;
    }
    let resolve;
    const done = new Promise(settle => { resolve = settle; });
    workspace.pull = { done, resolve, resume };
    run(workspace);
    return done;
  }

  function open(username) {
    if (active && active.username === username) {
      if (active.phase === 'ready') return Promise.resolve(true);
      if (active.phase === 'loading') return active.pull.done;
    } else {
      if (hasPending()) return Promise.resolve(false);
      active?.pull?.resolve(false);
      active = {
        username, sections: new Map(), loaded: false, phase: 'loading',
        pull: null, pullError: null, saving: false, running: false,
      };
    }
    active.phase = 'loading';
    active.pullError = null;
    const done = queuePull(active, true);
    notify();
    return done;
  }

  function close() {
    if (hasPending()) return false;
    active?.pull?.resolve(false);
    active = null;
    notify();
    return true;
  }

  function refresh() {
    return active?.phase === 'ready' ? queuePull(active) : Promise.resolve(false);
  }

  function retry() {
    if (active?.phase === 'error') return open(active.username);
    return active?.phase === 'ready' ? queuePull(active, true) : Promise.resolve(false);
  }

  function store(scope, section) {
    if (section === 'timetable') throw new Error('Device-only timetable');
    const workspace = active;
    if (workspace?.phase !== 'ready') throw new Error('Planner workspace is unavailable');
    const record = getSection(workspace, scope || 'personal', section);
    // A mounted editor may still be based on the list before an explicit apply.
    let view = record.view;
    function checkWorkspace() {
      if (workspace !== active || workspace.phase !== 'ready') throw new Error('Planner workspace is unavailable');
    }
    return {
      read() {
        checkWorkspace();
        view = record.view;
        return structuredClone(record.draft ?? record.base.items);
      },
      write(items) {
        checkWorkspace();
        if (view !== record.view) throw new Error('Planner section changed');
        if (!Array.isArray(items)) throw new TypeError('Invalid planner items');
        record.draft = structuredClone(items);
        if (record.remote && sameJson(record.remote.items, record.draft)) {
          acknowledge(record, record.remote, record.draft);
        }
        notify();
        run(workspace);
      },
    };
  }

  function adoptRemote(record) {
    if (record.remote) record.base = record.remote;
    record.remote = null;
    record.attempted = null;
    record.error = null;
  }

  function applyRemote() {
    if (active?.phase !== 'ready') return 0;
    const changed = [];
    for (const record of active.sections.values()) {
      if (record.draft !== null || !record.remote) continue;
      adoptRemote(record);
      record.view++;
      changed.push(record);
    }
    if (changed.length) notify(changed);
    return changed.length;
  }

  function resolveConflict(scope, section, choice) {
    const workspace = active;
    if (workspace?.phase !== 'ready' || (choice !== 'local' && choice !== 'remote')) return false;
    const record = getSection(workspace, scope, section);
    if (!record.remote || record.draft === null) return false;
    adoptRemote(record);
    if (choice === 'remote') {
      record.draft = null;
      record.view++;
      notify([record]);
    } else {
      notify();
      run(workspace);
    }
    return true;
  }

  function importLocal(entries) {
    const workspace = active;
    if (workspace?.phase !== 'ready') return { queued: 0, skipped: entries.length };
    const changed = [];
    for (const { scope, section, items } of entries) {
      if (section === 'timetable') continue;
      const record = getSection(workspace, scope, section);
      if (!items.length || record.draft !== null || record.remote || record.base.items.length) continue;
      record.draft = structuredClone(items);
      record.view++;
      changed.push(record);
    }
    if (changed.length) {
      notify(changed);
      run(workspace);
    }
    return { queued: changed.length, skipped: entries.length - changed.length };
  }

  function discardPending() {
    if (!active) return true;
    if (active.saving) return false;
    const changed = [];
    for (const record of active.sections.values()) {
      if (record.draft === null) continue;
      adoptRemote(record);
      record.draft = null;
      record.view++;
      changed.push(record);
    }
    if (changed.length) notify(active.phase === 'ready' ? changed : []);
    return true;
  }

  return { open, close, getState, store, refresh, retry, applyRemote, resolveConflict, importLocal, discardPending, hasPending };
}
