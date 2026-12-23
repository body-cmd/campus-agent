// Pure client-side search & region/province filtering helpers for /schools (Day 61).
// Zero backend calls, zero DOM dependency, directly unit-testable.

export function normalizeAtlasQuery(value) {
  return String(value || '').trim().toLowerCase();
}

export function schoolSearchHaystack(school) {
  if (!school || typeof school !== 'object') return '';
  const parts = [
    school.name,
    school.english_name,
    school.display_name,
    school.id,
  ];
  if (Array.isArray(school.aliases)) parts.push(...school.aliases);
  if (school.names && typeof school.names === 'object') parts.push(...Object.values(school.names));
  return parts.filter(Boolean).join(' ').toLowerCase();
}

export function listAtlasPlaces(schools, region = '') {
  if (!Array.isArray(schools)) return [];
  const filtered = region ? schools.filter(s => s?.region === region) : schools;
  return [...new Set(filtered.map(s => s?.area?.name).filter(Boolean))];
}

export function filterAtlasSchools(schools, criteria = {}) {
  if (!Array.isArray(schools)) return [];
  const query = normalizeAtlasQuery(criteria.query);
  const region = String(criteria.region || '').trim();
  const place = String(criteria.place || '').trim();

  return schools.filter((school) => {
    if (!school || typeof school !== 'object') return false;
    if (region && school.region !== region) return false;
    if (place && school.area?.name !== place) return false;
    if (query && !schoolSearchHaystack(school).includes(query)) return false;
    return true;
  });
}
