import test from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown } from '../static/markdown.js';

// The exact shape of @duc-34's feedback: bold text plus a bare URL.
test('bold and a bare URL render as elements, not literal markdown', () => {
  const html = renderMarkdown('See **Bodleian Libraries** https://www.bodleian.ox.ac.uk/home for hours.');
  assert.equal(
    html,
    '<p>See <strong>Bodleian Libraries</strong> <a href="https://www.bodleian.ox.ac.uk/home" target="_blank" rel="noopener noreferrer">https://www.bodleian.ox.ac.uk/home</a> for hours.</p>',
  );
  assert.ok(!html.includes('**'));
});

test('markdown links open in a new tab with noopener', () => {
  const html = renderMarkdown('The [library homepage](https://library.gdut.edu.cn/) lists hours.');
  assert.ok(html.includes('<a href="https://library.gdut.edu.cn/" target="_blank" rel="noopener noreferrer">library homepage</a>'));
});

test('italic and inline code render, paragraphs and line breaks are kept', () => {
  const html = renderMarkdown('First *note* with `code`.\nStill the same paragraph.\n\nSecond paragraph.');
  assert.equal(
    html,
    '<p>First <em>note</em> with <code>code</code>.<br>Still the same paragraph.</p><p>Second paragraph.</p>',
  );
});

test('model HTML is escaped, never injected', () => {
  const html = renderMarkdown('<script>alert(1)</script> and <b>not bold</b>');
  assert.ok(!html.includes('<script>') && !html.includes('<b>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});

test('unsafe link schemes are not linked', () => {
  const html = renderMarkdown('[click](javascript:alert(1)) and [x](https://example.com/)');
  assert.ok(!html.includes('href="javascript:'));
  assert.ok(html.includes('[click](javascript:alert(1))'));
  assert.ok(html.includes('<a href="https://example.com/"'));
});

test('unmatched markers and snake_case stay literal', () => {
  const html = renderMarkdown('Use **bold without closing and some_variable_name here.');
  assert.ok(html.includes('**bold without closing'));
  assert.ok(html.includes('some_variable_name'));
  assert.ok(!html.includes('<strong>') && !html.includes('<em>'));
});

test('trailing punctuation is not part of a bare URL', () => {
  const html = renderMarkdown('See https://example.com/library.');
  assert.ok(html.includes('>https://example.com/library</a>.'));
});

test('plain text without markdown keeps its text', () => {
  assert.equal(renderMarkdown('广工图书馆在大学城校区。'), '<p>广工图书馆在大学城校区。</p>');
  assert.equal(renderMarkdown(''), '');
});
