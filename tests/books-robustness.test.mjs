import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  BOOKS_SHELF_KEY,
  COVER_THUMB_MAX_LENGTH,
  GUTENDEX_TIMEOUTS_MS,
  HttpError,
  buildGutenbergSearchUrl,
  buildOpenLibrarySearchUrl,
  coverSlipText,
  fetchJson,
  gutenbergCacheKey,
  isCoverThumb,
  isRetryableError,
  normalizeBookQuery,
  parseOpenLibraryDocs,
  readBookShelf,
  sanitizeGutenbergLinks,
  withRetries,
  writeBookShelf,
} from '../static/books.js';
import { booksCopy } from '../static/books-copy.js';
import { chatCopy } from '../static/chat-copy.js';
import { languages } from '../static/i18n.js';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const nonChinese = Object.keys(languages).filter(lang => !lang.startsWith('zh'));

test('Gutendex lookups retry slow or failing requests with growing timeouts, then give up cleanly', async () => {
  assert.deepEqual([...GUTENDEX_TIMEOUTS_MS], [8000, 16000]);
  const calls = [];
  const retries = [];
  const sleeps = [];
  const timeout = Object.assign(new Error('The operation was aborted'), { name: 'AbortError' });
  const value = await withRetries(async (timeoutMs, attempt) => {
    calls.push(timeoutMs);
    if (attempt === 0) throw timeout;
    return { results: [] };
  }, { sleep: async ms => sleeps.push(ms), onRetry: attempt => retries.push(attempt) });
  assert.deepEqual(value, { results: [] });
  assert.deepEqual(calls, [8000, 16000]);
  assert.deepEqual(retries, [1]);
  assert.equal(sleeps.length, 1);

  const attempts = [];
  await assert.rejects(
    withRetries(async timeoutMs => {
      attempts.push(timeoutMs);
      throw new HttpError(503);
    }, { sleep: async () => {} }),
    error => error instanceof HttpError && error.status === 503,
  );
  assert.deepEqual(attempts, [8000, 16000]);

  const notFound = [];
  await assert.rejects(withRetries(async () => {
    notFound.push(1);
    throw new HttpError(404);
  }, { sleep: async () => {} }), /HTTP 404/);
  assert.equal(notFound.length, 1, 'client errors are not retried');
  assert.equal(isRetryableError(new TypeError('Failed to fetch')), true);
  assert.equal(isRetryableError(new HttpError(429)), true);
  assert.equal(isRetryableError(new HttpError(400)), false);
});

test('fetchJson aborts a hanging request at its timeout and reports HTTP failures with the status', async () => {
  const hanging = (url, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
  });
  const started = Date.now();
  await assert.rejects(fetchJson('https://gutendex.com/books/?search=x', { timeoutMs: 30, fetchImpl: hanging }), { name: 'AbortError' });
  assert.ok(Date.now() - started < 2000);

  const unavailable = async () => ({ ok: false, status: 502, json: async () => ({}) });
  await assert.rejects(fetchJson('https://openlibrary.org/search.json?q=x', { fetchImpl: unavailable }), error => error.status === 502);

  const offline = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(fetchJson('https://openlibrary.org/search.json?q=x', { fetchImpl: offline }), TypeError);

  const ok = async (url, init) => {
    assert.equal(init.credentials, 'omit');
    assert.equal(init.referrerPolicy, 'no-referrer');
    return { ok: true, status: 200, json: async () => ({ docs: [] }) };
  };
  assert.deepEqual(await fetchJson('https://openlibrary.org/search.json?q=x', { fetchImpl: ok }), { docs: [] });
});

test('the Gutenberg fallback links to a Project Gutenberg search and cached links stay on gutenberg.org', () => {
  const url = new URL(buildGutenbergSearchUrl(' The   Odyssey ', ['Homer']));
  assert.equal(url.origin, 'https://www.gutenberg.org');
  assert.equal(url.pathname, '/ebooks/search/');
  assert.equal(url.searchParams.get('query'), 'The Odyssey Homer');
  assert.equal(buildGutenbergSearchUrl('   '), null);
  assert.equal(gutenbergCacheKey('/works/OL123W'), 'gutenberg:v1:OL123W');
  assert.equal(gutenbergCacheKey('/authors/OL1A'), '');
  assert.deepEqual(sanitizeGutenbergLinks({
    text: 'https://www.gutenberg.org/files/1727/1727-0.txt',
    epub: 'http://www.gutenberg.org/ebooks/1727.epub3.images',
    page: 'https://evil.example/ebooks/1727',
  }), { text: 'https://www.gutenberg.org/files/1727/1727-0.txt', epub: null, page: null });
  assert.deepEqual(sanitizeGutenbergLinks(null), { text: null, epub: null, page: null });
});

