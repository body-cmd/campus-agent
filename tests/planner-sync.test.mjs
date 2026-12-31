import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlannerSync } from '../static/planner-sync.js';
import { deletionUndo } from '../static/planner-store.js';

const planner = '/api/planner';
const personalDeadlines = `${planner}/personal/deadlines`;
const deadline = title => ({ id: title, title, dueDate: '', category: '作业', completed: false });
const section = (scope, name, revision, items) => ({ scope, section: name, revision, items });
const deadlines = (revision, items) => section('personal', 'deadlines', revision, items);
const deadlineAddress = { scope: 'personal', section: 'deadlines' };

function fixture() {
  const queued = [];
  const readers = [];
  const listeners = new Set();
  const changes = [];
  const sync = createPlannerSync({
    fetch(path, options) {
      const { promise, resolve, reject } = Promise.withResolvers();
      const request = {
        path, method: options.method,
        body: options.body && JSON.parse(options.body),
        reply: (data, status = 200) => resolve(Response.json(data, { status })),
        disconnect: () => reject(new TypeError('Network disconnected')),
      };
      const reader = readers.shift();
      if (reader) reader(request);
      else queued.push(request);
      return promise;
    },
    onState(state) {
      for (const listen of listeners) listen(state);
    },
    onChange(change) { changes.push(change); },
  });

  async function next(method, path = planner) {
    const request = queued.shift() ?? await new Promise(resolve => { readers.push(resolve); });
    assert.equal(request.method, method);
    if (path !== null) assert.equal(request.path, path);
    return request;
  }

  async function open(sections = [], username = 'alice') {
    const opening = sync.open(username);
    (await next('GET')).reply({ username, sections });
    assert.equal(await opening, true);
  }

  function until(predicate) {
    const state = sync.getState();
    if (predicate(state)) return Promise.resolve(state);
    return new Promise(resolve => {
      const listen = nextState => {
        if (predicate(nextState)) {
          listeners.delete(listen);
          resolve(nextState);
        }
      };
      listeners.add(listen);
    });
  }

  return { sync, next, open, until, changes };
}

test('identical edits on two devices accept the latest revision without a conflict', async () => {
  const { sync, next, open, until } = fixture();
  await open();
  const store = sync.store('personal', 'deadlines');
  const item = deadline('Math');
  store.write([item]);
  const current = deadlines(3, [Object.fromEntries(Object.entries(item).reverse())]);
  (await next('PUT', personalDeadlines)).reply({ detail: 'revision_conflict', current }, 409);
  await until(state => !state.saving);
  assert.deepEqual(sync.getState().conflicts, []);
  assert.equal(sync.hasPending(), false);
  store.write([]);
  const put = await next('PUT', personalDeadlines);
  assert.equal(put.body.revision, 3);
  put.reply(deadlines(4, []));
  await until(state => !state.pending);
});

test('a refresh clears an existing conflict only when the ordered lists match', async () => {
  const { sync, next, open, until, changes } = fixture();
  await open();
  const items = [deadline('Math'), deadline('Art')];
  sync.store('personal', 'deadlines').write(items);
  const current = deadlines(1, [...items].reverse());
  (await next('PUT', personalDeadlines)).reply({ detail: 'revision_conflict', current }, 409);
  await until(state => !state.saving);
  assert.deepEqual(sync.getState().conflicts, [deadlineAddress]);
  const refresh = sync.refresh();
  (await next('GET')).reply({ username: 'alice', sections: [deadlines(2, items)] });
  await refresh;
  assert.equal(sync.hasPending(), false);
  assert.deepEqual(sync.getState().remote, []);
  assert.deepEqual(changes, []);
});

test('a revision-only refresh advances the next save without prompting for an update', async () => {
  const { sync, next, open, until } = fixture();
  const items = [deadline('Math')];
  await open([deadlines(1, items)]);
  const store = sync.store('personal', 'deadlines');
  const refresh = sync.refresh();
  (await next('GET')).reply({ username: 'alice', sections: [deadlines(3, items)] });
  await refresh;
  assert.deepEqual(sync.getState().remote, []);
  store.write([]);
  const put = await next('PUT', personalDeadlines);
  assert.equal(put.body.revision, 3);
  put.reply(deadlines(4, []));
  await until(state => !state.pending);
});

