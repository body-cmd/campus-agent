import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { mountSlides } from '../static/studio-slides.js';
import { pptx } from '../static/studio-slides-export.js';

// Read the uncompressed local records written by studio-zip.
function parts(bytes) {
  const data = Buffer.from(bytes);
  const files = new Map();
  let at = 0;
  while (data.readUInt32LE(at) === 0x04034b50) {
    assert.equal(data.readUInt16LE(at + 8), 0);
    const nameEnd = at + 30 + data.readUInt16LE(at + 26);
    const start = nameEnd + data.readUInt16LE(at + 28);
    const end = start + data.readUInt32LE(at + 18);
    files.set(data.toString('utf8', at + 30, nameEnd), data.toString('utf8', start, end));
    at = end;
  }
  assert.equal(data.readUInt32LE(at), 0x02014b50);
  assert.equal(data.readUInt16LE(data.length - 12), files.size);
  return files;
}

test('PowerPoint button downloads the full edited deck with native text and bullets', () => {
  const app = setup();
  assert.match(app.root.innerHTML, /data-action="pptx"/);
  app.input('title', '東京 & <A>\u0001');
  app.input('theme', 'mint');
  app.click('add');
  app.input('layout', 'points');
  app.input('body', 'One\r\n  \nمرحبا');
  app.click('pptx');
  const [name, bytes, mime] = app.file;
  assert.equal(name, 'campus-slides.pptx');
  assert.equal(mime, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
  assert.ok(bytes instanceof Uint8Array);
  assert.match(app.message, /exported/);
  const files = parts(bytes);
  const first = files.get('ppt/slides/slide1.xml');
  assert.match(first, /<a:t>東京 &amp; &lt;A&gt;<\/a:t>/);
  assert.match(first, /algn="ctr"/);
  assert.match(first, /DCF6EB/);
  const second = files.get('ppt/slides/slide2.xml');
  assert.equal(second.match(/<a:buChar/g).length, 2);
  assert.match(second, /مرحبا/);
  assert.equal(app.deck.active, 1);
});

test('PPTX declares all XML parts and resolves internal relationships', () => {
  const files = parts(pptx({ theme: 'paper', slides: [
    { title: 'Text', layout: 'text', body: 'A\n\nB' },
  ] }));
  assert.match(files.get('_rels/.rels'), /Target="ppt\/presentation.xml"/);
  assert.match(files.get('ppt/presentation.xml'), /<p:sldId id="256" r:id="rId2"/);
  assert.match(files.get('ppt/_rels/presentation.xml.rels'), /Id="rId2"[^>]+Target="slides\/slide1.xml"/);
  assert.match(files.get('ppt/slides/slide1.xml'), /<a:t>A<\/a:t>[\s\S]*<a:t><\/a:t>[\s\S]*<a:t>B<\/a:t>/);
  assert.match(files.get('ppt/theme/theme1.xml'), /FFF2DF/);
  for (const [path, content] of files) {
    if (path.endsWith('.rels')) {
      const base = 'https://package.test/' + path.replace(/_rels\/[^/]*$/, '');
      for (const [, target] of content.matchAll(/Target="([^"]+)"/g)) {
        assert.ok(files.has(new URL(target, base).pathname.slice(1)), path + ' -> ' + target);
      }
    } else if (path !== '[Content_Types].xml') {
      assert.ok(files.get('[Content_Types].xml').includes('PartName="/' + path + '"'), path);
    }
  }
});