test('empty and zero-result searches never request Open Library or break parsing', () => {
  for (const query of ['', '   ', '\u3000\u3000', null, undefined]) {
    assert.equal(normalizeBookQuery(query), '');
    assert.equal(buildOpenLibrarySearchUrl(query), null);
  }
  for (const payload of [{ docs: [] }, {}, null, 'not json', { docs: 'oops' }, { docs: [null, 1, 'x', {}] }]) {
    assert.deepEqual(parseOpenLibraryDocs(payload), []);
  }
});

test('long titles and author lists are kept intact in data and capped where the UI needs it', () => {
  const title = 'A '.repeat(300) + 'Very Long Title';
  const authors = Array.from({ length: 12 }, (_, i) => `Author${'x'.repeat(80)}${i}`);
  const [book] = parseOpenLibraryDocs({ docs: [{ key: '/works/OL9W', title, author_name: authors }] });
  assert.equal(book.title, title.trim());
  assert.equal(book.authors.length, 6);
  assert.equal(coverSlipText(title), 'A');
  assert.equal(coverSlipText('Supercalifragilisticexpialidocious and more'), 'Supercalifragi');
  assert.equal(coverSlipText('红楼梦（程甲本）'), '红楼梦');
  assert.equal(coverSlipText('中华人民共和国大学图书馆学'), '中华人民');
  assert.equal(coverSlipText('The Odyssey'), 'Odyssey');
  assert.equal(coverSlipText('L’Étranger'), 'Étranger');
  assert.equal(coverSlipText('  “Ulysses”'), 'Ulysses');
  assert.equal(coverSlipText('吾輩は猫である'), '吾輩は猫');
  assert.equal(coverSlipText('홍길동전'), '홍길동전');
  assert.equal(coverSlipText('—…'), '·');
});

test('shelf cover thumbnails are validated, size-capped, and dropped for cover-less books', () => {
  const data = new Map();
  const storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)) };
  const thumb = `data:image/jpeg;base64,${'A'.repeat(400)}`;
  assert.equal(isCoverThumb(thumb), true);
  for (const bad of ['', 'https://covers.openlibrary.org/b/id/1-M.jpg', 'data:image/svg+xml;base64,AAAA',
    `data:image/jpeg;base64,${'A'.repeat(COVER_THUMB_MAX_LENGTH)}`, 'data:image/jpeg;base64,<script>', 42]) {
    assert.equal(isCoverThumb(bad), false, String(bad).slice(0, 40));
  }
  const saved = writeBookShelf(storage, [
    { key: '/works/OL1W', title: 'With cover', coverId: 7, coverThumb: thumb },
    { key: '/works/OL2W', title: 'No cover id', coverThumb: thumb },
    { key: '/works/OL3W', title: 'Bad thumb', coverId: 9, coverThumb: 'javascript:alert(1)' },
  ]);
  assert.deepEqual(saved.map(book => book.coverThumb), [thumb, '', '']);
  assert.deepEqual(readBookShelf(storage), saved);
  assert.ok(data.get(BOOKS_SHELF_KEY).includes('data:image/jpeg;base64,'));
});

test('new books messages exist in every language and are translated, not copied from Chinese', () => {
  for (const key of ['emptyQuery', 'retry', 'gutenbergRetrying', 'gutenbergSearch', 'gutenbergError', 'searchError', 'noResults', 'detailError']) {
    for (const lang of Object.keys(languages)) assert.ok(booksCopy[lang][key]?.trim(), `${lang}.${key}`);
    for (const lang of nonChinese) assert.notEqual(booksCopy[lang][key], booksCopy['zh-CN'][key], `${lang}.${key} is untranslated`);
  }
  for (const lang of Object.keys(languages)) {
    assert.match(booksCopy[lang].gutenbergError, /Project Gutenberg/);
    assert.doesNotMatch(booksCopy[lang].sourceNote, /(Open|Internet|Project|Google) (Library|Archive|Gutenberg|Books)/, `${lang} brand names must not wrap`);
  }
});

