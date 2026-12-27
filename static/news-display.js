/**
 * Search snippets can be cut off with "…" or even be a local file path.
 * Show complete titles as they are; hide local-file entries and replace cut-off titles with a short label naming the source site.
 * The data itself is untouched, only what the reader sees changes.
 */
export function newsForDisplay(items, chinese = true) {
  const shown = [];
  for (const item of items || []) {
    const title = String(item?.title || '').trim();
    let host = '';
    try {
      const url = new URL(item.url);
      if (!/^https?:$/.test(url.protocol)) continue;
      host = url.hostname.replace(/^www\d*\./, '');
    } catch { continue; }
    if (!title || /^(file|javascript|data):/i.test(title)) continue;
    const cut = /(…|\.\.\.)["”']?$/.test(title);
    const label = cut ? (chinese ? `站外报道（标题过长已省略）· 来源 ${host}` : `Report with a long title · ${host}`) : title;
    shown.push({ ...item, title, label });
  }
  return shown;
}