test('local edits matching a staged update need no additional save', async () => {
  const { sync, next, open } = fixture();
  await open([deadlines(1, [deadline('Math')])]);
  const refresh = sync.refresh();
  (await next('GET')).reply({ username: 'alice', sections: [deadlines(2, [])] });
  await refresh;
  sync.store('personal', 'deadlines').write([]);
  assert.equal(sync.hasPending(), false);
  assert.deepEqual(sync.getState().remote, []);
});

test('undo during an in-flight clear restores deadlines against the acknowledged revision', async () => {
  const { sync, next, open, until } = fixture();
  const original = [deadline('Math'), deadline('English')];
  await open([deadlines(5, original)]);
  const store = sync.store('personal', 'deadlines');
  const button = new EventTarget();
  const saved = deletionUndo(store, button, items => {
    store.write(items);
    saved([], items);
  }, assert.fail);
  store.write([]);
  saved(original, []);
  const clear = await next('PUT', personalDeadlines);
  assert.deepEqual(clear.body.items, []);
  button.dispatchEvent(new Event('click'));
  assert.deepEqual(store.read(), original);
  clear.reply(deadlines(6, []));
  const restore = await next('PUT', personalDeadlines);
  assert.deepEqual(restore.body, { username: 'alice', revision: 6, items: original });
  restore.reply(deadlines(7, original));
  await until(state => !state.pending);
  assert.deepEqual(sync.getState().conflicts, []);
  assert.equal(button.hidden, true);
});

test('rapid edits are visible immediately and use each acknowledged section revision', async () => {
  const { sync, next, open, until } = fixture();
  const bookmarks = section('mit', 'bookmarks', 7, ['https://mit.edu/']);
  await open([deadlines(3, [deadline('Old task')]), bookmarks]);
  const store = sync.store('', 'deadlines');
  const first = [deadline('First edit')];
  store.write(first);
  const firstPut = await next('PUT', personalDeadlines);
  assert.deepEqual(firstPut.body, { username: 'alice', revision: 3, items: first });

  store.write([deadline('Intermediate edit')]);
  const newest = [deadline('Latest edit')];
  store.write(newest);
  const favorites = sync.store('mit', 'bookmarks');
  const newestFavorites = ['https://mit.edu/', 'https://libraries.mit.edu/'];
  favorites.write(newestFavorites);
  assert.deepEqual(store.read(), newest);
  assert.deepEqual(favorites.read(), newestFavorites);
  assert.equal(sync.hasPending(), true);
  assert.equal(sync.close(), false);

  firstPut.reply(deadlines(4, first));
  const remaining = new Map([
    [personalDeadlines, deadlines(5, newest)],
    [`${planner}/mit/bookmarks`, { ...bookmarks, revision: 8, items: newestFavorites }],
  ]);
  while (remaining.size) {
    const put = await next('PUT', null);
    const saved = remaining.get(put.path);
    assert.ok(saved, `Unexpected write to ${put.path}`);
    assert.deepEqual(put.body, { username: 'alice', revision: saved.revision - 1, items: saved.items });
    put.reply(saved);
    remaining.delete(put.path);
  }
  await until(state => !state.pending);
  assert.deepEqual(store.read(), newest);
  assert.deepEqual(sync.store('mit', 'deadlines').read(), []);
});

test('a conflict retains local edits until an explicit choice, and keeping local checks the reported remote revision', async () => {
  const { sync, next, open, until, changes } = fixture();
  await open([deadlines(1, [deadline('Starting task')])]);
  const store = sync.store('personal', 'deadlines');
  const local = [deadline('My new task')];
  store.write(local);
  const remote = deadlines(2, [deadline('Another device task')]);
  (await next('PUT', personalDeadlines)).reply({ detail: 'revision_conflict', current: remote }, 409);
  await until(state => state.conflicts.length);
  assert.deepEqual(sync.getState().conflicts, [deadlineAddress]);
  assert.deepEqual(store.read(), local);
  assert.equal(sync.applyRemote(), 0);
  assert.equal(sync.resolveConflict('personal', 'deadlines', 'local'), true);

  const keepLocal = await next('PUT', personalDeadlines);
  assert.deepEqual(keepLocal.body, { username: 'alice', revision: 2, items: local });
  const newerRemote = deadlines(3, [deadline('Newer other device task')]);
  keepLocal.reply({ detail: 'revision_conflict', current: newerRemote }, 409);
  await until(state => state.conflicts.length);
  assert.equal(sync.resolveConflict('personal', 'deadlines', 'remote'), true);
  assert.equal(sync.hasPending(), false);
  assert.throws(() => store.write(local), /section changed/);
  assert.deepEqual(store.read(), newerRemote.items);
  assert.deepEqual(changes, [deadlineAddress]);
});

