export function plannerStore(storage, school, section) {
  const scope = school || 'personal';
  const key = `campus-agent:planner:v1:${scope}:${section}`;
  return {
    read() {
      const data = JSON.parse(storage.getItem(key) ?? '[]');
      if (!Array.isArray(data)) throw new Error('Invalid planner storage');
      return data;
    },
    write(data) {
      storage.setItem(key, JSON.stringify(data));
    },
  };
}

// Course and task records have scalar fields. Server responses can reorder keys.
function sameEntries(current, expected) {
  return current.length === expected.length && current.every((entry, index) => {
    const saved = expected[index];
    return Object.keys(entry).length === Object.keys(saved).length &&
      Object.keys(saved).every(key => Object.hasOwn(entry, key) && entry[key] === saved[key]);
  });
}

export function checkSnapshot(store, expected, compare) {
  try {
    const current = store.read();
    if (compare) current.sort(compare);
    return sameEntries(current, expected) ? null : 'changed';
  } catch {
    return 'readFailed';
  }
}

export function deletionUndo(store, button, restore, reportError) {
  let pending = null;
  function saved(before, after) {
    pending = after.length < before.length ? { before, after } : null;
    button.hidden = !pending;
  }
  button.addEventListener('click', () => {
    if (!pending) return;
    const problem = checkSnapshot(store, pending.after);
    if (problem) {
      if (problem === 'changed') {
        pending = null;
        button.hidden = true;
      }
      reportError(problem);
      return;
    }
    // The normal save path clears pending on success. Failed writes remain retryable.
    restore(pending.before);
  });
  return saved;
}
