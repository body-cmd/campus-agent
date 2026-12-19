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

import {makeDeck, quizItems, quizScore} from '../static/learning.js';
import {notebook} from '../static/notebook.js';

test('offline definitions, cloze and key sentences require no model or network', async t => {
  const network = t.mock.method(globalThis, 'fetch', () => { throw Error(); });
  const deck = await makeDeck('Stack: LIFO\nQueue: FIFO\nPlants convert sunlight into chemical energy.');
  assert.equal(network.mock.callCount(),0);
  assert.equal(deck.mode,'local');
  assert.deepEqual(deck.cards[0], {term:'Stack',answer:'LIFO'});
  assert.ok(deck.cards.some(c => c.term.includes('____')));
  assert.ok(deck.cards.some(c => c.term.endsWith('…')));
});

test('quiz includes unique options and counts only correct picks', async () => {
  const {cards} = await makeDeck('栈：后进先出\n队列：先进先出');
  const items = quizItems(cards);
  assert.equal(items.length,2);
  for (const item of items) assert.deepEqual(new Set(item.options),new Set(cards.map(c => c.answer)));
  assert.equal(quizScore(items,['后进先出','后进先出']),1);
  assert.equal(quizScore(items,items.map(i => i.answer)),2);
  assert.deepEqual(quizItems(cards.slice(0,1)),[]);
});

test('model decks survive notebook reload only at the selected school', async () => {
  const data = new Map();
  const storage = {getItem:k => data.get(k), setItem:(k,v) => data.set(k,v)};
  const deck = await makeDeck('Stack: LIFO', async () => '[{"term":"Which order?","answer":"LIFO"}]');
  assert.equal(deck.mode,'model');
  notebook(storage,'mit').save(null,{name:'CS',body:'Stack: LIFO',deck,focus:0});
  assert.deepEqual(notebook(storage,'mit').list()[0].deck,deck);
  assert.deepEqual(notebook(storage,'pku').list(),[]);
});

test('broken model responses fall back to labeled local cards', async () => {
  for (const model of [async () => '[{}]',async () => { throw Error(); }]) {
    assert.deepEqual(await makeDeck('Stack: LIFO',model),await makeDeck('Stack: LIFO'));
  }
});
