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
