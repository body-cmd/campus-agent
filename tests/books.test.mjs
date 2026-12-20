import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  BOOKS_CACHE_STORE,
  BOOKS_SHELF_KEY,
  BooksCache,
  buildGoogleBooksPreviewUrl,
  buildGutendexSearchUrl,
  buildInternetArchiveEmbedUrl,
  buildInternetArchiveItemUrl,
  buildOpenLibraryEditionsUrl,
  buildOpenLibrarySearchUrl,
  buildOpenLibraryWorkUrl,
  createDebouncedThrottled,
  createSerialRateLimiter,
  extractInternetArchiveId,
  gutenbergLinks,
  normalizeBookQuery,
  normalizeIsbn,
  parseOpenLibraryDocs,
  parseOpenLibraryEditions,
  parseWorkDetail,
  readBookShelf,
  searchCacheKey,
  selectGutenbergBook,
  workCacheKey,
  writeBookShelf,
} from '../static/books.js';
import { booksCopy } from '../static/books-copy.js';
import { languages } from '../static/i18n.js';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('Open Library search URLs normalize queries and request only the needed public fields', () => {
  const href = buildOpenLibrarySearchUrl('  The   Odyssey  ');
  const url = new URL(href);
  assert.equal(url.origin, 'https://openlibrary.org');
  assert.equal(url.pathname, '/search.json');
  assert.equal(url.searchParams.get('q'), 'The Odyssey');
  assert.equal(url.searchParams.get('fields'), 'key,title,author_name,first_publish_year,edition_count,isbn,cover_i,language');
  assert.equal(url.searchParams.get('limit'), '20');
  assert.equal(buildOpenLibrarySearchUrl('   '), null);
  assert.equal(normalizeBookQuery('\u3000红楼梦\u3000'), '红楼梦');
});

test('search result parsing keeps valid works, normalizes fields, and dedupes by work key', () => {
  const results = parseOpenLibraryDocs({ docs: [
    {
      key: '/works/OL123W', title: 'The Odyssey', author_name: ['Homer', ''],
      first_publish_year: 1726, edition_count: 42, isbn: ['978-0-14-044913-6', 'bad'], cover_i: 123, language: ['eng'],
    },
    { key: '/works/OL123W', title: 'Duplicate work', author_name: ['Copy'], cover_i: 999 },
    { key: '/authors/OL1A', title: 'Not a work' },
    { key: '/works/OL124W', title: '   ' },
    { key: 'OL125W', title: 'Bare key', author_name: ['Author'], first_publish_year: 1900, edition_count: 2 },
  ] });
  assert.equal(results.length, 2);
  assert.deepEqual(results[0], {
    key: '/works/OL123W',
    olid: 'OL123W',
    title: 'The Odyssey',
    authors: ['Homer'],
    firstPublishYear: 1726,
    editionCount: 42,
    isbns: ['9780140449136'],
    coverId: 123,
    coverUrl: 'https://covers.openlibrary.org/b/id/123-M.jpg',
    languages: ['eng'],
  });
  assert.equal(results[1].key, '/works/OL125W');
  assert.equal(normalizeIsbn('978-0-14-044913-6'), '9780140449136');
  assert.equal(normalizeIsbn('0-8044-6295-X'), '080446295X');
  assert.equal(normalizeIsbn('not-an-isbn'), '');
});

test('work detail, editions, and Internet Archive identifiers are parsed without inventing links', () => {
  const detail = parseWorkDetail({
    key: '/works/OL123W',
    title: 'The Odyssey',
    description: { value: 'A long journey home.' },
    subjects: ['Epic poetry', 'Epic poetry', 'Odysseus'],
  }, {
    key: '/works/OL123W',
    authors: ['Homer'],
    firstPublishYear: 1726,
    editionCount: 42,
    isbns: ['9780140449136'],
    coverId: 123,
  });
  assert.equal(detail.olid, 'OL123W');
  assert.equal(detail.description, 'A long journey home.');
  assert.deepEqual(detail.subjects, ['Epic poetry', 'Odysseus']);
  assert.equal(buildOpenLibraryWorkUrl(detail.key), 'https://openlibrary.org/works/OL123W.json');
  assert.equal(new URL(buildOpenLibraryEditionsUrl(detail.olid, 8)).searchParams.get('limit'), '8');

  const editions = parseOpenLibraryEditions({ entries: [
    { key: '/books/OL1M', title: 'Odyssey', publish_date: '1997', publishers: ['Penguin'], isbn_13: ['9780140449136'] },
    { key: '/books/OL2M', title: 'Odyssey', ocaid: 'odyssey0000home' },
  ] });
  assert.equal(editions.length, 2);
  assert.equal(editions[0].isbns[0], '9780140449136');
  assert.equal(extractInternetArchiveId({ title: 'no copy' }, editions), 'odyssey0000home');
  assert.equal(extractInternetArchiveId({ ocaid: 'bad id with spaces' }), '');
  assert.equal(buildInternetArchiveItemUrl('odyssey0000home'), 'https://archive.org/details/odyssey0000home');
  assert.equal(buildInternetArchiveEmbedUrl('odyssey0000home'), 'https://archive.org/embed/odyssey0000home');
});

