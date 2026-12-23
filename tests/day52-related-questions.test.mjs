import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { MAX_RELATED_QUESTIONS, buildRelatedQuestions } from '../static/qa-related.js';

const gdutData = {
  dashboard: {
    libraries: [{ label: '大学城', span: '07:30–22:30' }],
    events: { '2027-01-16': '寒假开始' },
  },
  hub: {
    official_links: [
      { title: '广东工业大学官网', url: 'https://www.gdut.edu.cn/' },
      { title: '广工图书馆', url: 'https://library.gdut.edu.cn/' },
      { title: '广工校园卡服务', url: 'https://nic.gdut.edu.cn/xykgl/' },
      { title: '广工本科教务系统', url: 'https://jxfw.gdut.edu.cn/' },
    ],
  },
  food: {
    verified: true,
    categories: {
      canteen: [{ name: '第一饭堂' }],
      cafe: [{ name: '益禾堂' }],
      off_campus: [{ name: '肯德基' }],
    },
  },
};

test('Day 52 buildRelatedQuestions returns at most 3 unique same-school items from verified data', () => {
  assert.equal(MAX_RELATED_QUESTIONS, 3);
  const items = buildRelatedQuestions(
    { id: 'gdut', name: '广东工业大学' },
    gdutData,
    '你好，介绍一下广工',
    { language: 'zh-CN' },
  );
  assert.equal(items.length, 3);
  assert.deepEqual(items.map(i => i.schoolId), ['gdut', 'gdut', 'gdut']);
  assert.equal(new Set(items.map(i => i.question)).size, 3);
  assert.equal(new Set(items.map(i => i.topic)).size, 3);
  assert.deepEqual(items.map(i => i.topic), ['canteen', 'library', 'calendar']);
  assert.ok(items.every(i => i.question.includes('广东工业大学')));
});

test('Day 52 excludes the just-asked question and its topic without duplicates', () => {
  const items = buildRelatedQuestions(
    { id: 'gdut', name: '广东工业大学' },
    gdutData,
    '广东工业大学图书馆开放时间是几点？',
    { language: 'zh-CN' },
  );
  assert.equal(items.length, 3);
  assert.ok(items.every(i => i.topic !== 'library'));
  assert.ok(items.every(i => !i.question.includes('图书馆')));

  const noSchool = buildRelatedQuestions(null, gdutData, '图书馆几点闭馆？');
  assert.deepEqual(noSchool, []);
});

test('Day 52 does not pad when verified data has fewer than 3 remaining topics', () => {
  const sparseData = {
    dashboard: { libraries: [], events: {} },
    hub: {
      official_links: [
        { title: '中国农业大学官网', url: 'https://www.cau.edu.cn/' },
        { title: '中国农业大学校历查询', url: 'https://jwc.cau.edu.cn/' },
        { title: '中国农业大学图书馆', url: 'https://lib.cau.edu.cn/' },
      ],
    },
    food: { verified: false, categories: {} },
  };
  const items = buildRelatedQuestions(
    { id: 'cau', name: '中国农业大学' },
    sparseData,
    '中国农业大学图书馆在哪里？',
    { language: 'zh-CN' },
  );
  assert.equal(items.length, 2);
  assert.deepEqual(items.map(i => i.topic), ['calendar', 'official']);
  assert.ok(items.every(i => i.schoolId === 'cau'));
});

test('Day 52 wires related questions in index.html with click-to-ask, paper-ink style, and reduced-motion guard', () => {
  const html = readFileSync(new URL('../static/index.html', import.meta.url), 'utf8');
  assert.match(html, /mountRelatedQuestions/);
  assert.match(html, /input\.value = item\.question;/);
  assert.match(html, /ask\(item\.question\);/);

  const css = readFileSync(new URL('../static/ink-entry.css', import.meta.url), 'utf8');
  const d52Css = css.slice(css.indexOf('/* Day 52'));
  assert.doesNotMatch(d52Css, /#a63224/i);
  assert.match(d52Css, /prefers-reduced-motion:reduce/);
});
