import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { commonsThumbUrl, commonsPageUrl, heroCopy, renderCampusHero, setSchoolBackground } from '../static/school-background.js';
import { chatCopy } from '../static/chat-copy.js';
import { timetableCopy } from '../static/timetable-copy.js';
import { formatDateInput, languages, normalizeTimeInput, parseDateInput } from '../static/i18n.js';

function fakeDoc() {
  const props = new Map();
  return {
    props,
    documentElement: {
      style: {
        setProperty(k, v) { props.set(k, v); },
        removeProperty(k) { props.delete(k); },
      },
    },
    createTextNode(text) { return { nodeType: 3, textContent: text }; },
    createElement(tag) {
      return { tagName: tag.toUpperCase(), textContent: '', href: '', target: '', rel: '' };
    },
  };
}

function fakeHeroElements() {
  const hero = { hidden: true };
  const img = {
    hidden: false,
    src: 'stale.jpg',
    alt: '',
    loading: '',
    decoding: '',
    fetchPriority: '',
    onerror: null,
    removeAttribute(name) { if (name === 'src') this.src = ''; },
  };
  const credit = {
    textContent: '',
    children: [],
    replaceChildren(...nodes) {
      this.children = nodes;
      this.textContent = nodes.map(n => n.textContent ?? '').join('');
    },
  };
  return { hero, img, credit };
}

test('hero renders 500px Wikimedia thumbnail and linked Commons attribution for photo school', () => {
  const doc = fakeDoc();
  const els = fakeHeroElements();
  const photo = {
    url: 'https://upload.wikimedia.org/wikipedia/commons/e/e7/Streetview_of_Tsinghua_University.jpg',
    author: 'HoweyYuan',
    license: 'CC BY-SA 4.0',
    page: 'https://commons.wikimedia.org/wiki/File:Streetview_of_Tsinghua_University.jpg',
  };
  const expectedThumb = 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e7/Streetview_of_Tsinghua_University.jpg/500px-Streetview_of_Tsinghua_University.jpg';

  const result = renderCampusHero({
    ...els,
    item: { id: 'tsinghua', name: '清华大学', english_name: 'Tsinghua University' },
    photo,
    language: 'en',
    doc,
  });

  assert.equal(result.mode, 'photo');
  assert.equal(els.hero.hidden, false);
  assert.equal(els.img.hidden, false);
  assert.equal(els.img.src, expectedThumb);
  assert.equal(els.img.loading, 'eager');
  assert.equal(els.img.decoding, 'async');
  assert.equal(els.img.fetchPriority, 'high');
  assert.equal(els.img.alt, 'Tsinghua University');
  assert.equal(doc.props.get('--school-photo'), `url("${expectedThumb}")`);

  const link = els.credit.children.find(n => n.tagName === 'A');
  assert.ok(link, 'attribution should include an anchor link');
  assert.equal(link.href, photo.page);
  assert.equal(link.target, '_blank');
  assert.equal(link.rel, 'noopener noreferrer');
  assert.equal(link.textContent, 'via Wikimedia Commons');
  assert.match(els.credit.textContent, /Photo: HoweyYuan, CC BY-SA 4\.0, via Wikimedia Commons/);

  // Thumbnail error falls back once to full-res URL, then to placeholder if that also fails.
  els.img.onerror();
  assert.equal(els.img.src, photo.url);
  assert.equal(doc.props.get('--school-photo'), `url("${photo.url}")`);
  els.img.onerror();
  assert.equal(els.img.hidden, true);
  assert.equal(doc.props.has('--school-photo'), false);
  assert.equal(els.credit.textContent, heroCopy.en.noVerifiedPhoto);
});

