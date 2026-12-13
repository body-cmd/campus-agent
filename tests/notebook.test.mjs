import test from 'node:test';
import assert from 'node:assert/strict';
import { notebook } from '../static/notebook.js';
import { practice } from '../static/learning.js';

function memory() {
  const entries = new Map();
  return {
    getItem: key => entries.get(key),
    setItem: (key, value) => entries.set(key, value),
  };
}

const item = {name: 'ＣＳ 101', body: '栈：后进先出', focus: 1};

test('search by normalized title and body stays inside each school', () => {
  const storage = memory();
  const book = notebook(storage, 'tsinghua');
  const note = book.save(null, item);
  assert.deepEqual(book.list('cs'), [note]);
  assert.deepEqual(book.list('后进'), [note]);
  assert.deepEqual(book.list('图书馆'), []);
  assert.deepEqual(notebook(storage, 'pku').list(), []);
  assert.deepEqual(notebook(storage, '').list(), []);
  book.remove(note);
  assert.deepEqual(book.list(), []);
});

test('stale changes and deletes cannot overwrite a newer saved revision', () => {
  const storage = memory();
  const book = notebook(storage, '');
  const first = book.save(null, item);
  const next = notebook(storage, '').save(first, {...item,focus:2});
  assert.throws(() => book.save(first, item), /conflict/);
  assert.throws(() => book.remove(first), /conflict/);
  assert.deepEqual(book.list(), [next]);
  book.remove(next);
  assert.throws(() => book.save(next, item), /conflict/);
});

test('invalid storage is not overwritten; quota failures leave the saved note intact', () => {
  const storage = memory();
  const book = notebook(storage, '');
  storage.setItem(book.key, '{}');
  assert.throws(() => book.save(null,item));
  assert.equal(storage.getItem(book.key),'{}');
  storage.setItem(book.key,'[]');
  const note = book.save(null,item);
  storage.setItem = () => { throw new Error('quota'); };
  assert.throws(() => book.save(note, {...item,focus:3}), /quota/);
  assert.deepEqual(book.list(),[note]);
});

test('resume a partial quiz, a review round and a completed round', () => {
  const cards = ['a','b','c'];
  const first = practice(cards);
  first.grade(false);
  const second = practice(cards,first.snapshot());
  assert.equal(second.current,'b');
  second.grade(true);
  second.grade(false);
  second.repeat(true);
  second.grade(true);
  const review = practice(cards,second.snapshot());
  assert.equal(review.current,'c');
  review.grade(true);
  assert.equal(practice(cards,review.snapshot()).current,undefined);
  assert.equal(practice(cards,{round:[6],index:0,missed:[]}).current,'a');
});
