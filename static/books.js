import { installLanguagePicker, translate } from './i18n.js';
import { plannerCopy } from './planner-copy.js';
import { booksCopy } from './books-copy.js';

export const OPEN_LIBRARY_SEARCH_FIELDS = 'key,title,author_name,first_publish_year,edition_count,isbn,cover_i,language';
export const OPEN_LIBRARY_SEARCH_LIMIT = 20;
export const BOOKS_CACHE_DB = 'campus-agent-books';
export const BOOKS_CACHE_STORE = 'entries';
export const BOOKS_CACHE_VERSION = 1;
export const BOOKS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const BOOKS_SHELF_KEY = 'campus-agent:books:shelf:v1';
export const OPEN_LIBRARY_TIMEOUT_MS = 10000;
export const GUTENDEX_TIMEOUTS_MS = Object.freeze([8000, 16000]);
export const GUTENDEX_RETRY_DELAY_MS = 1200;
export const COVER_THUMB_MAX_LENGTH = 16000;

const t = (key, vars) => translate(booksCopy, key, vars);
const tp = (key, vars) => translate(plannerCopy, key, vars);

export function normalizeBookQuery(value) {
  return String(value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ');
}

export function normalizeIsbn(value) {
  const compact = String(value ?? '').replace(/[-\s]/g, '').toUpperCase();
  return /^(?:\d{9}[\dX]|\d{13})$/.test(compact) ? compact : '';
}

export function buildOpenLibrarySearchUrl(query, limit = OPEN_LIBRARY_SEARCH_LIMIT) {
  const q = normalizeBookQuery(query);
  if (!q) return null;
  const url = new URL('https://openlibrary.org/search.json');
  url.searchParams.set('q', q);
  url.searchParams.set('fields', OPEN_LIBRARY_SEARCH_FIELDS);
  url.searchParams.set('limit', String(limit));
  return url.toString();
}

export function normalizeWorkKey(value) {
  if (typeof value !== 'string') return '';
  let text = value.trim();
  if (!text) return '';
  text = text.replace(/^https?:\/\/openlibrary\.org/i, '').replace(/\.json$/i, '').replace(/\/+$/, '');
  const parts = text.split('/').filter(Boolean);
  const id = parts.length === 2 && parts[0] === 'works' ? parts[1] : parts.length === 1 ? parts[0] : '';
  return /^OL[\dA-Z]+W$/i.test(id) ? `/works/${id.toUpperCase()}` : '';
}

export function workOlid(key) {
  const normalized = normalizeWorkKey(key);
  return normalized ? normalized.split('/').pop() : '';
}

export function coverUrl(coverId, size = 'M') {
  const id = Number(coverId);
  if (!Number.isInteger(id) || id <= 0 || !['S', 'M', 'L'].includes(size)) return '';
  return `https://covers.openlibrary.org/b/id/${id}-${size}.jpg`;
}

export function isCoverThumb(value) {
  return typeof value === 'string' && value.length <= COVER_THUMB_MAX_LENGTH
    && /^data:image\/(?:jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}

const SLIP_CJK_RUN = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3005\u30fc]+/u;
const SLIP_LEADING_ARTICLE = /^(?:(?:the|an?|les?|la|el|los|las|une?|der|die|das)\s+|l['’]\s*)/i;

export function coverSlipText(title, maxCjk = 4) {
  const text = String(title ?? '').normalize('NFKC').replace(/^[\s\p{P}\p{S}]+/u, '').trim();
  const cjk = SLIP_CJK_RUN.exec(text);
  if (cjk) return [...cjk[0]].slice(0, maxCjk).join('');
  const word = /[\p{L}\p{N}][\p{L}\p{N}\p{M}'’-]*/u.exec(text.replace(SLIP_LEADING_ARTICLE, ''));
  return word ? [...word[0]].slice(0, 14).join('') : '·';
}

function stringArray(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(item => typeof item === 'string' && item.trim()).map(item => item.trim()))];
}

function optionalInteger(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isInteger(number) ? number : null;
}

export function parseOpenLibraryDocs(payload, limit = OPEN_LIBRARY_SEARCH_LIMIT) {
  const docs = Array.isArray(payload?.docs) ? payload.docs : [];
  const seen = new Set();
  const results = [];
  for (const doc of docs) {
    if (!doc || typeof doc !== 'object') continue;
    const key = normalizeWorkKey(doc.key);
    const title = typeof doc.title === 'string' ? doc.title.trim() : '';
    if (!key || !title || seen.has(key)) continue;
    seen.add(key);
    const coverIdValue = optionalInteger(doc.cover_i);
    const coverId = coverIdValue > 0 ? coverIdValue : null;
    const firstPublishYear = optionalInteger(doc.first_publish_year);
    const editionCount = Number.isInteger(Number(doc.edition_count)) && Number(doc.edition_count) >= 0 ? Number(doc.edition_count) : 0;
    const isbns = [...new Set(stringArray(doc.isbn).map(normalizeIsbn).filter(Boolean))].slice(0, 8);
    results.push({
      key,
      olid: workOlid(key),
      title,
      authors: stringArray(doc.author_name).slice(0, 6),
      firstPublishYear,
      editionCount,
      isbns,
      coverId,
      coverUrl: coverId === null ? '' : coverUrl(coverId),
      languages: stringArray(doc.language).slice(0, 8),
    });
    if (results.length >= limit) break;
  }
  return results;
}

export function openLibraryText(value) {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object' && typeof value.value === 'string') return value.value.trim();
  return '';
}

function archiveIdCandidate(value) {
  if (typeof value !== 'string') return '';
  let candidate = value.trim();
  const link = /^https?:\/\/archive\.org\/(?:details|stream)\/([^/?#]+)/i.exec(candidate);
  if (link) {
    try { candidate = decodeURIComponent(link[1]); } catch { candidate = link[1]; }
  }
  return /^[A-Za-z0-9][A-Za-z0-9._-]{2,199}$/.test(candidate) ? candidate : '';
}

export function internetArchiveIdFrom(record) {
  if (!record || typeof record !== 'object') return '';
  for (const key of ['ocaid', 'archiveId', 'identifier', 'internet_archive', 'internet_archive_id', 'ia', 'ia_id']) {
    const value = record[key];
    for (const candidate of Array.isArray(value) ? value : [value]) {
      const id = archiveIdCandidate(candidate);
      if (id) return id;
    }
  }
  const identifiers = record.identifiers;
  if (identifiers && typeof identifiers === 'object') {
    for (const key of ['internet_archive', 'archive_org', 'ia']) {
      const value = identifiers[key];
      for (const candidate of Array.isArray(value) ? value : [value]) {
        const id = archiveIdCandidate(candidate);
        if (id) return id;
      }
    }
  }
  return '';
}

export function extractInternetArchiveId(...records) {
  for (const record of records) {
    if (Array.isArray(record)) {
      const id = extractInternetArchiveId(...record);
      if (id) return id;
    } else {
      const id = internetArchiveIdFrom(record);
      if (id) return id;
    }
  }
  return '';
}

export function parseOpenLibraryEditions(payload, limit = 8) {
  const entries = Array.isArray(payload?.entries) ? payload.entries : [];
  const editions = [];
  const seen = new Set();
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const key = typeof entry.key === 'string' ? entry.key : '';
    if (key && seen.has(key)) continue;
    if (key) seen.add(key);
    const isbns = [...new Set([
      ...stringArray(entry.isbn_13),
      ...stringArray(entry.isbn_10),
    ].map(normalizeIsbn).filter(Boolean))].slice(0, 4);
    editions.push({
      key,
      title: typeof entry.title === 'string' ? entry.title.trim() : '',
      publishDate: typeof entry.publish_date === 'string' ? entry.publish_date.trim() : '',
      publishers: stringArray(entry.publishers).slice(0, 3),
      isbns,
      archiveId: internetArchiveIdFrom(entry),
    });
    if (editions.length >= limit) break;
  }
  return editions;
}

export function parseWorkDetail(payload, fallback = {}) {
  const key = normalizeWorkKey(payload?.key ?? fallback.key);
  const title = typeof payload?.title === 'string' && payload.title.trim() ? payload.title.trim() : fallback.title ?? '';
  return {
    key,
    olid: workOlid(key),
    title,
    authors: Array.isArray(fallback.authors) ? fallback.authors : [],
    description: openLibraryText(payload?.description),
    subjects: stringArray(payload?.subjects).slice(0, 24),
    firstPublishYear: fallback.firstPublishYear ?? null,
    editionCount: fallback.editionCount ?? 0,
    isbns: Array.isArray(fallback.isbns) ? fallback.isbns : [],
    coverId: fallback.coverId ?? null,
    coverUrl: fallback.coverUrl ?? (fallback.coverId ? coverUrl(fallback.coverId) : ''),
  };
}

export function buildOpenLibraryWorkUrl(olid) {
  const id = workOlid(olid);
  return id ? `https://openlibrary.org/works/${id}.json` : null;
}

export function buildOpenLibraryEditionsUrl(olid, limit = 8) {
  const id = workOlid(olid);
  if (!id) return null;
  const url = new URL(`https://openlibrary.org/works/${id}/editions.json`);
  url.searchParams.set('limit', String(limit));
  return url.toString();
}

export function buildOpenLibraryWorkPageUrl(olid) {
  const id = workOlid(olid);
  return id ? `https://openlibrary.org/works/${id}` : null;
}

export function buildInternetArchiveItemUrl(id) {
  const archiveId = archiveIdCandidate(id);
  return archiveId ? `https://archive.org/details/${encodeURIComponent(archiveId)}` : null;
}

export function buildInternetArchiveEmbedUrl(id) {
  const archiveId = archiveIdCandidate(id);
  return archiveId ? `https://archive.org/embed/${encodeURIComponent(archiveId)}` : null;
}

export function buildGutendexSearchUrl(title, authors = []) {
  const query = normalizeBookQuery([title, authors[0] ?? ''].join(' '));
  if (!query) return null;
  const url = new URL('https://gutendex.com/books/');
  url.searchParams.set('search', query);
  url.searchParams.set('copyright', 'false');
  return url.toString();
}

export function buildGutenbergSearchUrl(title, authors = []) {
  const query = normalizeBookQuery([title, authors[0] ?? ''].join(' '));
  if (!query) return null;
  const url = new URL('https://www.gutenberg.org/ebooks/search/');
  url.searchParams.set('query', query);
  return url.toString();
}

export function normalizeTitleForMatch(value) {
  return String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
}

export function selectGutenbergBook(payload, title, authors = []) {
  const results = Array.isArray(payload?.results) ? payload.results : [];
  const wantedTitle = normalizeTitleForMatch(title);
  const wantedAuthors = authors.map(normalizeTitleForMatch).filter(Boolean);
  let best = null;
  let bestScore = 0;
  for (const book of results) {
    if (!book || typeof book !== 'object' || typeof book.title !== 'string') continue;
    const candidateTitle = normalizeTitleForMatch(book.title);
    if (!candidateTitle) continue;
    let score = 0;
    if (candidateTitle === wantedTitle) score += 3;
    else if (candidateTitle.includes(wantedTitle) || wantedTitle.includes(candidateTitle)) score += 2;
    const names = Array.isArray(book.authors) ? book.authors.map(author => normalizeTitleForMatch(author?.name)) : [];
    if (!wantedAuthors.length || names.some(name => wantedAuthors.some(wanted => name.includes(wanted) || wanted.includes(name)))) score += 1;
    if (score >= 2 && score > bestScore) {
      best = book;
      bestScore = score;
    }
  }
  return best;
}

function httpsLink(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function gutenbergLinks(book) {
  const formats = book?.formats && typeof book.formats === 'object' ? book.formats : {};
  const entries = Object.entries(formats);
  const pick = predicate => {
    for (const [type, href] of entries) {
      if (predicate(type) && typeof href === 'string') {
        const valid = httpsLink(href);
        if (valid) return valid;
      }
    }
    return null;
  };
  return {
    text: pick(type => type.startsWith('text/plain')),
    epub: pick(type => type.includes('epub')),
    page: typeof book?.id === 'number' ? `https://www.gutenberg.org/ebooks/${book.id}` : null,
  };
}

export function buildGoogleBooksPreviewUrl(book) {
  if (!book?.title) return null;
  const url = new URL('https://books.google.com/books');
  const isbn = (Array.isArray(book.isbns) ? book.isbns : []).map(normalizeIsbn).find(Boolean);
  if (isbn) url.searchParams.set('vid', `ISBN${isbn}`);
  else url.searchParams.set('q', normalizeBookQuery([book.title, ...(book.authors ?? []).slice(0, 1)].join(' ')));
  return url.toString();
}

export function searchCacheKey(query, limit = OPEN_LIBRARY_SEARCH_LIMIT) {
  return `search:v1:${limit}:${normalizeBookQuery(query).toLowerCase()}`;
}

export function workCacheKey(key) {
  const olid = workOlid(key);
  return olid ? `work:v1:${olid}` : '';
}

export function gutenbergCacheKey(key) {
  const olid = workOlid(key);
  return olid ? `gutenberg:v1:${olid}` : '';
}

export function sanitizeGutenbergLinks(value) {
  const link = href => {
    const valid = typeof href === 'string' ? httpsLink(href) : null;
    return valid && /(^|\.)gutenberg\.org$/i.test(new URL(valid).hostname) ? valid : null;
  };
  return { text: link(value?.text), epub: link(value?.epub), page: link(value?.page) };
}

export function cacheRecord(value, now = Date.now(), ttlMs = BOOKS_CACHE_TTL_MS) {
  return { createdAt: now, expiresAt: now + ttlMs, value };
}

function idbRequest(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

export function openBooksDatabase(indexedDBImpl = globalThis.indexedDB) {
  return new Promise((resolve, reject) => {
    if (!indexedDBImpl) {
      resolve(null);
      return;
    }
    const request = indexedDBImpl.open(BOOKS_CACHE_DB, BOOKS_CACHE_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(BOOKS_CACHE_STORE)) db.createObjectStore(BOOKS_CACHE_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
    request.onblocked = () => reject(new Error('IndexedDB upgrade blocked'));
  });
}

export class BooksCache {
  constructor(db, { ttlMs = BOOKS_CACHE_TTL_MS } = {}) {
    this.db = db;
    this.ttlMs = ttlMs;
  }

  objectStore(mode = 'readonly') {
    return this.db.transaction(BOOKS_CACHE_STORE, mode).objectStore(BOOKS_CACHE_STORE);
  }

  async read(key, now = Date.now()) {
    if (!this.db || !key) return null;
    const entry = await idbRequest(this.objectStore('readonly').get(key));
    if (!entry || typeof entry !== 'object' || !('value' in entry) || typeof entry.expiresAt !== 'number') return null;
    if (entry.expiresAt <= now) return null;
    return entry.value;
  }

  async write(key, value, now = Date.now()) {
    if (!this.db || !key) throw new Error('Missing cache key');
    const record = cacheRecord(value, now, this.ttlMs);
    await idbRequest(this.objectStore('readwrite').put(record, key));
    return record;
  }
}

export async function createBooksCache(indexedDBImpl = globalThis.indexedDB) {
  const db = await openBooksDatabase(indexedDBImpl);
  return db ? new BooksCache(db) : null;
}

function shelfBook(value) {
  const key = normalizeWorkKey(value?.key);
  const title = typeof value?.title === 'string' ? value.title.trim() : '';
  if (!key || !title) return null;
  const coverIdValue = optionalInteger(value.coverId);
  const coverId = coverIdValue > 0 ? coverIdValue : null;
  return {
    key,
    olid: workOlid(key),
    title,
    authors: Array.isArray(value.authors) ? value.authors.filter(author => typeof author === 'string').slice(0, 6) : [],
    firstPublishYear: optionalInteger(value.firstPublishYear),
    editionCount: Number.isInteger(Number(value.editionCount)) && Number(value.editionCount) >= 0 ? Number(value.editionCount) : 0,
    isbns: Array.isArray(value.isbns) ? value.isbns.map(normalizeIsbn).filter(Boolean).slice(0, 8) : [],
    coverId,
    coverUrl: coverId === null ? '' : coverUrl(coverId),
    coverThumb: coverId !== null && isCoverThumb(value.coverThumb) ? value.coverThumb : '',
  };
}

export function readBookShelf(storage) {
  const raw = storage.getItem(BOOKS_SHELF_KEY);
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('Invalid bookshelf storage');
  const seen = new Set();
  const books = [];
  for (const item of parsed) {
    const book = shelfBook(item);
    if (!book || seen.has(book.key)) continue;
    seen.add(book.key);
    books.push(book);
  }
  return books;
}

export function writeBookShelf(storage, books) {
  if (!Array.isArray(books)) throw new Error('Bookshelf must be an array');
  const seen = new Set();
  const clean = [];
  for (const item of books.slice(0, 100)) {
    const book = shelfBook(item);
    if (!book || seen.has(book.key)) continue;
    seen.add(book.key);
    clean.push(book);
  }
  storage.setItem(BOOKS_SHELF_KEY, JSON.stringify(clean));
  return clean;
}

export function createDebouncedThrottled(fn, {
  debounceMs = 350,
  minIntervalMs = 1100,
  now = () => Date.now(),
  delay = (callback, ms) => setTimeout(callback, ms),
  cancelDelay = timer => clearTimeout(timer),
  onError = () => {},
} = {}) {
  let timer = null;
  let lastStart = null;
  let running = false;
  let queued = null;
  function invoke(args) {
    running = true;
    lastStart = now();
    Promise.resolve()
      .then(() => fn(...args))
      .catch(onError)
      .finally(() => {
        running = false;
        if (queued) schedule(...queued);
      });
  }

  function schedule(...args) {
    queued = args;
    if (timer !== null) cancelDelay(timer);
    const throttleWait = lastStart === null ? 0 : Math.max(0, lastStart + minIntervalMs - now());
    timer = delay(() => {
      timer = null;
      if (!queued) return;
      const next = queued;
      queued = null;
      const throttled = lastStart !== null && now() - lastStart < minIntervalMs;
      if (running || throttled) {
        schedule(...next);
        return;
      }
      invoke(next);
    }, Math.max(debounceMs, throttleWait));
  }

  schedule.cancel = () => {
    if (timer !== null) cancelDelay(timer);
    timer = null;
    queued = null;
  };
  return schedule;
}

export function createSerialRateLimiter({
  minIntervalMs = 1100,
  now = () => Date.now(),
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
} = {}) {
  let tail = Promise.resolve();
  let lastStart = null;
  return task => {
    const run = tail.then(async () => {
      if (lastStart !== null) {
        const wait = Math.max(0, lastStart + minIntervalMs - now());
        if (wait) await sleep(wait);
      }
      lastStart = now();
      return task();
    });
    tail = run.catch(() => {});
    return run;
  };
}

export class HttpError extends Error {
  constructor(status) {
    super(`HTTP ${status}`);
    this.name = 'HttpError';
    this.status = status;
  }
}

export function isRetryableError(error) {
  return !(error instanceof HttpError) || error.status === 429 || error.status >= 500;
}

export async function fetchJson(url, { timeoutMs = OPEN_LIBRARY_TIMEOUT_MS, fetchImpl = globalThis.fetch } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (!response.ok) throw new HttpError(response.status);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function withRetries(task, {
  timeouts = GUTENDEX_TIMEOUTS_MS,
  retryDelayMs = GUTENDEX_RETRY_DELAY_MS,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
  shouldRetry = isRetryableError,
  onRetry = () => {},
} = {}) {
  let lastError = new Error('No attempts');
  for (let attempt = 0; attempt < timeouts.length; attempt += 1) {
    if (attempt) {
      onRetry(attempt, lastError);
      await sleep(retryDelayMs);
    }
    try {
      return await task(timeouts[attempt], attempt);
    } catch (error) {
      lastError = error;
      if (!shouldRetry(error)) break;
    }
  }
  throw lastError;
}

export async function createCoverThumb(url, { width = 72, height = 108, fetchImpl = globalThis.fetch } = {}) {
  const response = await fetchImpl(url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new HttpError(response.status);
  const bitmap = await createImageBitmap(await response.blob());
  try {
    if (bitmap.width < 8 || bitmap.height < 8) return '';
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const scale = Math.max(width / bitmap.width, height / bitmap.height);
    const drawWidth = bitmap.width * scale;
    const drawHeight = bitmap.height * scale;
    canvas.getContext('2d').drawImage(bitmap, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
    const data = canvas.toDataURL('image/jpeg', 0.72);
    return isCoverThumb(data) ? data : '';
  } finally {
    bitmap.close?.();
  }
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function externalLink(href, text, className = 'source-action') {
  const link = element('a', className, text);
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function bootBooksPage() {
  const $ = id => document.getElementById(id);
  document.title = t('title');
  for (const node of document.querySelectorAll('[data-copy]')) node.textContent = tp(node.dataset.copy);
  for (const node of document.querySelectorAll('[data-label]')) node.setAttribute('aria-label', tp(node.dataset.label));
  for (const node of document.querySelectorAll('[data-books]')) node.textContent = t(node.dataset.books);
  for (const node of document.querySelectorAll('[data-books-label]')) node.setAttribute('aria-label', t(node.dataset.booksLabel));
  installLanguagePicker($('planner-language'));

  const school = new URLSearchParams(location.search).get('school');
  if (school) {
    for (const link of document.querySelectorAll('header nav a')) {
      const url = new URL(link.href);
      if (url.origin !== location.origin) continue;
      url.searchParams.set('school', school);
      link.href = url.pathname + url.search;
    }
  }

  const input = $('book-search');
  const form = $('book-search-form');
  const statusEl = $('book-status');
  const resultsEl = $('book-results');
  const resultCountEl = $('result-count');
  const detailEl = $('book-detail');
  const shelfList = $('shelf-list');
  const shelfStatus = $('shelf-status');
  input.placeholder = t('searchPlaceholder');
  input.setAttribute('aria-label', t('searchLabel'));

  const cachePromise = createBooksCache().catch(() => null);
  const openLibraryQueue = createSerialRateLimiter();
  const resultMap = new Map();
  let shelfBooks = [];
  let shelfReadable = true;
  let searchToken = 0;
  let detailToken = 0;
  let activeDetailKey = '';

  try {
    shelfBooks = readBookShelf(localStorage);
  } catch {
    shelfReadable = false;
  }

  function report(message, isError = false) {
    statusEl.toggleAttribute('data-error', isError);
    statusEl.textContent = message;
  }

  function shelfReport(message, isError = false) {
    shelfStatus.toggleAttribute('data-error', isError);
    shelfStatus.textContent = message;
  }

  function emptyNote(message) {
    return element('p', 'empty', message);
  }

  function errorNotice(message, onRetry) {
    const notice = element('div', 'books-notice');
    notice.setAttribute('role', 'alert');
    notice.append(element('p', '', message));
    if (onRetry) {
      const retry = element('button', 'secondary', t('retry'));
      retry.type = 'button';
      retry.addEventListener('click', onRetry);
      notice.append(retry);
    }
    return notice;
  }

  function coverKey(book) {
    return `${book.key}|${book.coverUrl || coverUrl(book.coverId)}`;
  }

  function coverNode(book, large = false) {
    const cover = element('span', large ? 'book-cover book-cover--large' : 'book-cover');
    const url = book.coverUrl || coverUrl(book.coverId);
    cover.dataset.coverKey = coverKey(book);
    const slip = element('span', 'book-slip');
    slip.setAttribute('aria-hidden', 'true');
    slip.append(element('span', 'book-slip-text', coverSlipText(book.title)));
    cover.append(slip);
    if (!url) {
      cover.classList.add('book-cover--empty');
      return cover;
    }
    if (isCoverThumb(book.coverThumb)) {
      const thumb = document.createElement('img');
      thumb.className = 'book-cover-thumb';
      thumb.alt = '';
      thumb.decoding = 'sync';
      thumb.src = book.coverThumb;
      cover.append(thumb);
    }
    const img = document.createElement('img');
    img.className = 'book-cover-image';
    img.alt = t('coverAlt', { title: book.title });
    img.loading = large ? 'eager' : 'lazy';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    const fail = () => {
      img.remove();
      cover.querySelector('.book-cover-thumb')?.remove();
      cover.classList.remove('is-loaded');
      cover.classList.add('book-cover--empty');
    };
    img.addEventListener('load', () => (img.naturalWidth < 8 ? fail() : cover.classList.add('is-loaded')), { once: true });
    img.addEventListener('error', fail, { once: true });
    img.src = url;
    cover.append(img);
    if (img.complete && img.naturalWidth >= 8) cover.classList.add('is-loaded');
    return cover;
  }

  function renderResults(results, cached = false) {
    resultMap.clear();
    resultsEl.replaceChildren();
    resultCountEl.textContent = results.length ? t('resultCount', { count: results.length }) : '';
    if (!results.length) {
      resultsEl.append(emptyNote(t('noResults')));
      report('');
      return;
    }
    const list = element('ol', 'book-results-list');
    list.setAttribute('role', 'list');
    for (const book of results) {
      resultMap.set(book.key, book);
      const item = element('li', 'book-result-item');
      const button = element('button', 'book-hit');
      button.type = 'button';
      button.addEventListener('click', () => openDetails(book));
      const body = element('span', 'book-hit-body');
      const title = element('span', 'book-title', book.title);
      const author = element('span', 'book-author', book.authors.join(', ') || t('unknownAuthor'));
      title.title = title.textContent;
      author.title = author.textContent;
      body.append(title, author);
      const meta = [];
      if (book.firstPublishYear) meta.push(t('firstPublished', { year: book.firstPublishYear }));
      if (book.editionCount) meta.push(t('editionCount', { count: book.editionCount }));
      if (meta.length) body.append(element('span', 'book-meta', meta.join(' · ')));
      button.append(coverNode(book), body, element('span', 'book-open', t('openWork')));
      item.append(button);
      list.append(item);
    }
    resultsEl.append(list);
    report(cached ? t('cached') : '');
  }

  function clearResults() {
    resultMap.clear();
    resultCountEl.textContent = '';
    resultsEl.replaceChildren(emptyNote(t('emptyPrompt')));
    report('');
  }

  function isShelfed(key) {
    return shelfBooks.some(book => book.key === key);
  }

  function updateShelfButton(button, key) {
    const saved = isShelfed(key);
    button.textContent = saved ? t('removeShelf') : t('saveShelf');
    button.setAttribute('aria-pressed', String(saved));
  }

  function renderShelf() {
    const previousCovers = new Map([...shelfList.querySelectorAll('.book-cover[data-cover-key]')]
      .map(node => [node.dataset.coverKey, node]));
    shelfList.replaceChildren();
    if (!shelfReadable) {
      shelfReport(t('shelfError'), true);
      return;
    }
    if (!shelfBooks.length) {
      shelfList.append(emptyNote(t('shelfEmpty')));
      return;
    }
    for (const book of shelfBooks) {
      const item = element('div', 'shelf-item');
      const open = element('button', 'shelf-open');
      open.type = 'button';
      const title = element('span', 'shelf-title', book.title);
      const author = element('span', 'shelf-author', book.authors.join(', ') || t('unknownAuthor'));
      title.title = title.textContent;
      author.title = author.textContent;
      open.append(previousCovers.get(coverKey(book)) ?? coverNode(book), title, author);
      open.addEventListener('click', () => openDetails(book));
      const remove = element('button', 'secondary shelf-remove', t('removeShelf'));
      remove.type = 'button';
      remove.addEventListener('click', () => toggleShelf(book));
      item.append(open, remove);
      shelfList.append(item);
    }
  }

  function toggleShelf(book, button) {
    try {
      const current = readBookShelf(localStorage);
      const exists = current.some(item => item.key === book.key);
      const next = exists ? current.filter(item => item.key !== book.key) : [book, ...current];
      shelfBooks = writeBookShelf(localStorage, next);
      shelfReadable = true;
      renderShelf();
      shelfReport(exists ? t('shelfRemoved') : t('shelfSaved'));
      if (button) updateShelfButton(button, book.key);
      if (!exists) storeCoverThumb(book);
    } catch {
      shelfReport(t('shelfError'), true);
    }
  }

  async function storeCoverThumb(book) {
    const url = book.coverUrl || coverUrl(book.coverId);
    if (!url || isCoverThumb(book.coverThumb) || typeof createImageBitmap !== 'function') return;
    try {
      const thumb = await createCoverThumb(url);
      if (!thumb) return;
      const current = readBookShelf(localStorage);
      if (!current.some(item => item.key === book.key && !item.coverThumb)) return;
      shelfBooks = writeBookShelf(localStorage, current.map(item => (item.key === book.key ? { ...item, coverThumb: thumb } : item)));
    } catch {}
  }

  function backfillShelfThumbs() {
    shelfBooks.filter(book => book.coverUrl && !book.coverThumb).slice(0, 24)
      .reduce((chain, book) => chain.then(() => storeCoverThumb(book)), Promise.resolve());
  }

  function appendSubjects(parent, subjects) {
    const heading = element('h3', '', t('subjectsHeading'));
    parent.append(heading);
    if (!subjects.length) {
      parent.append(element('p', 'section-note', t('noSubjects')));
      return;
    }
    const list = element('ul', 'subject-list');
    for (const subject of subjects.slice(0, 12)) {
      const chip = element('button', 'subject-chip', subject);
      chip.type = 'button';
      chip.addEventListener('click', () => {
        input.value = subject;
        scheduleSearch(subject);
        input.focus();
      });
      const item = document.createElement('li');
      item.append(chip);
      list.append(item);
    }
    parent.append(list);
  }

  function appendEditions(parent, editions) {
    parent.append(element('h3', '', t('editionsHeading')));
    if (!editions.length) {
      parent.append(element('p', 'section-note', t('noEditions')));
      return;
    }
    const list = element('ol', 'edition-list');
    for (const edition of editions) {
      const item = document.createElement('li');
      const title = element('strong', '', edition.title || edition.publishDate || edition.isbns[0] || '—');
      const parts = [];
      if (edition.publishDate) parts.push(edition.publishDate);
      if (edition.publishers.length) parts.push(edition.publishers.join(', '));
      if (edition.isbns.length) parts.push(`${t('isbnLabel')} ${edition.isbns[0]}`);
      item.append(title, element('span', 'edition-meta', parts.join(' · ')));
      list.append(item);
    }
    parent.append(list);
  }

  function renderDetail(detail) {
    detailEl.replaceChildren();
    const article = element('article', 'work-detail');
    const head = element('header', 'work-head');
    const text = element('div', 'work-heading');
    const title = element('h2', 'work-title', detail.title);
    title.classList.toggle('work-title--long', [...detail.title].length > 80);
    text.append(title, element('p', 'work-author', detail.authors.join(', ') || t('unknownAuthor')));
    const meta = [];
    if (detail.firstPublishYear) meta.push(t('firstPublished', { year: detail.firstPublishYear }));
    if (detail.editionCount) meta.push(t('editionCount', { count: detail.editionCount }));
    if (meta.length) text.append(element('p', 'book-meta', meta.join(' · ')));
    head.append(coverNode(detail, true), text);

    const actions = element('div', 'source-actions');
    const shelfButton = element('button', 'secondary', '');
    shelfButton.type = 'button';
    updateShelfButton(shelfButton, detail.key);
    shelfButton.addEventListener('click', () => toggleShelf(detail, shelfButton));
    actions.append(shelfButton);
    const openLibraryUrl = buildOpenLibraryWorkPageUrl(detail.olid);
    if (openLibraryUrl) actions.append(externalLink(openLibraryUrl, t('openLibraryPage')));
    const googleUrl = buildGoogleBooksPreviewUrl(detail);
    if (googleUrl) actions.append(externalLink(googleUrl, t('googlePreview')));

    const description = element('section', 'work-section');
    description.append(element('h3', '', t('descriptionHeading')));
    description.append(element('p', 'work-description', detail.description || t('noDescription')));

    const subjects = element('section', 'work-section');
    appendSubjects(subjects, detail.subjects);

    const editions = element('section', 'work-section');
    appendEditions(editions, (detail.editions ?? []).slice(0, 8));

    const reading = element('section', 'work-section reading-section');
    reading.append(element('h3', '', t('readOnline')));
    if (detail.archiveId) {
      const archiveUrl = buildInternetArchiveItemUrl(detail.archiveId);
      const embedUrl = buildInternetArchiveEmbedUrl(detail.archiveId);
      const links = element('p', 'source-actions');
      if (archiveUrl) links.append(externalLink(archiveUrl, t('archiveLink')));
      reading.append(links, element('p', 'section-note', t('readerHint')));
      if (embedUrl) {
        const frameWrap = element('div', 'reader-frame');
        const frame = document.createElement('iframe');
        frame.src = embedUrl;
        frame.title = `${t('readerLabel')} · ${detail.title}`;
        frame.loading = 'lazy';
        frame.allowFullscreen = true;
        frame.referrerPolicy = 'strict-origin-when-cross-origin';
        frameWrap.append(frame);
        reading.append(frameWrap);
      }
    } else {
      reading.append(element('p', 'empty empty--borrow', t('noBorrowable')));
    }

    const gutenberg = element('section', 'work-section gutenberg-section');
    gutenberg.append(element('h3', '', t('gutenbergHeading')));
    const gutenbergState = element('p', 'section-note', t('gutenbergChecking'));
    const gutenbergLinksEl = element('p', 'source-actions');
    gutenberg.append(gutenbergState, gutenbergLinksEl);

    article.append(head, actions, description, subjects, editions, reading, gutenberg);
    detailEl.append(article);
  }

  async function loadGutenberg(detail, token) {
    const section = detailEl.querySelector('.gutenberg-section');
    const state = section?.querySelector('.section-note');
    const links = section?.querySelector('.source-actions');
    if (!state || !links) return;
    const current = () => token === detailToken && activeDetailKey === detail.key;
    const searchUrl = buildGutenbergSearchUrl(detail.title, detail.authors);
    const searchLink = () => (searchUrl ? [externalLink(searchUrl, t('gutenbergSearch'))] : []);
    const show = formats => {
      links.replaceChildren();
      if (formats.text) links.append(externalLink(formats.text, t('gutenbergText')));
      if (formats.epub) links.append(externalLink(formats.epub, t('gutenbergEpub')));
      state.textContent = links.childElementCount ? '' : t('gutenbergNone');
    };
    const cacheKey = gutenbergCacheKey(detail.key);
    try {
      const cache = await cachePromise;
      const cached = await cache?.read(cacheKey);
      if (cached && typeof cached === 'object') {
        if (current()) show(sanitizeGutenbergLinks(cached));
        return;
      }
    } catch {}
    if (!current()) return;
    section.setAttribute('aria-busy', 'true');
    state.textContent = t('gutenbergChecking');
    links.replaceChildren();
    try {
      const url = buildGutendexSearchUrl(detail.title, detail.authors);
      if (!url) throw new HttpError(400);
      const payload = await withRetries(timeoutMs => fetchJson(url, { timeoutMs }), {
        onRetry: () => {
          if (!current()) return;
          state.textContent = t('gutenbergRetrying');
          links.replaceChildren(...searchLink());
        },
      });
      const formats = sanitizeGutenbergLinks(gutenbergLinks(selectGutenbergBook(payload, detail.title, detail.authors)));
      try {
        const cache = await cachePromise;
        await cache?.write(cacheKey, formats);
      } catch {}
      if (current()) show(formats);
    } catch {
      if (!current()) return;
      const retry = element('button', 'secondary', t('retry'));
      retry.type = 'button';
      retry.addEventListener('click', () => loadGutenberg(detail, token));
      state.textContent = t('gutenbergError');
      links.replaceChildren(...searchLink(), retry);
    } finally {
      if (current()) section.removeAttribute('aria-busy');
    }
  }

  async function openDetails(result) {
    const key = normalizeWorkKey(result.key);
    if (!key) return;
    const token = ++detailToken;
    activeDetailKey = key;
    detailEl.replaceChildren(emptyNote(t('detailLoading')));
    detailEl.closest('.detail-panel')?.scrollIntoView({ block: 'start' });
    let detail = null;
    try {
      const cache = await cachePromise;
      const cached = await cache?.read(workCacheKey(key));
      if (cached && typeof cached === 'object') detail = cached;
    } catch {}
    try {
      if (!detail) {
        const workUrl = buildOpenLibraryWorkUrl(key);
        const editionsUrl = buildOpenLibraryEditionsUrl(key, 20);
        const [workPayload, editionsPayload] = await Promise.all([
          openLibraryQueue(() => fetchJson(workUrl)),
          openLibraryQueue(() => fetchJson(editionsUrl)).catch(() => null),
        ]);
        if (token !== detailToken || activeDetailKey !== key) return;
        const editions = parseOpenLibraryEditions(editionsPayload);
        detail = parseWorkDetail(workPayload, result);
        detail.editions = editions;
        detail.archiveId = extractInternetArchiveId(workPayload, editions);
        try {
          const cache = await cachePromise;
          await cache?.write(workCacheKey(key), detail);
        } catch {}
      }
      if (token !== detailToken || activeDetailKey !== key) return;
      renderDetail(detail);
      loadGutenberg(detail, token);
    } catch {
      if (token === detailToken && activeDetailKey === key) {
        detailEl.replaceChildren(errorNotice(t('detailError'), () => openDetails(result)));
      }
    }
  }

  async function performSearch(query) {
    const normalized = normalizeBookQuery(query);
    if (!normalized) {
      clearResults();
      return;
    }
    const token = ++searchToken;
    report(t('searching'));
    const key = searchCacheKey(normalized);
    try {
      const cache = await cachePromise;
      const cached = await cache?.read(key);
      if (Array.isArray(cached)) {
        if (token === searchToken) renderResults(cached, true);
        return;
      }
    } catch {}
    let payload;
    try {
      const url = buildOpenLibrarySearchUrl(normalized);
      payload = await openLibraryQueue(() => fetchJson(url));
    } catch {
      if (token === searchToken) showSearchError(normalized);
      return;
    }
    const results = parseOpenLibraryDocs(payload);
    try {
      const cache = await cachePromise;
      await cache?.write(key, results);
    } catch {}
    if (token === searchToken) renderResults(results);
  }

  function showSearchError(query) {
    resultMap.clear();
    resultCountEl.textContent = '';
    report('');
    resultsEl.replaceChildren(errorNotice(t('searchError'), () => scheduleSearch(query)));
  }

  const scheduleSearch = createDebouncedThrottled(query => performSearch(query), {
    debounceMs: 350,
    minIntervalMs: 1100,
    onError: () => showSearchError(normalizeBookQuery(input.value)),
  });

  input.addEventListener('input', () => {
    input.removeAttribute('aria-invalid');
    const query = normalizeBookQuery(input.value);
    if (query.length < 2) {
      scheduleSearch.cancel();
      searchToken += 1;
      clearResults();
      return;
    }
    scheduleSearch(query);
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const query = normalizeBookQuery(input.value);
    if (!query) {
      scheduleSearch.cancel();
      searchToken += 1;
      clearResults();
      input.setAttribute('aria-invalid', 'true');
      report(t('emptyQuery'), true);
      input.focus();
      return;
    }
    input.removeAttribute('aria-invalid');
    scheduleSearch(query);
  });
  window.addEventListener('storage', event => {
    if (event.key !== BOOKS_SHELF_KEY) return;
    try {
      shelfBooks = readBookShelf(localStorage);
      shelfReadable = true;
      renderShelf();
    } catch {
      shelfReadable = false;
      shelfReport(t('shelfError'), true);
    }
  });

  clearResults();
  renderShelf();
  backfillShelfThumbs();
  detailEl.replaceChildren(emptyNote(t('detailEmpty')));
}

if (globalThis.document) {
  try {
    bootBooksPage();
  } finally {
    document.documentElement.removeAttribute('data-books-boot');
  }
}