test('harvard hero and background use 500px Wikimedia thumbnail while other schools stay 1280px', async () => {
  const harvardPhoto = {
    url: 'https://upload.wikimedia.org/wikipedia/commons/a/af/Harvard_University_aerial_20250415.jpg',
    author: 'Nickknack00',
    license: 'CC BY-SA 4.0',
  };
  const expectedHarvard500 = 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/af/Harvard_University_aerial_20250415.jpg/500px-Harvard_University_aerial_20250415.jpg';

  const doc = fakeDoc();
  const els = fakeHeroElements();
  const result = renderCampusHero({
    ...els,
    item: { id: 'harvard', name: '哈佛大学', english_name: 'Harvard University' },
    photo: harvardPhoto,
    language: 'en',
    doc,
  });
  assert.equal(result.mode, 'photo');
  assert.equal(els.img.src, expectedHarvard500);
  assert.equal(doc.props.get('--school-photo'), `url("${expectedHarvard500}")`);
  assert.equal('srcset' in els.img, false);

  const mitPhoto = {
    url: 'https://upload.wikimedia.org/wikipedia/commons/0/05/MIT_Building_10_and_the_Great_Dome%2C_Cambridge_MA.jpg',
    author: 'Faolin42',
    license: 'CC BY 3.0',
  };
  const expectedMit1280 = 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/05/MIT_Building_10_and_the_Great_Dome%2C_Cambridge_MA.jpg/1280px-MIT_Building_10_and_the_Great_Dome%2C_Cambridge_MA.jpg';
  const mitDoc = fakeDoc();
  const mitEls = fakeHeroElements();
  renderCampusHero({
    ...mitEls,
    item: { id: 'mit', name: '麻省理工学院', english_name: 'MIT' },
    photo: mitPhoto,
    language: 'en',
    doc: mitDoc,
  });
  assert.equal(mitEls.img.src, expectedMit1280);
  assert.equal(mitDoc.props.get('--school-photo'), `url("${expectedMit1280}")`);

  const bodyProps = new Map();
  const bodyAttrs = new Map();
  const prevDoc = globalThis.document;
  globalThis.document = {
    body: {
      style: { setProperty: (k, v) => bodyProps.set(k, v), removeProperty: k => bodyProps.delete(k) },
      setAttribute: (k, v) => bodyAttrs.set(k, v),
      removeAttribute: k => bodyAttrs.delete(k),
    },
  };
  try {
    await setSchoolBackground('harvard', { harvard: harvardPhoto, mit: mitPhoto });
    assert.equal(bodyProps.get('--school-background-image'), `url("${expectedHarvard500}")`);
    await setSchoolBackground('mit', { harvard: harvardPhoto, mit: mitPhoto });
    assert.equal(bodyProps.get('--school-background-image'), `url("${expectedMit1280}")`);
  } finally {
    globalThis.document = prevDoc;
  }
});

test('commonsPageUrl derives Wikimedia Commons file page when photo.page is omitted', () => {
  const mitPhoto = {
    url: 'https://upload.wikimedia.org/wikipedia/commons/0/05/MIT_Building_10_and_the_Great_Dome%2C_Cambridge_MA.jpg',
    author: 'Faolin42',
    license: 'CC BY 3.0',
  };
  assert.equal(
    commonsPageUrl(mitPhoto),
    'https://commons.wikimedia.org/wiki/File:MIT_Building_10_and_the_Great_Dome%2C_Cambridge_MA.jpg',
  );
  assert.equal(
    commonsThumbUrl('https://upload.wikimedia.org/wikipedia/commons/thumb/a/af/X.jpg/1280px-X.jpg'),
    'https://upload.wikimedia.org/wikipedia/commons/thumb/a/af/X.jpg/1280px-X.jpg',
  );
  assert.equal(commonsThumbUrl('https://example.com/custom.jpg'), 'https://example.com/custom.jpg');
});

