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
// tables, images, raw HTML (shown as escaped text) and `_italic_` (an
// underscore pair would mangle snake_case words like some_variable_name).

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

function safeHref(raw) {
  let url;
  try { url = new URL(raw); }
  catch { return null; }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) return null;
  return url.href;
}

// A trailing ) is part of the URL only when the URL contains an opening (.
function trimBareUrl(raw) {
  let end = raw.length;
  while (end > 0 && '.,;:!?'.includes(raw[end - 1])) end--;
  if (end > 0 && raw[end - 1] === ')' && !raw.slice(0, end).includes('(')) end--;
  return [raw.slice(0, end), raw.slice(end)];
}

const CODE_RE = /`([^`\n]+)`/;
const LINK_RE = /\[([^\]\n]*)\]\(([^)\s\n]+)\)/;
const BOLD_RE = /\*\*(\S(?:.+?\S)?)\*\*/;
const ITALIC_RE = /\*(\S(?:.+?\S)?)\*/;
const BARE_URL_RE = /https?:\/\/[^\s<>()]+/;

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

export function renderMarkdown(text) {
  return text.split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p>${block.split('\n').map((line) => renderInline(line)).join('<br>')}</p>`)
    .join('');
}