test('Gutendex selection prefers title/author matches and exposes only HTTPS text or EPUB links', () => {
  const url = new URL(buildGutendexSearchUrl('The Odyssey', ['Homer']));
  assert.equal(url.origin, 'https://gutendex.com');
  assert.equal(url.searchParams.get('search'), 'The Odyssey Homer');
  assert.equal(url.searchParams.get('copyright'), 'false');
  const match = selectGutenbergBook({ results: [
    { title: 'Odysseys of the World', authors: [{ name: 'Somebody Else' }], formats: {} },
    {
      id: 1727,
      title: 'The Odyssey',
      authors: [{ name: 'Homer' }],
      formats: {
        'text/plain; charset=utf-8': 'https://www.gutenberg.org/files/1727/1727-0.txt',
        'application/epub+zip': 'https://www.gutenberg.org/ebooks/1727.epub3.images',
        'text/html': 'https://www.gutenberg.org/files/1727/1727-h/1727-h.htm',
      },
    },
  ] }, 'The Odyssey', ['Homer']);
  assert.equal(match.id, 1727);
  assert.deepEqual(gutenbergLinks(match), {
    text: 'https://www.gutenberg.org/files/1727/1727-0.txt',
    epub: 'https://www.gutenberg.org/ebooks/1727.epub3.images',
    page: 'https://www.gutenberg.org/ebooks/1727',
  });
  assert.equal(selectGutenbergBook({ results: [{ title: ' completely different ', authors: [] }] }, 'The Odyssey', ['Homer']), null);
});

test('Google Books links are preview pages with an ISBN when available, never API calls', () => {
  const byIsbn = new URL(buildGoogleBooksPreviewUrl({ title: 'The Odyssey', authors: ['Homer'], isbns: ['9780140449136'] }));
  assert.equal(byIsbn.origin, 'https://books.google.com');
  assert.equal(byIsbn.pathname, '/books');
  assert.equal(byIsbn.searchParams.get('vid'), 'ISBN9780140449136');
  const byQuery = new URL(buildGoogleBooksPreviewUrl({ title: 'The Odyssey', authors: ['Homer'], isbns: [] }));
  assert.equal(byQuery.searchParams.get('q'), 'The Odyssey Homer');
  assert.ok(!buildGoogleBooksPreviewUrl({ title: 'x' }).includes('googleapis'));
});

function fakeIndexedDb() {
  const data = new Map();
  const request = result => {
    const req = { result, error: null };
    queueMicrotask(() => req.onsuccess?.());
    return req;
  };
  return {
    data,
    transaction(name, mode) {
      assert.equal(name, BOOKS_CACHE_STORE);
      assert.ok(['readonly', 'readwrite'].includes(mode));
      return {
        objectStore(store) {
          assert.equal(store, BOOKS_CACHE_STORE);
          return {
            get: key => request(structuredClone(data.get(key))),
            put(value, key) {
              data.set(key, structuredClone(value));
              return request(undefined);
            },
          };
        },
      };
    },
  };
}

test('cache keys are stable and IndexedDB read/write honors expiry', async () => {
  assert.equal(searchCacheKey('  The   Odyssey '), 'search:v1:20:the odyssey');
  assert.equal(workCacheKey('/works/OL123W'), 'work:v1:OL123W');
  assert.equal(workCacheKey('/authors/OL1A'), '');

  const db = fakeIndexedDb();
  const cache = new BooksCache(db, { ttlMs: 1000 });
  const value = [{ title: 'Cached book' }];
  const record = await cache.write('search:v1:20:the odyssey', value, 5000);
  assert.deepEqual(record, { createdAt: 5000, expiresAt: 6000, value });
  assert.deepEqual(await cache.read('search:v1:20:the odyssey', 5999), value);
  assert.equal(await cache.read('search:v1:20:the odyssey', 6000), null);
  assert.equal(await cache.read('missing', 1000), null);
});

function timerHarness() {
  let time = 0;
  const timers = new Set();
  return {
    now: () => time,
    delay(callback, ms) {
      const timer = { callback, at: time + ms, cancelled: false };
      timers.add(timer);
      return timer;
    },
    cancelDelay(timer) {
      timer.cancelled = true;
      timers.delete(timer);
    },
    async advance(ms) {
      time += ms;
      const due = [...timers].filter(timer => timer.at <= time && !timer.cancelled).sort((a, b) => a.at - b.at);
      for (const timer of due) {
        timers.delete(timer);
        timer.callback();
      }
      await Promise.resolve();
      await Promise.resolve();
    },
  };
}