test('hero renders localized placeholder for no-photo school across all 7 languages', () => {
  for (const lang of Object.keys(languages)) {
    const doc = fakeDoc();
    doc.props.set('--school-photo', 'url("https://stale")');
    const els = fakeHeroElements();
    const res = renderCampusHero({
      ...els,
      item: { id: 'no-photo', name: '测试大学', english_name: 'Test University' },
      photo: null,
      language: lang,
      doc,
    });
    assert.equal(res.mode, 'placeholder', lang);
    assert.equal(els.hero.hidden, false, lang);
    assert.equal(els.img.hidden, true, lang);
    assert.equal(els.img.src, '', lang);
    assert.equal(doc.props.has('--school-photo'), false, lang);
    assert.equal(els.credit.textContent, heroCopy[lang].noVerifiedPhoto, lang);
    if (lang !== 'en') {
      assert.notEqual(els.credit.textContent, heroCopy.en.noVerifiedPhoto, `${lang} must not fall back to English`);
    }
  }
});

test('static/school-photos.js is intact and syntactically valid', async () => {
  const path = new URL('../static/school-photos.js', import.meta.url);
  execFileSync(process.execPath, ['--check', decodeURIComponent(path.pathname)]);
  const src = await readFile(path, 'utf8');
  assert.match(src, /via Wikimedia Commons/);
  assert.match(src, /role','img'/);
  assert.match(src, /aria-label/);
  assert.match(src, /loading=hero\?'eager':'lazy'/);
});

test('homepage campus photos copy and Studio nav labels are localized in all 7 languages', async () => {
  for (const lang of Object.keys(languages)) {
    assert.ok(chatCopy[lang]?.campusPhotos && chatCopy[lang].campusPhotos !== 'campusPhotos', lang);
    assert.ok(chatCopy[lang]?.photoPlaceholderLabel, lang);
    assert.ok(chatCopy[lang]?.noVerifiedPhoto, lang);
    if (lang !== 'zh-CN' && lang !== 'zh-TW') {
      assert.notEqual(chatCopy[lang].photoPlaceholderLabel, chatCopy['zh-CN'].photoPlaceholderLabel, lang);
      assert.notEqual(chatCopy[lang].noVerifiedPhoto, chatCopy['zh-CN'].noVerifiedPhoto, lang);
    }
  }
  const indexHtml = await readFile(new URL('../static/index.html', import.meta.url), 'utf8');
  const navDef = indexHtml.indexOf('const navWords =');
  const localizeFn = indexHtml.indexOf('function localizePage()');
  assert.ok(navDef > 0 && navDef < localizeFn, 'navWords must be hoisted out of localizePage()');
  assert.doesNotMatch(indexHtml, /\.campus-photos-home \.photo-placeholder/);

  for (const page of ['campus.html', 'learn.html', 'planner.html', 'life.html', 'studio.html']) {
    const html = await readFile(new URL(`../static/${page}`, import.meta.url), 'utf8');
    assert.match(html, /href="\/studio"[^>]*data-en="Studio">学习工坊<\/a>/, page);
  }
});

test('planner file/date/time localization helpers cover all 7 languages and round-trip', () => {
  for (const lang of Object.keys(languages)) {
    for (const key of ['datePlaceholder', 'timePlaceholder', 'chooseFile', 'noFileChosen']) {
      assert.ok(timetableCopy[lang]?.[key], `${lang}.${key}`);
    }
    const formatted = formatDateInput('2026-12-20', lang);
    assert.equal(parseDateInput(formatted, lang), '2026-12-20', `${lang} formatted=${formatted}`);
    assert.equal(parseDateInput('2026-12-20', lang), '2026-12-20', `${lang} ISO`);
    assert.equal(parseDateInput('2026-02-31', lang), null, `${lang} invalid date`);
    assert.equal(parseDateInput('', lang), '', `${lang} empty`);
  }
  assert.equal(formatDateInput('2026-12-20', 'fr'), '20/12/2026');
  assert.equal(formatDateInput('2026-12-20', 'es'), '20/12/2026');
  assert.equal(formatDateInput('2026-12-20', 'ko'), '2026.12.20');
  assert.equal(formatDateInput('2026-12-20', 'ja'), '2026年12月20日');
  assert.equal(formatDateInput('2026-12-20', 'zh-CN'), '2026年12月20日');
  assert.equal(normalizeTimeInput('9:05'), '09:05');
  assert.equal(normalizeTimeInput('14:30'), '14:30');
});
