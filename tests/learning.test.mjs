import {test} from 'node:test';
import assert from 'node:assert/strict';
import {extractNotes, noteTitle, practice, timerText} from '../static/learning.js';

test('Markdown pairs become unique cards while plain sentences stay excerpts', () => {
  const {cards, points} = extractNotes('- **栈**：后进先出\n栈：重复\nQueue is FIFO\n普通段落。\nhttps://example.org');
  assert.deepEqual(cards, [{term:'栈',answer:'后进先出'},{term:'Queue',answer:'FIFO'}]);
  assert.ok(points.includes('普通段落。'));
  assert.deepEqual(extractNotes('  '), {cards:[], points:[]});
});

test('key excerpts are capped and retain source order', () => {
  const {points} = extractNotes(Array.from({length:12},(_, i) => '段落' + i).join('\n') + '\n重点内容');
  assert.equal(points.length, 8);
  assert.equal(points.at(-1), '重点内容');
  assert.equal(points[0], '段落0');
});

test('review rounds contain only missed cards and can restart', () => {
  const s = practice(['one','two','three']);
  s.grade(true);
  s.grade(false);
  s.grade(true);
  assert.equal(s.errors,1);
  s.repeat(true);
  assert.equal(s.current,'two');
  assert.equal(s.total,1);
  s.grade(true);
  assert.equal(s.current,undefined);
  assert.equal(s.errors,0);
  s.repeat(false);
  assert.equal(s.total,3);
  assert.equal(s.current,'one');
});

test('timer rounds up fractional seconds and clamps late ticks', () => {
  assert.equal(timerText(1500000),'25:00');
  assert.equal(timerText(59999),'01:00');
  assert.equal(timerText(1),'00:01');
  assert.equal(timerText(-500),'00:00');
});

test('saved note titles break at a word boundary', () => {
  assert.equal(noteTitle('Short title\nsecond line'), 'Short title');
  assert.equal(noteTitle('\n  Opportunity cost: the value of the next best alternative forgone when choosing'),
    'Opportunity cost: the value of the next best…');
  assert.equal(noteTitle('a'.repeat(48)), 'a'.repeat(48));
  assert.equal(noteTitle('word '.repeat(9) + 'tail'), 'word word word word word word word word word…');
  assert.equal(noteTitle('机会成本'.repeat(20)), '机会成本'.repeat(12) + '…');
  assert.equal(noteTitle(''), '');
});