function element() {
  const children = new Map();
  return {
    focus() {}, scrollIntoView() {},
    showModal() { this.open = true; },
    close() { this.open = false; },
    querySelector(selector) {
      if (!children.has(selector)) children.set(selector, element());
      return children.get(selector);
    },
    querySelectorAll() {
      return this.pages ??= Array.from(this.innerHTML.matchAll(/class="cs-page /g), () => ({ hidden: true }));
    },
  };
}

function setup(saved = null, en = true) {
  const root = element();
  const result = { root };
  mountSlides(root, {
    en, load: () => saved, save: deck => { result.deck = deck; },
    download: (...args) => { result.file = args; },
    notify: message => { result.message = message; },
  });
  const editor = root.querySelector('.ca-slides');
  result.find = selector => editor.querySelector(selector);
  result.input = (name, value) => editor.oninput({ target: { name, value } });
  result.click = (action, index) => editor.onclick({
    target: { closest: () => ({ dataset: { action, index } }) },
  });
  return result;
}

test('duplicate, reorder, edit independently and preserve at least one slide', () => {
  const app = setup();
  app.input('title', 'Opening');
  app.click('copy');
  const snapshot = app.deck;
  app.input('title', 'Closing');
  app.click('up');
  assert.deepEqual(app.deck.slides.map(s => s.title), ['Closing', 'Opening']);
  assert.equal(app.deck.active, 0);
  assert.equal(snapshot.slides[1].title, 'Opening');
  app.click('down');
  app.click('select', '0');
  app.click('add');
  assert.equal(app.deck.active, 1);
  assert.equal(app.deck.slides[1].title, '');
  app.click('delete');
  app.click('delete');
  app.click('delete');
  assert.equal(app.deck.slides.length, 1);
  assert.equal(app.deck.active, 0);
  assert.equal(app.find('[data-action="delete"]').disabled, true);
});

test('restores current slide, theme and bullet layout with multilingual content', () => {
  const app = setup();
  app.click('add');
  app.input('theme', 'mint');
  app.input('layout', 'points');
  app.input('body', '東京\n\nمرحبا');
  const restored = setup(app.deck, false);
  assert.match(restored.root.innerHTML, /放映/);
  assert.equal(restored.find('[name="body"]').value, '東京\n\nمرحبا');
  const preview = restored.find('.cs-frame').innerHTML;
  assert.match(preview, /cs-mint cs-points/);
  assert.equal(preview.match(/class="cs-point"/g).length, 2);
});

test('invalid saved fields fall back to safe defaults', () => {
  const app = setup({ slides: [null, { title: 42, layout: '<img>' }], active: 9, theme: 'invalid' });
  app.input('body', 'ok');
  assert.deepEqual(app.deck, {
    active: 0, theme: 'night', slides: [{ title: '', layout: 'text', body: 'ok' }],
  });
});

test('present from selection, navigate by key and button, exit without changing selection', () => {
  const app = setup();
  app.click('add');
  app.click('play');
  const dialog = app.root.querySelector('dialog');
  assert.equal(dialog.open, true);
  assert.equal(dialog.querySelector('output').textContent, '2 / 2');
  dialog.onkeydown({ key: 'ArrowLeft', preventDefault() {} });
  assert.equal(dialog.querySelector('[data-action="prev"]').disabled, true);
  dialog.querySelector('[data-action="exit"]').onclick();
  assert.equal(dialog.open, false);
  assert.equal(app.deck.active, 1);
});

test('standalone HTML escapes user text and runs its embedded navigation offline', () => {
  const app = setup();
  app.input('title', '</title><script>bad()</script>');
  app.input('body', 'A & B <img src=x>');
  app.click('add');
  app.click('export');
  const [name, html, mime] = app.file;
  assert.match(name, /\.html$/);
  assert.match(mime, /text\/html/);
  assert.match(app.message, /exported/);
  assert.match(html, /A &amp; B &lt;img src=x&gt;/);
  assert.doesNotMatch(html, /<script>bad|<script src|<link |<img /);
  const document = element();
  const main = document.querySelector('main');
  main.innerHTML = html;
  runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], { document });
  assert.deepEqual(main.pages.map(p => p.hidden), [false, true]);
  main.querySelector('[data-action="next"]').onclick();
  assert.deepEqual(main.pages.map(p => p.hidden), [true, false]);
  main.onkeydown({ key: 'Home', preventDefault() {} });
  assert.equal(main.querySelector('output').textContent, '1 / 2');
});
