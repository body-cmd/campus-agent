import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlannerSync } from '../static/planner-sync.js';
import { deletionUndo } from '../static/planner-store.js';

const planner = '/api/planner';
const personalCourses = `${planner}/personal/timetable`;
const course = name => ({ id: name, name, weekday: 1, start: '09:00', end: '10:00', location: '' });
const section = (scope, name, revision, items) => ({ scope, section: name, revision, items });
const courses = (revision, items) => section('personal', 'timetable', revision, items);
const courseAddress = { scope: 'personal', section: 'timetable' };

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
  const store = sync.store('personal', 'timetable');
  const item = course('Math');
  store.write([item]);
  const current = courses(3, [Object.fromEntries(Object.entries(item).reverse())]);
  (await next('PUT', personalCourses)).reply({ detail: 'revision_conflict', current }, 409);
  await until(state => !state.saving);
  assert.deepEqual(sync.getState().conflicts, []);
  assert.equal(sync.hasPending(), false);
  store.write([]);
  const put = await next('PUT', personalCourses);
  assert.equal(put.body.revision, 3);
  put.reply(courses(4, []));
  await until(state => !state.pending);
});

test('a refresh clears an existing conflict only when the ordered lists match', async () => {
  const { sync, next, open, until, changes } = fixture();
  await open();
  const items = [course('Math'), course('Art')];
  sync.store('personal', 'timetable').write(items);
  const current = courses(1, [...items].reverse());
  (await next('PUT', personalCourses)).reply({ detail: 'revision_conflict', current }, 409);
  await until(state => !state.saving);
  assert.deepEqual(sync.getState().conflicts, [courseAddress]);
  const refresh = sync.refresh();
  (await next('GET')).reply({ username: 'alice', sections: [courses(2, items)] });
  await refresh;
  assert.equal(sync.hasPending(), false);
  assert.deepEqual(sync.getState().remote, []);
  assert.deepEqual(changes, []);
});

test('a revision-only refresh advances the next save without prompting for an update', async () => {
  const { sync, next, open, until } = fixture();
  const items = [course('Math')];
  await open([courses(1, items)]);
  const store = sync.store('personal', 'timetable');
  const refresh = sync.refresh();
  (await next('GET')).reply({ username: 'alice', sections: [courses(3, items)] });
  await refresh;
  assert.deepEqual(sync.getState().remote, []);
  store.write([]);
  const put = await next('PUT', personalCourses);
  assert.equal(put.body.revision, 3);
  put.reply(courses(4, []));
  await until(state => !state.pending);
});

test('local edits matching a staged update need no additional save', async () => {
  const { sync, next, open } = fixture();
  await open([courses(1, [course('Math')])]);
  const refresh = sync.refresh();
  (await next('GET')).reply({ username: 'alice', sections: [courses(2, [])] });
  await refresh;
  sync.store('personal', 'timetable').write([]);
  assert.equal(sync.hasPending(), false);
  assert.deepEqual(sync.getState().remote, []);
});

test('undo during an in-flight clear restores courses against the acknowledged revision', async () => {
  const { sync, next, open, until } = fixture();
  const original = [course('Math'), course('English')];
  await open([courses(5, original)]);
  const store = sync.store('personal', 'timetable');
  const button = new EventTarget();
  const saved = deletionUndo(store, button, items => {
    store.write(items);
    saved([], items);
  }, assert.fail);
  store.write([]);
  saved(original, []);
  const clear = await next('PUT', personalCourses);
  assert.deepEqual(clear.body.items, []);
  button.dispatchEvent(new Event('click'));
  assert.deepEqual(store.read(), original);
  clear.reply(courses(6, []));
  const restore = await next('PUT', personalCourses);
  assert.deepEqual(restore.body, { username: 'alice', revision: 6, items: original });
  restore.reply(courses(7, original));
  await until(state => !state.pending);
  assert.deepEqual(sync.getState().conflicts, []);
  assert.equal(button.hidden, true);
});

