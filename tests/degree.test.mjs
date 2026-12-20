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
import { canonicalSemesterKey, degreeCopy, formatDegreeSummary, formatSemester } from '../static/degree-copy.js';
import { hubCopy, hubTopicLabel } from '../static/campus-hub-copy.js';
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

test('campus hub topic tags are localized in all 7 languages without raw English keys', async () => {
  const topics = [
    'homepage', 'teaching', 'calendar', 'library', 'library_hours',
    'library_weihai', 'card', 'student_affairs', 'portal', 'careers',
  ];
  for (const lang of Object.keys(languages)) {
    for (const topic of topics) {
      const label = hubTopicLabel(topic, lang);
      assert.ok(label && label.trim(), `missing hubTopicLabel(${topic}, ${lang})`);
      assert.notEqual(label, topic, `raw topic key leaked for ${topic} in ${lang}`);
    }
  }
  assert.equal(hubTopicLabel('homepage', 'zh-CN'), '首页');
  assert.equal(hubTopicLabel('teaching', 'zh-CN'), '教学');
  assert.equal(hubTopicLabel('calendar', 'zh-CN'), '日历');
  assert.equal(hubTopicLabel('library', 'zh-CN'), '图书馆');
  assert.equal(hubTopicLabel('library_hours', 'zh-CN'), '图书馆开放时间');
  assert.equal(hubTopicLabel('card', 'zh-CN'), '校园卡');
  assert.equal(hubTopicLabel('student_affairs', 'zh-CN'), '学生事务');
  assert.equal(hubTopicLabel('portal', 'zh-CN'), '门户');
  assert.equal(hubTopicLabel('careers', 'zh-CN'), '就业');

  const hubJs = await read('static/campus-hub.js');
  assert.match(hubJs, /hubTopicLabel\(link\.topic/);
  assert.doesNotMatch(hubJs, /'hub-topic-tag',\s*link\.topic\)/);
});

test('degree semester names localize across all 7 languages and keep custom labels intact', async () => {
  assert.equal(formatSemester('2026 Fall', 'zh-CN'), '2026 秋');
  assert.equal(formatSemester('2027 Spring', 'zh-CN'), '2027 春');
  assert.equal(formatSemester('2026 Fall', 'zh-TW'), '2026 秋');
  assert.equal(formatSemester('2027 Spring', 'zh-TW'), '2027 春');
  assert.equal(formatSemester('2026 Fall', 'en'), '2026 Fall');
  assert.equal(formatSemester('2027 Spring', 'en'), '2027 Spring');
  assert.equal(formatSemester('2026 Fall', 'ja'), '2026 秋');
  assert.equal(formatSemester('2027 Spring', 'ja'), '2027 春');
  assert.equal(formatSemester('2026 Fall', 'ko'), '2026 가을');
  assert.equal(formatSemester('2027 Spring', 'ko'), '2027 봄');
  assert.equal(formatSemester('2026 Fall', 'es'), '2026 Otoño');
  assert.equal(formatSemester('2027 Spring', 'es'), '2027 Primavera');
  assert.equal(formatSemester('2026 Fall', 'fr'), '2026 Automne');
  assert.equal(formatSemester('2027 Spring', 'fr'), '2027 Printemps');
  assert.equal(formatSemester('Fall 2026', 'zh-CN'), '2026 秋');
  assert.equal(formatSemester('2026-1', 'zh-CN'), '2026-1');
  assert.equal(formatSemester('', 'zh-CN'), '');
  assert.equal(canonicalSemesterKey('2026 Fall'), canonicalSemesterKey('2026 秋'));
  assert.equal(canonicalSemesterKey('2027 Spring'), canonicalSemesterKey('2027 春'));

  const degreeJs = await read('static/degree.js');
  assert.match(degreeJs, /formatSemester\(/);
});

test('live mode badge uses paper-and-ink vermilion instead of mint green', async () => {
  const indexHtml = await read('static/index.html');
  const glassCss = await read('static/glass.css');
  for (const hex of ['#e9f7ee', '#1f6742', '#cce9d7']) {
    assert.ok(!indexHtml.toLowerCase().includes(hex), `index.html still contains ${hex}`);
    assert.ok(!glassCss.toLowerCase().includes(hex), `glass.css still contains ${hex}`);
  }
  assert.match(glassCss, /\.mode\[data-mode="live"\]\s*\{[^}]*var\(--cb-accent/);
});

test('degree summary copy reflects empty vs stored course counts in all 7 languages', async () => {
  for (const lang of Object.keys(languages)) {
    const empty = formatDegreeSummary(0, '0', lang);
    assert.equal(empty, degreeCopy[lang].summary, `${lang} empty summary`);
    assert.ok(degreeCopy[lang]?.summaryStored?.includes('{count}'), `${lang} summaryStored missing {count}`);
    assert.ok(degreeCopy[lang]?.summaryStored?.includes('{credits}'), `${lang} summaryStored missing {credits}`);

    const one = formatDegreeSummary(1, '4', lang);
    assert.notEqual(one, empty, `${lang} stored(1) must differ from empty summary`);
    assert.match(one, /1/, `${lang} stored(1) must show count 1`);
    assert.match(one, /4/, `${lang} stored(1) must show credits 4`);

    const two = formatDegreeSummary(2, '7', lang);
    assert.notEqual(two, empty, `${lang} stored(2) must differ from empty summary`);
    assert.match(two, /2/, `${lang} stored(2) must show count 2`);
    assert.match(two, /7/, `${lang} stored(2) must show credits 7`);
  }
  assert.match(formatDegreeSummary(0, '0', 'en'), /no prefilled courses/i);
  assert.doesNotMatch(formatDegreeSummary(2, '7', 'en'), /no prefilled courses/i);
  assert.match(formatDegreeSummary(1, '4', 'en'), /1 course\b/);
  assert.match(formatDegreeSummary(2, '7', 'en'), /2 courses\b/);
  assert.doesNotMatch(formatDegreeSummary(2, '7', 'zh-CN'), /无预设课程/);

  const degreeHtml = await read('static/degree.html');
  const degreeJs = await read('static/degree.js');
  assert.match(degreeHtml, /id="degree-summary"/);
  assert.match(degreeJs, /formatDegreeSummary\(/);
});
