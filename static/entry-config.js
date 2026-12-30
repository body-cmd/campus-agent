// Only discovery is restricted. Explicit school links and personal workspaces stay valid.
export const entry = Object.freeze({
  defaultSchool: 'gdut',
  defaultCampus: '大学城',
  campusEnglish: 'University Town',
  publicSchools: Object.freeze(['gdut']),
});

export function entrySchool(preference, query = location.search) {
  const params = new URLSearchParams(query);
  if (params.has('school')) return params.get('school');
  if (params.has('draft')) return '';
  return entry.publicSchools.includes(preference) ? preference : entry.defaultSchool;
}

export function visibleSchools(items, current) {
  return items.filter(s => entry.publicSchools.includes(s.id) || s.id === current);
}