test('rapid edits are visible immediately and use each acknowledged section revision', async () => {
  const { sync, next, open, until } = fixture();
  const bookmarks = section('mit', 'bookmarks', 7, ['https://mit.edu/']);
  await open([courses(3, [course('Old course')]), bookmarks]);
  const store = sync.store('', 'timetable');
  const first = [course('First edit')];
  store.write(first);
  const firstPut = await next('PUT', personalCourses);
  assert.deepEqual(firstPut.body, { username: 'alice', revision: 3, items: first });

  store.write([course('Intermediate edit')]);
  const newest = [course('Latest edit')];
  store.write(newest);
  const favorites = sync.store('mit', 'bookmarks');
  const newestFavorites = ['https://mit.edu/', 'https://libraries.mit.edu/'];
  favorites.write(newestFavorites);
  assert.deepEqual(store.read(), newest);
  assert.deepEqual(favorites.read(), newestFavorites);
  assert.equal(sync.hasPending(), true);
  assert.equal(sync.close(), false);

  firstPut.reply(courses(4, first));
  const remaining = new Map([
    [personalCourses, courses(5, newest)],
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
  await open([courses(1, [course('Starting course')])]);
  const store = sync.store('personal', 'timetable');
  const local = [course('My new course')];
  store.write(local);
  const remote = courses(2, [course('Another device course')]);
  (await next('PUT', personalCourses)).reply({ detail: 'revision_conflict', current: remote }, 409);
  await until(state => state.conflicts.length);
  assert.deepEqual(sync.getState().conflicts, [courseAddress]);
  assert.deepEqual(store.read(), local);
  assert.equal(sync.applyRemote(), 0);
  assert.equal(sync.resolveConflict('personal', 'timetable', 'local'), true);

  const keepLocal = await next('PUT', personalCourses);
  assert.deepEqual(keepLocal.body, { username: 'alice', revision: 2, items: local });
  const newerRemote = courses(3, [course('Newer other device course')]);
  keepLocal.reply({ detail: 'revision_conflict', current: newerRemote }, 409);
  await until(state => state.conflicts.length);
  assert.equal(sync.resolveConflict('personal', 'timetable', 'remote'), true);
  assert.equal(sync.hasPending(), false);
  assert.throws(() => store.write(local), /section changed/);
  assert.deepEqual(store.read(), newerRemote.items);
  assert.deepEqual(changes, [courseAddress]);
});

test('refresh runs after an in-flight save and stages newer clean data until it is applied', async () => {
  const { sync, next, open, changes } = fixture();
  const starting = courses(4, [course('Starting course')]);
  await open([starting]);
  const store = sync.store('personal', 'timetable');
  const local = [course('New local course')];
  store.write(local);
  const put = await next('PUT', personalCourses);
  const refreshing = sync.refresh();
  put.reply(courses(5, local));
  (await next('GET')).reply({ username: 'alice', sections: [starting] });
  assert.equal(await refreshing, true);
  assert.deepEqual(store.read(), local);
  assert.deepEqual(sync.getState().remote, []);

  const newer = courses(6, [course('New remote course')]);
  const checking = sync.refresh();
  (await next('GET')).reply({ username: 'alice', sections: [newer] });
  assert.equal(await checking, true);
  assert.deepEqual(sync.getState().remote, [courseAddress]);
  assert.deepEqual(store.read(), local);
  assert.deepEqual(changes, []);
  assert.equal(sync.applyRemote(), 1);
  assert.deepEqual(store.read(), newer.items);
  assert.deepEqual(changes, [courseAddress]);
});

test('a refresh that finds a newer revision preserves edits made while the pull was running', async () => {
  const { sync, next, open } = fixture();
  await open([courses(1, [course('Starting course')])]);
  const store = sync.store('personal', 'timetable');
  const firstRefresh = sync.refresh();
  const pull = await next('GET');
  const local = [course('Local edit during refresh')];
  store.write(local);
  pull.reply({ username: 'alice', sections: [courses(2, [course('Earlier remote edit')])] });
  await firstRefresh;
  assert.deepEqual(sync.getState().conflicts, [courseAddress]);
  assert.deepEqual(store.read(), local);

  const secondRefresh = sync.refresh();
  const latest = courses(3, [course('Latest remote edit')]);
  (await next('GET')).reply({ username: 'alice', sections: [latest] });
  await secondRefresh;
  assert.deepEqual(store.read(), local);
  sync.resolveConflict('personal', 'timetable', 'remote');
  assert.deepEqual(store.read(), latest.items);
});

test('retry recovers a lost save response and saves the newer queued edit against the confirmed revision', async () => {
  const { sync, next, open, until } = fixture();
  await open();
  const store = sync.store('personal', 'timetable');
  const first = course('First edit');
  store.write([first]);
  const put = await next('PUT', personalCourses);
  const local = [course('Next edit')];
  store.write(local);
  put.disconnect();
  await until(state => state.error === 'network_error');
  assert.deepEqual(store.read(), local);
  assert.equal(sync.hasPending(), true);

  const retry = sync.retry();
  const saved = Object.fromEntries(Object.entries(first).reverse());
  (await next('GET')).reply({ username: 'alice', sections: [courses(1, [saved])] });
  assert.equal(await retry, true);
  const retryPut = await next('PUT', personalCourses);
  assert.deepEqual(retryPut.body, { username: 'alice', revision: 1, items: local });
  retryPut.reply(courses(2, local));
  await until(state => !state.pending);
  assert.equal(sync.getState().error, null);
  assert.deepEqual(store.read(), local);
});

test('an account change pauses pending edits until the same user reauthenticates', async () => {
  const { sync, next, open, until } = fixture();
  await open();
  const store = sync.store('personal', 'timetable');
  const aliceItems = [course('Alice course')];
  store.write(aliceItems);
  const put = await next('PUT', personalCourses);
  assert.equal(put.body.username, 'alice');
  put.reply({ detail: 'account_changed' }, 409);
  await until(state => state.phase === 'expired');
  assert.equal(sync.hasPending(), true);
  assert.equal(sync.close(), false);
  assert.equal(await sync.open('bob'), false);
  assert.equal(await sync.retry(), false);
  assert.throws(() => store.read(), /unavailable/);

  const wrongAccount = sync.open('alice');
  const bobItems = [course('Bob course')];
  (await next('GET')).reply({ username: 'bob', sections: [courses(1, bobItems)] });
  assert.equal(await wrongAccount, false);
  assert.equal(sync.getState().phase, 'expired');
  const unauthorized = sync.open('alice');
  (await next('GET')).reply({ detail: 'unauthenticated' }, 401);
  assert.equal(await unauthorized, false);
  assert.equal(sync.getState().phase, 'expired');
  await open();
  assert.deepEqual(store.read(), aliceItems);
  const resumed = await next('PUT', personalCourses);
  assert.deepEqual(resumed.body, { username: 'alice', revision: 0, items: aliceItems });
  resumed.reply(courses(1, aliceItems));
  await until(state => !state.pending);

  assert.equal(sync.close(), true);
  await open([courses(1, bobItems)], 'bob');
  assert.deepEqual(sync.store('personal', 'timetable').read(), bobItems);
  assert.throws(() => store.write(aliceItems), /unavailable/);
});

test('retry loads the account workspace after an unsuccessful initial pull', async () => {
  const { sync, next } = fixture();
  const initial = sync.open('alice');
  (await next('GET')).disconnect();
  assert.equal(await initial, false);
  assert.equal(sync.getState().phase, 'error');
  assert.throws(() => sync.store('personal', 'timetable'), /unavailable/);

  const retry = sync.retry();
  const saved = courses(1, [course('Account course')]);
  (await next('GET')).reply({ username: 'alice', sections: [saved] });
  assert.equal(await retry, true);
  assert.deepEqual(sync.store('personal', 'timetable').read(), saved.items);
});

test('a new account workspace never adopts a previous account’s in-flight load', async () => {
  const { sync, next, open } = fixture();
  const previous = sync.open('alice');
  const previousPull = await next('GET');
  assert.throws(() => sync.store('personal', 'timetable'), /unavailable/);

  await open([], 'bob');
  assert.equal(await previous, false);
  previousPull.reply({ username: 'alice', sections: [courses(1, [course('Alice course')])] });
  const refresh = sync.refresh();
  (await next('GET')).reply({ username: 'bob', sections: [] });
  await refresh;
  assert.equal(sync.getState().username, 'bob');
  assert.deepEqual(sync.store('personal', 'timetable').read(), []);
});

test('device import queues a confirmed empty section and skips newer or occupied sections', async () => {
  const { sync, next, open, until } = fixture();
  const task = { id: 'homework', title: 'Homework', dueDate: '', category: '作业', completed: false };
  await open([section('mit', 'bookmarks', 2, []), section('personal', 'deadlines', 1, [task])]);
  const refresh = sync.refresh();
  (await next('GET')).reply({ username: 'alice', sections: [courses(1, [course('Remote course')])] });
  await refresh;

  const bookmarks = ['https://mit.edu/'];
  assert.deepEqual(sync.importLocal([
    courses(0, [course('Guest course')]),
    section('personal', 'deadlines', 0, [{ ...task, title: 'Guest homework' }]),
    section('mit', 'bookmarks', 0, bookmarks),
  ]), { queued: 1, skipped: 2 });
  const put = await next('PUT', `${planner}/mit/bookmarks`);
  assert.deepEqual(put.body, { username: 'alice', revision: 2, items: bookmarks });
  assert.equal(sync.discardPending(), false);
  put.disconnect();
  await until(state => state.error === 'network_error');
  assert.equal(sync.discardPending(), true);
  assert.deepEqual(sync.store('mit', 'bookmarks').read(), []);
  assert.deepEqual(sync.getState().remote, [courseAddress]);
  assert.equal(sync.close(), true);
});
