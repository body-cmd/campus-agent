// Compare the last loaded revision before replacing an entry edited in another tab.
export function notebook(storage, school) {
  const key = 'campus-agent:notes:v1:' + (school || 'personal');
  function read() {
    const data = JSON.parse(storage.getItem(key) ?? '[]');
    if (!Array.isArray(data) || !data.every(item => item && typeof item.id === 'string' &&
      typeof item.name === 'string' && typeof item.body === 'string' &&
      Number.isSafeInteger(item.revision) && Number.isSafeInteger(item.focus))) {
      throw new Error('Invalid notebook');
    }
    return data;
  }
  function commit(previous, changes) {
    const entries = read();
    const index = previous ? entries.findIndex(item => item.id === previous.id) : -1;
    if (previous && entries[index]?.revision !== previous.revision) throw new Error('conflict');
    if (index >= 0) entries.splice(index, 1);
    let next = null;
    if (changes) {
      next = {
        id: previous?.id ?? crypto.getRandomValues(new Uint32Array(4)).join('-'),
        revision: (previous?.revision ?? 0) + 1,
        name: changes.name, body: changes.body, progress: changes.progress ?? null,
        ...(changes.deck ? {deck: changes.deck} : {}), focus: changes.focus, updated: Date.now(),
      };
      entries.unshift(next);
    }
    storage.setItem(key, JSON.stringify(entries));
    return next;
  }
  return {
    list(query = '') {
      const normalize = value => value.normalize('NFKC').toLowerCase();
      const needle = normalize(query.trim());
      return read().filter(item => !needle || normalize(item.name + '\n' + item.body).includes(needle));
    },
    save: commit,
    remove(previous) { commit(previous, null); },
    key,
  };
}
