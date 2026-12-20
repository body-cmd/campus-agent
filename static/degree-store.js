export const COURSE_STATUSES = Object.freeze(['planned', 'in_progress', 'earned']);

export function roundCredits(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function parseCredits(raw) {
  const text = String(raw ?? '').trim().replace(',', '.');
  if (!text) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0 || value > 100) return null;
  return roundCredits(value);
}

export function parseTargetCredits(raw) {
  const text = String(raw ?? '').trim().replace(',', '.');
  if (!text) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0 || value > 1000) return null;
  return roundCredits(value);
}

export function degreeStorageKey(school) {
  const scope = school || 'personal';
  return `campus-agent:degree:v1:${scope}`;
}

export function normalizeCourse(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const name = typeof entry.name === 'string' ? entry.name.trim() : '';
  const credits = parseCredits(entry.credits);
  if (!name || credits === null) return null;
  const status = COURSE_STATUSES.includes(entry.status) ? entry.status : 'planned';
  const id = typeof entry.id === 'string' && entry.id.trim() ? entry.id.trim() : '';
  if (!id) return null;
  return {
    id,
    name,
    code: typeof entry.code === 'string' ? entry.code.trim() : '',
    credits,
    semester: typeof entry.semester === 'string' ? entry.semester.trim() : '',
    status,
    grade: typeof entry.grade === 'string' ? entry.grade.trim() : '',
  };
}

export function normalizeDegreeState(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { targetCredits: null, courses: [] };
  }
  const targetCredits = parseTargetCredits(raw.targetCredits);
  const courses = Array.isArray(raw.courses)
    ? raw.courses.map(normalizeCourse).filter(Boolean)
    : [];
  return { targetCredits, courses };
}

export function degreeStore(storage, school) {
  const key = degreeStorageKey(school);
  return {
    key,
    read() {
      const text = storage.getItem(key);
      if (text == null) return { targetCredits: null, courses: [] };
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Invalid degree storage');
      }
      return normalizeDegreeState(parsed);
    },
    write(state) {
      const normalized = normalizeDegreeState(state);
      storage.setItem(key, JSON.stringify(normalized));
      return normalized;
    },
  };
}

export function computeCreditSummary(courses, targetCredits = null) {
  const target = parseTargetCredits(targetCredits);
  let earnedHundredths = 0;
  let inProgressHundredths = 0;
  let plannedHundredths = 0;
  const bySemester = new Map();

  for (const raw of Array.isArray(courses) ? courses : []) {
    const course = normalizeCourse(raw);
    if (!course) continue;
    const units = Math.round(course.credits * 100);
    if (course.status === 'earned') earnedHundredths += units;
    else if (course.status === 'in_progress') inProgressHundredths += units;
    else plannedHundredths += units;

    const sem = course.semester;
    if (!bySemester.has(sem)) {
      bySemester.set(sem, {
        semester: sem,
        courses: [],
        earnedHundredths: 0,
        inProgressHundredths: 0,
        plannedHundredths: 0,
      });
    }
    const bucket = bySemester.get(sem);
    bucket.courses.push(course);
    if (course.status === 'earned') bucket.earnedHundredths += units;
    else if (course.status === 'in_progress') bucket.inProgressHundredths += units;
    else bucket.plannedHundredths += units;
  }

  const earnedCredits = earnedHundredths / 100;
  const inProgressCredits = inProgressHundredths / 100;
  const plannedCredits = plannedHundredths / 100;
  const uncompletedCredits = (inProgressHundredths + plannedHundredths) / 100;
  const totalCredits = (earnedHundredths + inProgressHundredths + plannedHundredths) / 100;

  const remainingToTarget = target !== null ? Math.max(0, roundCredits(target - earnedCredits)) : null;
  const denominator = target !== null ? target : totalCredits;
  const earnedRatio = denominator > 0 ? Math.min(1, earnedCredits / denominator) : 0;
  const inProgressRatio = denominator > 0 ? Math.min(Math.max(0, 1 - earnedRatio), inProgressCredits / denominator) : 0;
  const plannedRatio = denominator > 0 ? Math.min(Math.max(0, 1 - earnedRatio - inProgressRatio), plannedCredits / denominator) : 0;

  const semesters = [...bySemester.values()]
    .sort((left, right) => {
      if (!left.semester && right.semester) return 1;
      if (left.semester && !right.semester) return -1;
      return left.semester.localeCompare(right.semester, undefined, { numeric: true, sensitivity: 'base' });
    })
    .map(bucket => {
      const semEarned = bucket.earnedHundredths / 100;
      const semInProgress = bucket.inProgressHundredths / 100;
      const semPlanned = bucket.plannedHundredths / 100;
      const semTotal = (bucket.earnedHundredths + bucket.inProgressHundredths + bucket.plannedHundredths) / 100;
      return {
        semester: bucket.semester,
        courses: bucket.courses,
        earnedCredits: semEarned,
        inProgressCredits: semInProgress,
        plannedCredits: semPlanned,
        totalCredits: semTotal,
        earnedRatio: semTotal > 0 ? semEarned / semTotal : 0,
        inProgressRatio: semTotal > 0 ? semInProgress / semTotal : 0,
      };
    });

  return {
    courseCount: semesters.reduce((sum, sem) => sum + sem.courses.length, 0),
    earnedCredits,
    inProgressCredits,
    plannedCredits,
    uncompletedCredits,
    totalCredits,
    targetCredits: target,
    remainingToTarget,
    earnedRatio,
    inProgressRatio,
    plannedRatio,
    semesters,
  };
}

export function formatCredits(value) {
  const rounded = roundCredits(value);
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}