test('books UI shows translated, on-theme states for empty queries, outages, and slow Gutenberg lookups', async () => {
  const html = await read('static/books.html');
  const js = await read('static/books.js');
  assert.match(html, /<form[^>]*id="book-search-form"[^>]*novalidate/);
  assert.match(js, /report\(t\('emptyQuery'\), true\)/);
  assert.match(js, /setAttribute\('aria-invalid', 'true'\)/);
  assert.match(js, /errorNotice\(t\('searchError'\)/);
  assert.match(js, /errorNotice\(t\('detailError'\)/);
  assert.match(js, /setAttribute\('role', 'alert'\)/);
  assert.match(js, /withRetries\(timeoutMs => fetchJson\(url, \{ timeoutMs \}\)/);
  assert.match(js, /t\('gutenbergRetrying'\)/);
  assert.match(js, /t\('gutenbergSearch'\)/);
});

test('books layout clamps long text, keeps source labels whole, and hides the workspace only until boot', async () => {
  const css = await read('static/books.css');
  const html = await read('static/books.html');
  const js = await read('static/books.js');
  const rule = selector => css.match(new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
  assert.match(rule('.book-title'), /-webkit-line-clamp:\s*3/);
  assert.match(rule('.book-author'), /-webkit-line-clamp:\s*2/);
  assert.match(rule('.book-author,\n.book-meta'), /overflow-wrap:\s*anywhere/);
  assert.match(rule('.subject-chip'), /overflow-wrap:\s*anywhere/);
  assert.match(rule('.work-title--long'), /font-size/);
  assert.match(rule('.source-action'), /white-space:\s*nowrap/);
  assert.match(rule('.book-search-panel .section-note'), /word-break:\s*keep-all/);
  assert.match(rule('.book-search-panel .section-note'), /text-wrap:\s*balance/);
  assert.match(rule('html[data-books-boot] .books-workspace'), /visibility:\s*hidden/);
  assert.match(html, /setAttribute\('data-books-boot', ''\);setTimeout\(function\(\)\{document\.documentElement\.removeAttribute\('data-books-boot'\);\}, 3000\)/);
  assert.match(js, /finally \{\n\s+document\.documentElement\.removeAttribute\('data-books-boot'\);/);
  for (const dep of ['i18n.js', 'calendar.js', 'planner-copy.js', 'books-copy.js']) {
    assert.match(html, new RegExp(`<link rel="modulepreload" href="/static/${dep.replace('.', '\\.')}">`));
  }
});

function hue(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (!d) return { h: 0, s: 0 };
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const l = (max + min) / 2;
  return { h: (h * 60 + 360) % 360, s: d / (1 - Math.abs(2 * l - 1)) };
}

test('books styles and the homepage Books card stay on the paper-and-ink palette (no blue, purple, or mint)', async () => {
  const css = await read('static/books.css');
  const index = await read('static/index.html');
  const card = index.slice(index.indexOf('.books-home-card'), index.indexOf('.rail-head {'));
  const hexes = [...`${css}\n${card}`.matchAll(/#[0-9a-f]{6}\b/gi)].map(m => m[0]);
  const rgbs = [...css.matchAll(/rgba?\((\d+),\s*(\d+),\s*(\d+)/g)].map(m => `#${m.slice(1, 4).map(n => Number(n).toString(16).padStart(2, '0')).join('')}`);
  assert.ok(hexes.length + rgbs.length > 10);
  for (const color of [...hexes, ...rgbs]) {
    const { h, s } = hue(color);
    assert.ok(s < 0.12 || h < 60 || h > 330, `${color} is off-palette (hue ${Math.round(h)})`);
  }
  assert.match(index, /--blue:\s*#a63224/i, 'the homepage accent variable is vermilion despite its legacy name');
});

test('the homepage Books card is localized at first paint with the same copy as chatCopy', async () => {
  const index = await read('static/index.html');
  const start = index.indexOf('<section class="card rail-panel books-home-card"');
  const script = index.slice(index.indexOf('<script>', start) + 8, index.indexOf('</script>', start));
  const map = JSON.parse(script.match(/var c=(\{.*?\})\[document/)[1]);
  assert.deepEqual(Object.keys(map).sort(), Object.keys(languages).filter(lang => lang !== 'zh-CN').sort());
  for (const [lang, labels] of Object.entries(map)) {
    assert.deepEqual(labels, [chatCopy[lang].booksHomeTitle, chatCopy[lang].booksHomeText, chatCopy[lang].booksHomeAction], lang);
  }
  const nodes = Object.fromEntries(['booksHomeTitle', 'booksHomeText', 'booksHomeAction'].map(key => [key, { textContent: chatCopy['zh-CN'][key] }]));
  const fakeDocument = {
    documentElement: { lang: 'fr' },
    querySelector: selector => nodes[selector.match(/data-copy="(\w+)"/)[1]],
  };
  new Function('document', script)(fakeDocument);
  assert.equal(nodes.booksHomeTitle.textContent, chatCopy.fr.booksHomeTitle);
  assert.equal(nodes.booksHomeAction.textContent, chatCopy.fr.booksHomeAction);
});
