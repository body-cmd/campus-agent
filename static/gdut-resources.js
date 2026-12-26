// Review deadlines follow the school's local calendar, independent of browser timezone.
export function resourceRows(resources, today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })) {
  return resources.filter(r => ['verified', 'link-only', 'stale'].includes(r.status)).map(r => {
    const overdue = today >= r.next_review;
    const historical = r.status === 'stale';
    const showDetails = r.status === 'verified' && !overdue;
    const label = historical ? '已过期' : overdue ? '待复核' : showDetails ? '已核实' : '仅入口';
    const details = historical || showDetails ? [r.notes] : [];
    if (showDetails) {
      for (const h of r.hours ?? []) {
        details.push(h.campuses.join('、') + ' · ' + h.days + ' ' + h.start + '–' + h.end);
      }
    }
    return { ...r, label, details, archive: historical || overdue };
  }).sort((a, b) => Number(a.archive) - Number(b.archive));
}

export async function mountGdutResources(root) {
  if (!root) return;
  try {
    const response = await fetch('/static/data/gdut-resources.json');
    if (!response.ok) return;
    // The calendar and library panels already link to these official sources.
    const covered = new Set(['calendar-2026', 'library-hours', 'summer', 'winter', 'study']);
    const rows = resourceRows(await response.json()).filter(r => !covered.has(r.id));
    const element = (tag, text) => {
      const node = document.createElement(tag);
      node.textContent = text;
      return node;
    };
    const title = element('h2', '校园常用');
    title.id = 'gdut-resources-title';
    const list = document.createElement('div');
    for (const r of rows) {
      const item = document.createElement('article');
      const link = element('a', r.name + ' ↗');
      link.href = r.official_url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      item.append(link, element('small', r.label));
      for (const line of r.details) item.append(element('p', line));
      item.append(element('footer', '核实 ' + r.verified + ' · 下次复核 ' + r.next_review));
      list.append(item);
    }
    root.replaceChildren(title, list);
    root.hidden = !rows.length;
  } catch {
    root.hidden = true;
  }
}
