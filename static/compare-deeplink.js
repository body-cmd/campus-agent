// Pure client-side deep link helpers for Day 60 dual-school compare (/campus/{id}#compare-title).
// Zero backend changes, zero external requests.

function findSchoolId(raw, validIds) {
  if (typeof raw !== 'string') return '';
  const slug = raw.trim().toLowerCase();
  if (!slug) return '';
  for (const id of validIds) {
    if (String(id).toLowerCase() === slug) return id;
  }
  return '';
}

export function resolveComparePair(search, schools, defaultA = '') {
  const list = Array.isArray(schools) ? schools : [];
  const validIds = list.map(s => (typeof s === 'string' ? s : s?.id)).filter(Boolean);
  if (!validIds.length) {
    return { schoolA: '', schoolB: '', fromDeepLink: false };
  }

  const params = new URLSearchParams(search || '');
  const matchedA = findSchoolId(params.get('schoolA'), validIds);
  const matchedB = findSchoolId(params.get('schoolB'), validIds);
  const fallbackA = findSchoolId(defaultA, validIds) || validIds[0];
  const schoolA = matchedA || fallbackA;

  let schoolB = matchedB && matchedB !== schoolA ? matchedB : '';
  if (!schoolB) {
    if (schoolA !== 'scut' && validIds.includes('scut')) schoolB = 'scut';
    else if (schoolA !== 'pku' && validIds.includes('pku')) schoolB = 'pku';
    else schoolB = validIds.find(id => id !== schoolA) || '';
  }

  return {
    schoolA,
    schoolB,
    fromDeepLink: Boolean(matchedA || matchedB),
  };
}

export function buildCompareDeepLink(origin, pathname, schoolA, schoolB) {
  const baseOrigin = String(origin || '').replace(/\/+$/, '');
  const path = String(pathname || '/').startsWith('/') ? String(pathname || '/') : `/${pathname}`;
  const a = String(schoolA || '').trim();
  const b = String(schoolB || '').trim();
  if (!a || !b) return `${baseOrigin}${path}#compare-title`;
  const params = new URLSearchParams({ schoolA: a, schoolB: b });
  return `${baseOrigin}${path}?${params.toString()}#compare-title`;
}
