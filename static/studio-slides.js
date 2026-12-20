import { pptx } from './studio-slides-export.js';

const styles = `
.ca-slides, .ca-slides * { box-sizing:border-box }
.ca-slides { font: 15px/1.5 system-ui,sans-serif; color:#211d18; min-width:0; container-type:inline-size }
.ca-slides .cs-row { display:flex; flex-wrap:wrap; align-items:center; gap:8px }
.ca-slides :is(button,input,textarea,select) {
  font:inherit; color:#211d18; background:#fffdf9; border:1px solid #b9aa95;
  padding:8px 12px; border-radius:12px; width:auto; min-width:0; margin:0
}
.ca-slides button { cursor:pointer; font-size:14px; font-weight:600; box-shadow:none }
.ca-slides button:hover:enabled { border-color:#a63224; background:#f5ebd8; color:#762218 }
.ca-slides button:disabled { opacity:.45; cursor:default }
.ca-slides button.cs-play { background:#a63224; color:white; border-color:transparent }
.ca-slides :focus-visible { outline:3px solid #a63224; outline-offset:1px }
.ca-slides label { display:grid; gap:4px; font-size:14px; font-weight:600; min-width:0 }
.ca-slides :is(textarea,input) { width:100%; font-weight:400; font-size:16px }
.ca-slides textarea { resize:vertical; min-height:6em }
.ca-slides .cs-grid { display:grid; grid-template-columns:minmax(145px,23%) minmax(0,1fr); gap:16px; margin:16px 0 }
.ca-slides .cs-list { display:flex; flex-direction:column; gap:6px; overflow:auto; max-height:55vh; padding:4px }
.ca-slides .cs-list button { display:flex; align-items:center; gap:10px; text-align:start; flex:none }
.ca-slides .cs-list span { white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
.ca-slides .cs-list small { color:#4b4238; font-variant-numeric:tabular-nums }
.ca-slides [aria-current=true] { background:#f6e4df; border-color:#a63224; color:#762218 }
.ca-slides .cs-fields { display:grid; gap:10px; margin-top:12px }
.ca-slides .cs-frame { container-type:inline-size; min-width:0; width:100% }
.ca-slides .cs-page {
  --ink:#f4fbff; --paper:#102645; --accent:#68e2ce;
  width:100%; aspect-ratio:16/9; border-radius:2cqw; overflow:auto; padding:6cqw 7cqw;
  color:var(--ink); background:radial-gradient(circle at 97% 3%,color-mix(in srgb,var(--accent) 26%,transparent) 0 13%,transparent 13.1% 17%,color-mix(in srgb,var(--accent) 12%,transparent) 17.1% 22%,transparent 22.1%), var(--paper);
  display:flex; flex-direction:column; gap:2cqw; overflow-wrap:anywhere; text-align:start
}
.ca-slides .cs-page[hidden] { display:none }
.ca-slides .cs-paper { --ink:#412538; --paper:#fff2df; --accent:#b63d27 }
.ca-slides .cs-mint { --ink:#133e3b; --paper:#dcf6eb; --accent:#087161 }
.ca-slides .cs-page small { display:flex; align-items:center; gap:1.4cqw; color:var(--accent); font:bold 2cqw system-ui }
.ca-slides .cs-page small::before { content:""; width:6cqw; height:.55cqw; background:currentColor }
.ca-slides .cs-copy { margin-block:auto; display:grid; gap:2.3cqw; white-space:pre-wrap; font:3.2cqw/1.42 system-ui,sans-serif }
.ca-slides .cs-heading { font-size:5.6cqw; line-height:1.12; font-weight:750; letter-spacing:-.03em }
.ca-slides .cs-cover .cs-heading { font-size:8cqw }
.ca-slides .cs-cover .cs-copy { text-align:center }
.ca-slides .cs-point { padding-inline-start:4cqw; position:relative }
.ca-slides .cs-point::before { content:""; position:absolute; inset-inline-start:0; top:.55em; width:1.1cqw; height:1.1cqw; background:var(--accent); border-radius:50% }
.ca-slides.cs-player {
  background:#211d18; color:white; margin:0; border:none; padding:12px;
  width:100%; max-width:none; height:100dvh; max-height:none; overflow:auto
}
.ca-slides.cs-player:is([open],main) { display:flex; flex-direction:column; justify-content:center; align-items:center; gap:12px }
.ca-slides.cs-player .cs-frame { width:min(100%,calc((100dvh - 96px)*16/9)) }
.ca-slides.cs-player .cs-row { justify-content:center }
@container (max-width:620px) {
  .ca-slides .cs-grid { grid-template-columns:minmax(0,1fr); gap:8px }
  .ca-slides .cs-list { flex-direction:row }
  .ca-slides .cs-list button { max-width:160px }
  .ca-slides button { padding:8px }
}
`;

