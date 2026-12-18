import test from 'node:test';
import assert from 'node:assert/strict';
import { docx, documentHTML } from '../static/studio-doc.js';
import { xml } from '../static/studio-zip.js';

test('studio preview supports headings and never inserts raw user markup', () => {
  const result = documentHTML('<script>', '# Plan\n- **week 1**\n- 中文\n<img src=x onerror=alert(1)>');
  assert.match(result, /<h2>Plan<\/h2>/);
  assert.match(result, /<ul><li><strong>week 1<\/strong><\/li><li>中文<\/li><\/ul>/);
  assert.doesNotMatch(result, /<(script|img)/);
});

test('DOCX packages editable text, including non-Latin and escaped characters', () => {
  const bytes = docx('A & B', '# Intro\n**中文**\nأهلا');
  const content = new TextDecoder().decode(bytes);
  assert.equal(content.slice(0,2),'PK');
  assert.match(content,/word\/document.xml/);
  assert.match(content,/A &amp; B/);
  assert.match(content,/中文/);
  assert.match(content,/أهلا/);
  assert.equal(xml('\0雪🌍<'), '雪🌍&lt;');
});
