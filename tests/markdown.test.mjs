import test from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown } from '../static/markdown.js';

test('pipe tables preserve surrounding prose and safely render inline markup', () => {
  const html = renderMarkdown('News\n| Date | Story |\n| :--- | ---: |\n| **Today** | [Read](https://example.org/a) |\n| <img> | A\\|B |\nEnd');
  assert.ok(html.startsWith('<p>News</p><div class="table-scroll"><table><thead><tr><th>Date</th><th>Story</th>'));
  assert.ok(html.includes('<td><strong>Today</strong></td><td><a href="https://example.org/a"'));
  assert.ok(html.includes('<td>&lt;img&gt;</td><td>A|B</td>'));
  assert.ok(html.endsWith('</tbody></table></div><p>End</p>'));
});

test('tables allow omitted outer pipes but require a matching divider', () => {
  assert.ok(renderMarkdown('A | B\n--- | ---\n1 | 2').includes('<td>1</td><td>2</td>'));
  assert.equal(renderMarkdown('A | B\n---'), '<p>A | B<br>---</p>');
});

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

// Regression: a live news answer linked "https://www.gdut.edu.cn)/" and put a
// whole Chinese sentence into a media link's href. Bare URLs used to run on
// through CJK text and full-width punctuation.
const hrefsOf = (html) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);

function assertCleanHrefs(html) {
  const hrefs = hrefsOf(html);
  for (const href of hrefs) {
    assert.ok(/^https?:\/\/[\x21-\x7e]+$/.test(href), `non-ASCII or space in ${href}`);
    assert.ok(!/[\u0080-\uffff\s]/.test(href) && !href.includes('%EF%BC') && !/%E[3-9]/i.test(href), `CJK in ${href}`);
    assert.ok(!/[.,;:!?'"*]$/.test(href), `trailing punctuation in ${href}`);
    let depth = 0;
    for (const ch of href) { if (ch === '(') depth++; if (ch === ')') depth--; assert.ok(depth >= 0, `unbalanced ) in ${href}`); }
    assert.equal(depth, 0, `unbalanced ( in ${href}`);
    assert.doesNotThrow(() => new URL(href));
  }
  return hrefs;
}

test('a bare URL inside full-width parentheses does not swallow the closing parenthesis', () => {
  const html = renderMarkdown('官网（https://www.gdut.edu.cn）/');
  assert.deepEqual(assertCleanHrefs(html), ['https://www.gdut.edu.cn/']);
  assert.ok(html.includes('）/'));
});

test('a bare URL stops before Chinese text and full-width punctuation', () => {
  for (const text of [
    '来源：https://www.gdut.edu.cn/，详见通知',
    '媒体报道https://www.gdut.edu.cn/媒体报道显示本校获奖。更多',
    '见 https://www.gdut.edu.cn/news/1。',
    '(https://www.gdut.edu.cn/news/1).',
    '(see https://www.gdut.edu.cn/news/1)',
  ]) {
    const hrefs = assertCleanHrefs(renderMarkdown(text));
    assert.equal(hrefs.length, 1, text);
    assert.ok(hrefs[0].startsWith('https://www.gdut.edu.cn/'), text);
    assert.ok(!hrefs[0].includes('%'), text);
  }
});

test('markdown links keep balanced parentheses and drop a trailing slash outside them', () => {
  assert.deepEqual(assertCleanHrefs(renderMarkdown('[官网](https://www.gdut.edu.cn)/')), ['https://www.gdut.edu.cn/']);
  assert.deepEqual(assertCleanHrefs(renderMarkdown('([官网](https://www.gdut.edu.cn))')), ['https://www.gdut.edu.cn/']);
  assert.deepEqual(assertCleanHrefs(renderMarkdown('[x](https://en.wikipedia.org/wiki/A_(b))')), ['https://en.wikipedia.org/wiki/A_(b)']);
});

test('link targets with spaces, CJK text or trailing punctuation are never linked', () => {
  for (const text of [
    '[媒体](https://www.gdut.edu.cn/媒体报道显示本校获奖)',
    '[媒体](https://www.gdut.edu.cn/a，b)',
    '[x](https://www.gdut.edu.cn/news.)',
    '[x](https://www.gdut.edu.cn/ 中文 句子)',
    '[x]((https://www.gdut.edu.cn/)',
  ]) {
    const html = renderMarkdown(text);
    for (const href of assertCleanHrefs(html)) assert.ok(!/[\u0080-\uffff]|%/.test(href), text);
    assert.ok(!html.includes('href="https://www.gdut.edu.cn/%'), text);
  }
  assert.ok(renderMarkdown('[媒体](https://www.gdut.edu.cn/媒体报道)').includes('[媒体](https://www.gdut.edu.cn/媒体报道)'));
});