test('refresh runs after an in-flight save and stages newer clean data until it is applied', async () => {
  const { sync, next, open, changes } = fixture();
  const starting = deadlines(4, [deadline('Starting task')]);
  await open([starting]);
  const store = sync.store('personal', 'deadlines');
  const local = [deadline('New local task')];
  store.write(local);
  const put = await next('PUT', personalDeadlines);
  const refreshing = sync.refresh();
  put.reply(deadlines(5, local));
  (await next('GET')).reply({ username: 'alice', sections: [starting] });
  assert.equal(await refreshing, true);
  assert.deepEqual(store.read(), local);
  assert.deepEqual(sync.getState().remote, []);

  const newer = deadlines(6, [deadline('New remote task')]);
  const checking = sync.refresh();
  (await next('GET')).reply({ username: 'alice', sections: [newer] });
  assert.equal(await checking, true);
  assert.deepEqual(sync.getState().remote, [deadlineAddress]);
  assert.deepEqual(store.read(), local);
  assert.deepEqual(changes, []);
  assert.equal(sync.applyRemote(), 1);
  assert.deepEqual(store.read(), newer.items);
  assert.deepEqual(changes, [deadlineAddress]);
});

test('a refresh that finds a newer revision preserves edits made while the pull was running', async () => {
  const { sync, next, open } = fixture();
  await open([deadlines(1, [deadline('Starting task')])]);
  const store = sync.store('personal', 'deadlines');
  const firstRefresh = sync.refresh();
  const pull = await next('GET');
  const local = [deadline('Local edit during refresh')];
  store.write(local);
  pull.reply({ username: 'alice', sections: [deadlines(2, [deadline('Earlier remote edit')])] });
  await firstRefresh;
  assert.deepEqual(sync.getState().conflicts, [deadlineAddress]);
  assert.deepEqual(store.read(), local);

  const secondRefresh = sync.refresh();
  const latest = deadlines(3, [deadline('Latest remote edit')]);
  (await next('GET')).reply({ username: 'alice', sections: [latest] });
  await secondRefresh;
  assert.deepEqual(store.read(), local);
  sync.resolveConflict('personal', 'deadlines', 'remote');
  assert.deepEqual(store.read(), latest.items);
});

test('retry recovers a lost save response and saves the newer queued edit against the confirmed revision', async () => {
  const { sync, next, open, until } = fixture();
  await open();
  const store = sync.store('personal', 'deadlines');
  const first = deadline('First edit');
  store.write([first]);
  const put = await next('PUT', personalDeadlines);
  const local = [deadline('Next edit')];
  store.write(local);
  put.disconnect();
  await until(state => state.error === 'network_error');
  assert.deepEqual(store.read(), local);
  assert.equal(sync.hasPending(), true);

  const retry = sync.retry();
  const saved = Object.fromEntries(Object.entries(first).reverse());
  (await next('GET')).reply({ username: 'alice', sections: [deadlines(1, [saved])] });
  assert.equal(await retry, true);
  const retryPut = await next('PUT', personalDeadlines);
  assert.deepEqual(retryPut.body, { username: 'alice', revision: 1, items: local });
  retryPut.reply(deadlines(2, local));
  await until(state => !state.pending);
  assert.equal(sync.getState().error, null);
  assert.deepEqual(store.read(), local);
});

