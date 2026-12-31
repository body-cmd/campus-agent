import { canonicalCourse } from './course-model.js';

export function plannerStore(storage, school, section) {
  const scope = school || 'personal';
  const legacy = `campus-agent:planner:v1:${scope}:${section}`;
  const local = section === 'timetable';
  const key = local ? `campus-agent:planner:v2:${scope}:timetable` : legacy;
  return {
    read() {
      const current = storage.getItem(key);
      const previous = local && current == null ? storage.getItem(legacy) : null;
      const data = JSON.parse(current ?? previous ?? '[]');
      if (!Array.isArray(data)) throw new Error('Invalid planner storage');
      if (previous != null) {
        const migrated = data.map(c => canonicalCourse(c));
        // Never discard the only readable copy on a quota or permissions error.
        try {
          storage.setItem(key, JSON.stringify(migrated));
          storage.removeItem?.(legacy);
        } catch { /* Still allow viewing and exporting the old timetable. */ }
        return migrated;
      }
      return data;
    },
    write(data) {
      storage.setItem(key, JSON.stringify(local ? data.map(c => canonicalCourse(c)) : data));
    },
  };
}

// Course and task records have scalar fields. Server responses can reorder keys.
function sameEntries(current, expected) {
  return current.length === expected.length && current.every((entry, index) => {
    const saved = expected[index];
    return Object.keys(entry).length === Object.keys(saved).length &&
      Object.keys(saved).every(key => Object.hasOwn(entry, key) && (entry[key] === saved[key] || (Array.isArray(entry[key]) && JSON.stringify(entry[key]) === JSON.stringify(saved[key]))));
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
