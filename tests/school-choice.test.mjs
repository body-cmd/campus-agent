import test from 'node:test';
import assert from 'node:assert/strict';
import {pendingSchoolChoices, requestedSchool} from '../static/school-choice.js';

const directory = new Map([['nju', { name: '南京大学' }], ['ntu-sg', { name: '南洋理工大学' }]]);
const ids = ['nju', 'ntu-sg'];

test('a late directory renders current school choices once after a retry', () => {
  const rendered = [];
  const choices = pendingSchoolChoices((item, schools) => rendered.push({ item, schools }));
  const item = { isConnected: true };
  choices.offer(ids, item, new Map());
  choices.flush(new Map());
  assert.deepEqual(rendered, []);
  choices.flush(directory);
  choices.flush(directory);
  assert.deepEqual(rendered, [{ item, schools: [...directory.values()] }]);
});

test('new questions and detached replies invalidate pending choices', () => {
  const choices = pendingSchoolChoices(() => assert.fail('stale choices appeared'));
  choices.offer(ids, { isConnected: true }, new Map());
  choices.clear();
  choices.flush(directory);
  const item = { isConnected: true };
  choices.offer(ids, item, new Map());
  item.isConnected = false;
  choices.flush(directory);
});

test('a loaded directory renders only distinct known alternatives in reply order', () => {
  const rendered = [];
  const choices = pendingSchoolChoices((_, schools) => rendered.push(schools));
  const item = { isConnected: true };
  choices.offer(['nju', 'nju', 'unknown'], item, directory);
  choices.offer(['ntu-sg', 'unknown', 'ntu-sg', 'nju'], item, directory);
  assert.deepEqual(rendered, [[directory.get('ntu-sg'), directory.get('nju')]]);
});

test('explicit links and personal drafts take precedence over school preference', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    Object.defineProperty(globalThis, 'localStorage', { configurable:true, value:{getItem: () => 'pku'} });
    assert.equal(requestedSchool(''), 'pku');
    assert.equal(requestedSchool('?school=mit'), 'mit');
    assert.equal(requestedSchool('?school='), '');
    assert.equal(requestedSchool('?draft=abc'), '');
    assert.equal(requestedSchool('?draft=abc&school=mit'), 'mit');
    Object.defineProperty(globalThis, 'localStorage', {get(){throw new Error('blocked')}});
    assert.equal(requestedSchool(''), '');
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  }
});
