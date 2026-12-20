import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  computeCreditSummary,
  degreeStorageKey,
  degreeStore,
  formatCredits,
  parseCredits,
  parseTargetCredits,
} from '../static/degree-store.js';
import { degreeCopy } from '../static/degree-copy.js';
import { hubCopy } from '../static/campus-hub-copy.js';
import { plannerCopy } from '../static/planner-copy.js';
import { languages } from '../static/i18n.js';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('parseCredits and parseTargetCredits validate numeric bounds and decimals', () => {
  assert.equal(parseCredits('3'), 3);
  assert.equal(parseCredits('1.5'), 1.5);
  assert.equal(parseCredits('2,5'), 2.5);
  assert.equal(parseCredits('0'), null);
  assert.equal(parseCredits('-3'), null);
  assert.equal(parseCredits('abc'), null);
  assert.equal(parseCredits('101'), null);
  assert.equal(parseCredits(''), null);

  assert.equal(parseTargetCredits('120'), 120);
  assert.equal(parseTargetCredits('128.5'), 128.5);
  assert.equal(parseTargetCredits('0'), null);
  assert.equal(parseTargetCredits('1001'), null);
  assert.equal(parseTargetCredits(''), null);
});

test('computeCreditSummary returns zeros with no invented data when empty', () => {
  const summary = computeCreditSummary([]);
  assert.equal(summary.courseCount, 0);
  assert.equal(summary.totalCredits, 0);
  assert.equal(summary.earnedCredits, 0);
  assert.equal(summary.inProgressCredits, 0);
  assert.equal(summary.plannedCredits, 0);
  assert.equal(summary.targetCredits, null);
  assert.equal(summary.remainingToTarget, null);
  assert.equal(summary.earnedRatio, 0);
  assert.deepEqual(summary.semesters, []);
});

test('computeCreditSummary computes decimal credit totals, target progress, and per-semester breakdown', () => {
  const courses = [
    { id: '1', name: 'Calculus', credits: 0.5, semester: '2026-2', status: 'earned' },
    { id: '2', name: 'Physics', credits: 1.5, semester: '2026-2', status: 'in_progress' },
    { id: '3', name: 'CS101', credits: 0.1, semester: '2026-1', status: 'earned' },
    { id: '4', name: 'Ethics', credits: 0.2, semester: '2026-1', status: 'planned' },
    { id: '5', name: 'Thesis', credits: 6, semester: '', status: 'planned' },
    { id: 'bad', name: '', credits: 4, semester: '2026-1', status: 'earned' },
  ];

  const summary = computeCreditSummary(courses, 10);
  assert.equal(summary.courseCount, 5);
  assert.equal(summary.earnedCredits, 0.6);
  assert.equal(summary.inProgressCredits, 1.5);
  assert.equal(summary.plannedCredits, 6.2);
  assert.equal(summary.uncompletedCredits, 7.7);
  assert.equal(summary.totalCredits, 8.3);
  assert.equal(summary.remainingToTarget, 9.4);
  assert.equal(summary.earnedRatio, 0.06);
  assert.equal(formatCredits(summary.totalCredits), '8.3');

  // Natural semester ordering with unassigned semester last
  assert.deepEqual(summary.semesters.map(s => s.semester), ['2026-1', '2026-2', '']);
  assert.equal(summary.semesters[0].totalCredits, 0.3);
  assert.equal(summary.semesters[0].earnedCredits, 0.1);
  assert.equal(summary.semesters[1].totalCredits, 2);
  assert.equal(summary.semesters[1].earnedCredits, 0.5);
  assert.equal(summary.semesters[1].inProgressCredits, 1.5);
  assert.equal(summary.semesters[2].totalCredits, 6);

  // Target reached clamps remaining to 0 and ratio to 1
  const met = computeCreditSummary([{ id: 'a', name: 'Capstone', credits: 12, status: 'earned' }], 10);
  assert.equal(met.remainingToTarget, 0);
  assert.equal(met.earnedRatio, 1);
});

test('degreeStore isolates workspaces and rejects invalid stored data', () => {
  const data = new Map();
  const storage = {
    getItem: k => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
  };
  assert.equal(degreeStorageKey(''), 'campus-agent:degree:v1:personal');
  assert.equal(degreeStorageKey('mit'), 'campus-agent:degree:v1:mit');

  const personal = degreeStore(storage, '');
  const mit = degreeStore(storage, 'mit');
  assert.deepEqual(personal.read(), { targetCredits: null, courses: [] });
  personal.write({
    targetCredits: 120,
    courses: [{ id: 'c1', name: 'Math', credits: 4, semester: '2026-1', status: 'earned', code: 'M1', grade: 'A' }],
  });
  assert.equal(personal.read().targetCredits, 120);
  assert.equal(personal.read().courses.length, 1);
  assert.deepEqual(mit.read(), { targetCredits: null, courses: [] });

  storage.setItem(mit.key, '[]');
  assert.throws(() => mit.read(), /Invalid degree storage/);
});

test('degree, hub, and planner degree nav copy are complete in all 7 languages', async () => {
  for (const lang of Object.keys(languages)) {
    assert.ok(plannerCopy[lang]?.degree?.trim(), `plannerCopy.${lang}.degree`);
    assert.ok(degreeCopy[lang]?.heading?.trim(), `degreeCopy.${lang}.heading`);
    assert.ok(degreeCopy[lang]?.empty?.trim(), `degreeCopy.${lang}.empty`);
    assert.ok(degreeCopy[lang]?.semestersHeading?.trim(), `degreeCopy.${lang}.semestersHeading`);
    assert.ok(hubCopy[lang]?.libraryHours?.trim(), `hubCopy.${lang}.libraryHours`);
    assert.ok(hubCopy[lang]?.calendar?.trim(), `hubCopy.${lang}.calendar`);
    assert.ok(hubCopy[lang]?.news?.trim(), `hubCopy.${lang}.news`);
    assert.ok(hubCopy[lang]?.hubLink?.trim(), `hubCopy.${lang}.hubLink`);
  }
  const plannerHtml = await read('static/planner.html');
  assert.match(plannerHtml, /href="\/degree"/);
});