const themes = ['night', 'paper', 'mint'];
const layouts = ['cover', 'text', 'points'];
const plain = value => typeof value === 'string' ? value : '';
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const number = index => String(index + 1).padStart(2, '0');

function restore(saved) {
  const slides = Array.isArray(saved?.slides) ? saved.slides
    .filter(item => item && typeof item === 'object' && !Array.isArray(item))
    .map(item => ({
      title: plain(item.title), body: plain(item.body),
      layout: layouts.includes(item.layout) ? item.layout : 'text',
    })) : [];
  if (!slides.length) slides.push({ title: '', body: '', layout: 'cover' });
  return {
    slides,
    theme: themes.includes(saved?.theme) ? saved.theme : 'night',
    active: Number.isInteger(saved?.active) && slides[saved.active] ? saved.active : 0,
  };
}

function page(slide, theme, index, hidden = false) {
  const body = slide.layout === 'points'
    ? slide.body.split(/\r?\n/).filter(line => line.trim())
      .map(line => `<div class="cs-point" dir="auto">${escape(line)}</div>`).join('')
    : escape(slide.body);
  return `<div class="cs-page cs-${theme} cs-${slide.layout}" ${hidden ? 'hidden' : ''}>
    <small>${number(index)}</small>
    <div class="cs-copy"><div class="cs-heading" dir="auto">${escape(slide.title)}</div><div dir="auto">${body}</div></div>
  </div>`;
}

// This function also runs in the downloaded HTML. Keep it self-contained.
function play(container, index) {
  const pages = container.querySelectorAll('.cs-page');
  const previous = container.querySelector('[data-action="prev"]');
  const next = container.querySelector('[data-action="next"]');
  function show(target) {
    pages[index].hidden = true;
    index = Math.max(0, Math.min(pages.length - 1, target));
    pages[index].hidden = false;
    previous.disabled = index === 0;
    next.disabled = index === pages.length - 1;
    if (previous.disabled || next.disabled) container.focus();
    container.querySelector('output').textContent = (index + 1) + ' / ' + pages.length;
  }
  previous.onclick = () => show(index - 1);
  next.onclick = () => show(index + 1);
  const exit = container.querySelector('[data-action="exit"]');
  if (exit) exit.onclick = () => container.close();
  container.onkeydown = event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const keys = { ArrowLeft: index - 1, PageUp: index - 1, ArrowRight: index + 1,
      PageDown: index + 1, Home: 0, End: pages.length - 1 };
    if (Object.hasOwn(keys, event.key)) {
      event.preventDefault();
      show(keys[event.key]);
    }
  };
  show(index);
  container.focus();
}

function button(action, label, attrs = '') {
  return `<button type="button" data-action="${action}" ${attrs}>${label}</button>`;
}

