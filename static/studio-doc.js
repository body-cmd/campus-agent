import { escapeHtml, renderMarkdown } from './markdown.js';
import { zip, xml } from './studio-zip.js';

export function docx(title, body) {
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument';
  const para = (line, size, bold) => {
    const parts = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
    const runs = parts.map(part => {
      const n = part.startsWith('**') && part.endsWith('**') && part.length > 4 ? 2
        : part.startsWith('*') && part.endsWith('*') && part.length > 2 ? 1 : 0;
      return '<w:r><w:rPr>' + (bold || n === 2 ? '<w:b/>' : '') + (n === 1 ? '<w:i/>' : '') +
        '<w:sz w:val="' + size + '"/></w:rPr><w:t xml:space="preserve">' +
        xml(n ? part.slice(n,-n) : part) + '</w:t></w:r>';
    }).join('');
    return '<w:p>' + runs + '</w:p>';
  };
  const paragraphs = body.split(/\r?\n/).map(line => {
    if (line.startsWith('# ')) return para(line.slice(2), 32, true);
    if (line.startsWith('## ')) return para(line.slice(3), 27, true);
    return para(line.replace(/^- /, '• '), 22, false);
  });
  if (title) paragraphs.unshift(para(title,40,true));
  return zip({
    '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    '_rels/.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'" Target="word/document.xml"/></Relationships>',
    'word/document.xml': '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+paragraphs.join('')+'<w:sectPr/></w:body></w:document>',
  });
}

export function documentHTML(title, text) {
  const heading = title ? '<h1>' + escapeHtml(title) + '</h1>' : '';
  return heading + text.split(/\r?\n/).map(line => {
    const part = /^(##?|-)\s+(.+)/.exec(line);
    if (!part) return line ? renderMarkdown(line) : '<br>';
    const tag = { '#':'h2', '##':'h3', '-':'li' }[part[1]];
    const html = '<'+tag+'>'+renderMarkdown(part[2]).slice(3,-4)+'</'+tag+'>';
    return tag === 'li' ? '<ul>'+html+'</ul>' : html;
  }).join('').replaceAll('</ul><ul>', '');
}

export function mountDoc(root, api) {
  const t = api.t ?? ((en, zh) => api.en ? en : zh);
  const saved = api.load();
  root.innerHTML = '<div class="doc-bar"><input maxlength="120" dir="auto"><small></small></div>'+
    '<div class="doc-tools"></div><div class="doc-pages"><textarea dir="auto"></textarea>'+
    '<article class="doc-preview" dir="auto"></article></div>';
  const field = root.querySelector('input');
  const area = root.querySelector('textarea');
  const count = root.querySelector('small');
  const tools = root.querySelector('.doc-tools');
  const preview = root.querySelector('article');
  field.placeholder = t('Document title','文档标题');
  area.placeholder = t('Start typing, or choose a template…','开始写作，或选择上方的模板…');
  field.setAttribute('aria-label',field.placeholder);
  area.setAttribute('aria-label',t('Document body','文档正文'));
  preview.setAttribute('aria-label',t('Preview','预览'));
  field.value = typeof saved?.title === 'string' ? saved.title : '';
  area.value = typeof saved?.text === 'string' ? saved.text : '';
  function render() {
    preview.innerHTML = documentHTML(field.value,area.value);
    count.textContent = [...area.value].length + t(' characters',' 字符');
  }
  function change() {
    render();
    api.save({title:field.value,text:area.value});
  }
  field.oninput = area.oninput = change;
  function button(label, action) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.onclick = action;
    tools.append(btn);
    return btn;
  }
  function append(text) {
    area.value += (area.value ? '\n\n' : '') + text;
    change();
    area.scrollTop = area.scrollHeight;
    preview.scrollTop = preview.scrollHeight;
  }
  for (const [label,left,right] of [[t('Heading','标题'),'# ',''],[t('Bold','粗体'),'**','**'],
    [t('Italic','斜体'),'*','*'],[t('List','列表'),'- ','']]) {
    button(label, () => {
      const start = area.selectionStart, end = area.selectionEnd;
      const from = right || start === 0 ? start : area.value.lastIndexOf('\n',start - 1) + 1;
      const raw = area.value.slice(from,end) || label;
      const inserted = right ? left+raw+right : raw.split('\n').map(s=>left+s).join('\n');
      area.setRangeText(inserted,from,end,'select');
      area.setSelectionRange(from+left.length,from+inserted.length-right.length);
      area.focus();
      change();
    });
  }
  button(t('Class notes','课堂笔记'),()=>append(t('# Topic\n\n## Key ideas\n- \n\n## Example\n\n## Questions','# 本节主题\n\n## 核心概念\n- \n\n## 例题\n\n## 待解问题')));
  button(t('Group meeting','小组会议'),()=>append(t('# Meeting\n\n## Decisions\n- \n\n## Action / Owner / Due date\n- ','# 会议记录\n\n## 决议\n- \n\n## 任务 / 负责人 / 截止日期\n- ')));
  const upload = document.createElement('input');
  upload.type='file';
  upload.hidden=true;
  upload.accept='.txt,.md';
  tools.append(upload);
  button(t('Append TXT / MD','追加 TXT / MD'),()=>upload.click());
  upload.onchange = async () => {
    const file = upload.files[0];
    if (!file) return;
    upload.value='';
    try {
      if (file.size > 250000 || !/\.(md|txt)$/i.test(file.name)) throw Error();
      append(await file.text());
    } catch { api.notify(t('Choose a TXT or MD file up to 250 KB.','请选择不超过 250 KB 的 TXT 或 MD 文件。')); }
  };
  const name = () => field.value.trim().replace(/[\\/:*?"<>|]/g,'_') || 'campus';
  button('Markdown',()=>api.download(name()+'.md',(field.value ? '# '+field.value+'\n\n' : '')+area.value,'text/markdown;charset=utf-8'));
  button('HTML',()=>api.download(name()+'.html','<!doctype html><meta charset="utf-8"><title>'+escapeHtml(name())+'</title><style>body{font:16px/1.65 system-ui;max-width:48rem;margin:4% auto;padding:1rem;overflow-wrap:anywhere}</style><article dir="auto">'+documentHTML(field.value,area.value)+'</article>','text/html;charset=utf-8'));
  button('DOCX',()=>api.download(name()+'.docx',docx(field.value,area.value),
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document')).className='primary';
  button(t('Print / PDF','打印 / PDF'),()=>window.print());
  render();
  return { append };
}
