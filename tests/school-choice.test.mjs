import test from 'node:test';
import assert from 'node:assert/strict';
import {requestedSchool} from '../static/school-choice.js';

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