test('an account change pauses pending edits until the same user reauthenticates', async () => {
  const { sync, next, open, until } = fixture();
  await open();
  const store = sync.store('personal', 'deadlines');
  const aliceItems = [deadline('Alice task')];
  store.write(aliceItems);
  const put = await next('PUT', personalDeadlines);
  assert.equal(put.body.username, 'alice');
  put.reply({ detail: 'account_changed' }, 409);
  await until(state => state.phase === 'expired');
  assert.equal(sync.hasPending(), true);
  assert.equal(sync.close(), false);
  assert.equal(await sync.open('bob'), false);
  assert.equal(await sync.retry(), false);
  assert.throws(() => store.read(), /unavailable/);

  const wrongAccount = sync.open('alice');
  const bobItems = [deadline('Bob task')];
  (await next('GET')).reply({ username: 'bob', sections: [deadlines(1, bobItems)] });
  assert.equal(await wrongAccount, false);
  assert.equal(sync.getState().phase, 'expired');
  const unauthorized = sync.open('alice');
  (await next('GET')).reply({ detail: 'unauthenticated' }, 401);
  assert.equal(await unauthorized, false);
  assert.equal(sync.getState().phase, 'expired');
  await open();
  assert.deepEqual(store.read(), aliceItems);
  const resumed = await next('PUT', personalDeadlines);
  assert.deepEqual(resumed.body, { username: 'alice', revision: 0, items: aliceItems });
  resumed.reply(deadlines(1, aliceItems));
  await until(state => !state.pending);

  assert.equal(sync.close(), true);
  await open([deadlines(1, bobItems)], 'bob');
  assert.deepEqual(sync.store('personal', 'deadlines').read(), bobItems);
  assert.throws(() => store.write(aliceItems), /unavailable/);
});

test('retry loads the account workspace after an unsuccessful initial pull', async () => {
  const { sync, next } = fixture();
  const initial = sync.open('alice');
  (await next('GET')).disconnect();
  assert.equal(await initial, false);
  assert.equal(sync.getState().phase, 'error');
  assert.throws(() => sync.store('personal', 'deadlines'), /unavailable/);

  const retry = sync.retry();
  const saved = deadlines(1, [deadline('Account task')]);
  (await next('GET')).reply({ username: 'alice', sections: [saved] });
  assert.equal(await retry, true);
  assert.deepEqual(sync.store('personal', 'deadlines').read(), saved.items);
});

test('a new account workspace never adopts a previous account’s in-flight load', async () => {
  const { sync, next, open } = fixture();
  const previous = sync.open('alice');
  const previousPull = await next('GET');
  assert.throws(() => sync.store('personal', 'deadlines'), /unavailable/);

  await open([], 'bob');
  assert.equal(await previous, false);
  previousPull.reply({ username: 'alice', sections: [deadlines(1, [deadline('Alice task')])] });
  const refresh = sync.refresh();
  (await next('GET')).reply({ username: 'bob', sections: [] });
  await refresh;
  assert.equal(sync.getState().username, 'bob');
  assert.deepEqual(sync.store('personal', 'deadlines').read(), []);
});

test('device import queues a confirmed empty section and skips newer or occupied sections', async () => {
  const { sync, next, open, until } = fixture();
  const task = { id: 'homework', title: 'Homework', dueDate: '', category: '作业', completed: false };
  await open([section('mit', 'bookmarks', 2, []), section('mit', 'deadlines', 1, [task])]);
  const refresh = sync.refresh();
  (await next('GET')).reply({ username: 'alice', sections: [deadlines(1, [deadline('Remote task')])] });
  await refresh;

  const bookmarks = ['https://mit.edu/'];
  assert.deepEqual(sync.importLocal([
    deadlines(0, [deadline('Guest task')]),
    section('mit', 'deadlines', 0, [{ ...task, title: 'Guest homework' }]),
    section('mit', 'bookmarks', 0, bookmarks),
  ]), { queued: 1, skipped: 2 });
  const put = await next('PUT', `${planner}/mit/bookmarks`);
  assert.deepEqual(put.body, { username: 'alice', revision: 2, items: bookmarks });
  assert.equal(sync.discardPending(), false);
  put.disconnect();
  await until(state => state.error === 'network_error');
  assert.equal(sync.discardPending(), true);
  assert.deepEqual(sync.store('mit', 'bookmarks').read(), []);
  assert.deepEqual(sync.getState().remote, [deadlineAddress]);
  assert.equal(sync.close(), true);
});

test('timetables cannot enter account sync through a store or guest import', async () => {
  const { sync, open } = fixture();
  const entries = ['personal', 'gdut', 'mit'].map(scope => section(scope, 'timetable', 1, [{ id:'private', name:'数学', weekday:1, start:'09:00', end:'10:00' }]));
  await open(entries);
  for (const { scope } of entries) assert.throws(() => sync.store(scope, 'timetable'), /Device-only/);
  assert.deepEqual(sync.importLocal(entries), { queued: 0, skipped: 3 });
  assert.equal(sync.hasPending(), false);
});
