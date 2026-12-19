// Minimal safe markdown renderer for assistant replies.
//
// The model returns markdown (**bold**, [text](url) links, bare URLs), but
// the chat UI used to show it literally. This module turns that markdown
// into HTML. Model output is untrusted, so every literal character is
// HTML-escaped first and only the tags this module generates ever reach
// the page; nothing from the input is inserted via innerHTML unescaped.
//
// Supported on purpose: paragraphs, single line breaks, `inline code`,
// **bold**, *italic*, [text](url) links and bare https:// URLs (opened in
// a new tab). Deliberately NOT supported: headings, lists, blockquotes,
// images, raw HTML (shown as escaped text) and `_italic_` (an
// underscore pair would mangle snake_case words like some_variable_name).

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

// A href is accepted only when it is a plain-ASCII http(s) URL: no whitespace,
// control or CJK/full-width characters (those mean the model glued prose onto
// the URL), no trailing punctuation, and balanced parentheses.
const ASCII_URL_RE = /^[\x21-\x7e]+$/;
const TRAILING_PUNCT = '.,;:!?\'"*';

function balancedParens(text) {
  let depth = 0;
  for (const ch of text) {
    if (ch === '(') depth++;
    else if (ch === ')' && --depth < 0) return false;
  }
  return depth === 0;
}

function safeHref(raw) {
  if (!ASCII_URL_RE.test(raw) || !balancedParens(raw) || TRAILING_PUNCT.includes(raw[raw.length - 1])) return null;
  let url;
  try { url = new URL(raw); }
  catch { return null; }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) return null;
  return url.href;
}

// Trailing punctuation and an unmatched ) are not part of a bare URL.
function trimBareUrl(raw) {
  let end = raw.length;
  for (;;) {
    if (end > 0 && TRAILING_PUNCT.includes(raw[end - 1])) end--;
    else if (end > 0 && raw[end - 1] === ')' && !balancedParens(raw.slice(0, end))) end--;
    else break;
  }
  return [raw.slice(0, end), raw.slice(end)];
}

const CODE_RE = /`([^`\n]+)`/;
const LINK_RE = /\[([^\]\n]*)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/;
const BOLD_RE = /\*\*(\S(?:.+?\S)?)\*\*/;
const ITALIC_RE = /\*(\S(?:.+?\S)?)\*/;
// ASCII only: CJK text and full-width punctuation right after a URL end the URL.
const BARE_URL_RE = /https?:\/\/(?:(?![<>\"'`\[\]])[\x21-\x7e])+/;

function earliestInline(text) {
  let best = null;
  for (const [kind, pattern] of [
    ['code', CODE_RE], ['link', LINK_RE], ['bold', BOLD_RE], ['italic', ITALIC_RE], ['url', BARE_URL_RE],
  ]) {
    const match = pattern.exec(text);
    if (match && (best === null || match.index < best.match.index)) best = { kind, match };
  }
  return best;
}

function renderInline(text) {
  let out = '';
  let rest = text;
  while (rest) {
    const found = earliestInline(rest);
    if (!found) { out += escapeHtml(rest); break; }
    const { kind, match } = found;
    out += escapeHtml(rest.slice(0, match.index));
    if (kind === 'code') {
      out += `<code>${escapeHtml(match[1])}</code>`;
      rest = rest.slice(match.index + match[0].length);
    } else if (kind === 'bold') {
      out += `<strong>${renderInline(match[1])}</strong>`;
      rest = rest.slice(match.index + match[0].length);
    } else if (kind === 'italic') {
      out += `<em>${renderInline(match[1])}</em>`;
      rest = rest.slice(match.index + match[0].length);
    } else if (kind === 'link') {
      const href = safeHref(match[2]);
      if (href === null) out += escapeHtml(match[0]);
      else out += `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(match[1])}</a>`;
      rest = rest.slice(match.index + match[0].length);
    } else {
      const [url, tail] = trimBareUrl(match[0]);
      const href = safeHref(url);
      if (href === null) out += escapeHtml(match[0]);
      else out += `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(url)}</a>${escapeHtml(tail)}`;
      rest = rest.slice(match.index + match[0].length);
    }
  }
  return out;
}

function cells(line) {
  return line.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replaceAll('\\|', '|'));
}

function row(values, tag) {
  return `<tr>${values.map((value) => `<${tag}>${renderInline(value)}</${tag}>`).join('')}</tr>`;
}

function renderBlock(block) {
  const lines = block.split('\n');
  const parts = [];
  const paragraph = [];
  function flush() {
    if (paragraph.length) parts.push(`<p>${paragraph.map(renderInline).join('<br>')}</p>`);
    paragraph.length = 0;
  }
  let index = 0;
  while (index < lines.length) {
    const header = cells(lines[index]);
    const divider = cells(lines[index + 1] || '');
    if (header.length < 2 || header.length !== divider.length || !divider.every((cell) => /^:?-{3,}:?$/.test(cell))) {
      paragraph.push(lines[index++]);
      continue;
    }
    flush();
    parts.push(`<div class="table-scroll"><table><thead>${row(header, 'th')}</thead><tbody>`);
    index += 2;
    while (index < lines.length) {
      const values = cells(lines[index]);
      if (values.length !== header.length) break;
      parts.push(row(values, 'td'));
      index++;
    }
    parts.push('</tbody></table></div>');
  }
  flush();
  return parts.join('');
}

export function renderMarkdown(text) {
  return text.replaceAll('\r\n', '\n').split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map(renderBlock)
    .join('');
}