export function mountSlides(root, api) {
  const t = api.t ?? ((en, zh) => api.en ? en : zh);
  const deck = restore(api.load());
  const { slides } = deck;
  const untitled = t('Untitled', '未命名');
  const options = (values, labels) => values.map((value, i) =>
    `<option value="${value}">${labels[i]}</option>`).join('');
  root.innerHTML = `<style>${styles}</style>
    <div class="ca-slides">
      <div class="cs-row">
        ${button('add', t('+ Slide', '＋ 新建页'))}
        ${button('copy', t('Duplicate', '复制页'))}
        ${button('up', t('↑ Earlier', '↑ 前移'))}
        ${button('down', t('↓ Later', '↓ 后移'))}
        ${button('delete', t('Delete', '删除页'))}
      </div>
      <div class="cs-grid">
        <div class="cs-list"></div>
        <div>
          <div class="cs-frame"></div>
          <div class="cs-fields">
            <div class="cs-row">
              <label>${t('Deck theme', '整体主题')}<select name="theme">${options(themes, [t('Midnight','深海'), t('Apricot','杏色'), t('Mint','薄荷')])}</select></label>
              <label>${t('Slide layout', '本页布局')}<select name="layout">${options(layouts, [t('Cover','封面'), t('Text','正文'), t('Bullets','要点')])}</select></label>
            </div>
            <label>${t('Title', '标题')}<input name="title" dir="auto"></label>
            <label>${t('Body', '内容')}<textarea name="body" rows="4" dir="auto"></textarea></label>
          </div>
        </div>
      </div>
      <div class="cs-row">
        ${button('play', t('▶ Present from here', '▶ 从当前页放映'), 'class="cs-play"')}
        ${button('export', t('Download offline HTML', '下载离线 HTML'))}
        ${button('pptx', t('Download PowerPoint (.pptx)', '下载 PowerPoint (.pptx)'))}
      </div>
    </div>
    <dialog class="ca-slides cs-player" aria-label="${t('Slideshow','放映')}"></dialog>`;
  const editor = root.querySelector('.ca-slides');
  const find = selector => editor.querySelector(selector);
  const list = find('.cs-list');
  const dialog = root.querySelector('dialog');
  const current = () => slides[deck.active];
  const save = () => api.save({ ...deck, slides: slides.map(slide => ({ ...slide })) });

  function preview() {
    find('.cs-frame').innerHTML = page(current(), deck.theme, deck.active);
    find('textarea').placeholder = current().layout === 'points' ? t('One point per line', '每行一个要点') : '';
  }

  function render() {
    list.innerHTML = slides.map((slide, i) => button('select',
      `<small>${number(i)}</small><span dir="auto">${escape(slide.title || untitled)}</span>`,
      `data-index="${i}" aria-current="${i === deck.active}"`)).join('');
    find('[name="theme"]').value = deck.theme;
    for (const field of ['title', 'body', 'layout']) find(`[name="${field}"]`).value = current()[field];
    find('[data-action="up"]').disabled = !deck.active;
    find('[data-action="down"]').disabled = deck.active === slides.length - 1;
    find('[data-action="delete"]').disabled = slides.length === 1;
    preview();
  }

  editor.oninput = ({ target }) => {
    if (target.name === 'theme') deck.theme = target.value;
    else if (['title', 'body', 'layout'].includes(target.name)) current()[target.name] = target.value;
    else return;
    if (target.name === 'title') find('[aria-current=true] span').textContent = target.value || untitled;
    preview();
    save();
  };

  function player(start, offline) {
    return `<div class="cs-frame">${slides.map((slide, i) => page(slide, deck.theme, i, i !== start)).join('')}</div>
      <div class="cs-row">
        ${button('prev', t('← Back', '← 上一页'))}
        <output aria-live="polite"></output>
        ${button('next', t('Next →', '下一页 →'))}
        ${offline ? '' : button('exit', t('Exit', '退出'))}
      </div>`;
  }

  function download() {
    const html = `<!doctype html><html lang="${api.language ?? t('en','zh-CN')}"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>${escape(slides[0].title || untitled)}</title><style>body{margin:0}${styles}</style></head>
      <body><main class="ca-slides cs-player" tabindex="-1">${player(0, true)}</main>
      <script>(${play})(document.querySelector('main'),0)</script></body></html>`;
    api.download('campus-slides.html', html, 'text/html;charset=utf-8');
    api.notify(t('Offline slides exported', '已导出离线幻灯片'));
  }

  editor.onclick = event => {
    const control = event.target.closest('button');
    if (!control || control.disabled) return;
    const action = control.dataset.action;
    const i = deck.active;
    switch (action) {
      case 'play':
        dialog.innerHTML = player(i, false);
        dialog.showModal();
        play(dialog, i);
        return;
      case 'export': return download();
      case 'pptx':
        try {
          api.download('campus-slides.pptx', pptx(deck),
            'application/vnd.openxmlformats-officedocument.presentationml.presentation');
          api.notify(t('PowerPoint exported', '已导出 PowerPoint'));
        } catch {
          api.notify(t('PowerPoint export failed', 'PowerPoint 导出失败'));
        }
        return;
      case 'select': deck.active = Number(control.dataset.index); break;
      case 'add':
      case 'copy':
        slides.splice(i + 1, 0, action === 'copy' ? { ...current() } : { title: '', body: '', layout: 'text' });
        deck.active++;
        break;
      case 'delete':
        if (slides.length === 1) return;
        slides.splice(i, 1);
        deck.active = Math.min(i, slides.length - 1);
        break;
      case 'up':
      case 'down': {
        const to = i + (action === 'up' ? -1 : 1);
        if (!slides[to]) return;
        [slides[i], slides[to]] = [slides[to], slides[i]];
        deck.active = to;
        break;
      }
      default: return;
    }
    render();
    save();
    const selected = find('[aria-current=true]');
    selected.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (action === 'select') selected.focus();
    if (action === 'add') find('[name="title"]').focus();
  };
  render();
}