test('debounced throttling collapses keystrokes and keeps searches at least one second apart', async () => {
  const clock = timerHarness();
  const calls = [];
  const schedule = createDebouncedThrottled(query => {
    calls.push({ query, at: clock.now() });
  }, {
    debounceMs: 350,
    minIntervalMs: 1100,
    now: clock.now,
    delay: clock.delay,
    cancelDelay: clock.cancelDelay,
  });

  schedule('红');
  await clock.advance(100);
  schedule('红楼');
  await clock.advance(100);
  schedule('红楼梦');
  await clock.advance(349);
  assert.deepEqual(calls, []);
  await clock.advance(1);
  assert.deepEqual(calls, [{ query: '红楼梦', at: 550 }]);

  schedule('三国演义');
  await clock.advance(1099);
  assert.equal(calls.length, 1);
  await clock.advance(1);
  assert.deepEqual(calls[1], { query: '三国演义', at: 1650 });
});

test('serial rate limiter waits at least the configured interval between Open Library requests', async () => {
  let time = 1000;
  const sleeps = [];
  const limiter = createSerialRateLimiter({
    minIntervalMs: 1100,
    now: () => time,
    sleep: async ms => {
      sleeps.push(ms);
      time += ms;
    },
  });
  const values = await Promise.all([
    limiter(() => 'first'),
    limiter(() => 'second'),
    limiter(() => 'third'),
  ]);
  assert.deepEqual(values, ['first', 'second', 'third']);
  assert.deepEqual(sleeps, [1100, 1100]);
});

test('bookshelf localStorage read/write validates, dedupes, and preserves only portable book data', () => {
  const data = new Map();
  const storage = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
  };
  const book = {
    key: '/works/OL123W',
    title: 'The Odyssey',
    authors: ['Homer'],
    firstPublishYear: 1726,
    editionCount: 42,
    isbns: ['9780140449136'],
    coverId: 123,
    extra: 'not stored',
  };
  const saved = writeBookShelf(storage, [book, { ...book, title: 'Duplicate' }, { key: 'bad', title: 'Bad' }]);
  assert.equal(saved.length, 1);
  assert.equal(data.has(BOOKS_SHELF_KEY), true);
  assert.equal(saved[0].coverUrl, 'https://covers.openlibrary.org/b/id/123-M.jpg');
  assert.equal(saved[0].extra, undefined);
  assert.deepEqual(readBookShelf(storage), saved);
  storage.setItem(BOOKS_SHELF_KEY, '{"not":"an array"}');
  assert.throws(() => readBookShelf(storage), /Invalid bookshelf storage/);
});

test('books copy is complete in all seven languages and states local-only storage clearly', () => {
  const expected = Object.keys(booksCopy['zh-CN']).sort();
  assert.ok(expected.length >= 45);
  for (const lang of Object.keys(languages)) {
    assert.deepEqual(Object.keys(booksCopy[lang] ?? {}).sort(), expected, `booksCopy.${lang} keys`);
    assert.ok(booksCopy[lang].privacy.length > 20, `booksCopy.${lang}.privacy`);
    assert.ok(booksCopy[lang].noBorrowable.trim(), `booksCopy.${lang}.noBorrowable`);
  }
  assert.match(booksCopy['zh-CN'].privacy, /只保存在当前浏览器/);
  assert.match(booksCopy['zh-CN'].privacy, /服务器不保存/);
  assert.match(booksCopy.en.privacy, /stay in this browser/);
  assert.match(booksCopy.en.privacy, /server does not keep/);
});

test('books page wires module, styles, localized prepaint, nav entry, and no piracy source', async () => {
  const html = await read('static/books.html');
  const js = await read('static/books.js');
  const css = await read('static/books.css');
  const copy = await read('static/books-copy.js');
  assert.match(html, /campus-agent:language/);
  assert.match(html, /document\.documentElement\.lang/);
  assert.match(html, /href="\/static\/books\.css"/);
  assert.match(html, /src="\/static\/books\.js"/);
  assert.match(html, /href="\/books"[^>]*aria-current="page"/);
  assert.match(html, /id="book-search"/);
  assert.match(html, /id="shelf-list"/);
  assert.match(css, /reader-frame iframe/);
  assert.match(js, /indexedDB/i);
  assert.match(js, /localStorage/);
  assert.match(js, /createDebouncedThrottled/);
  assert.match(js, /archive\.org\/embed/);
  const allowedHosts = new Set([
    'openlibrary.org', 'covers.openlibrary.org', 'archive.org', 'gutendex.com',
    'books.google.com', 'www.gutenberg.org', 'fonts.googleapis.com', 'fonts.gstatic.com',
  ]);
  for (const source of [html, js, css, copy]) {
    const urls = source.match(/https?:\/\/[^\s"'<>\\)]+/g) ?? [];
    assert.deepEqual([...new Set(urls.map(value => new URL(value).host))].filter(host => !allowedHosts.has(host)), []);
    assert.doesNotMatch(source, /www\.googleapis\.com\/books/);
  }
});
