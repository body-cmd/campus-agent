function node(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

function link(name, url) {
  const el = node('a', name + ' ↗');
  el.href = url;
  el.target = '_blank';
  el.rel = 'noopener noreferrer';
  return el;
}

export function renderLibrary(root, data, today) {
  const title = node('h2', '学习空间');
  title.id = 'gdut-library-title';
  const first = data.campuses[0];
  const sources = node('p', '');
  sources.append(link('常规开放时间', first.source_url), link('校区分布', data.location_url),
    link('自助空间说明', data.space_url), node('small', '核实 ' + first.verified));
  const grid = node('div', '');
  for (const campus of data.campuses) {
    const card = node('article', '');
    card.append(node('h3', campus.name + '校区图书馆'));
    if (today >= campus.next_review) {
      card.append(link('常规时间待复核', campus.source_url));
    } else {
      for (const h of campus.regular_hours) card.append(node('p', h.days + ' ' + h.start + '–' + h.end));
    }
    for (const space of campus.study_spaces) card.append(node('p', space));
    if (!campus.study_spaces.length) card.append(link('位置见馆方说明', data.location_url));
    if (campus.booking_url) card.append(link(campus.name + '预约（HTTP）', campus.booking_url));
    grid.append(card);
  }
  const archive = node('details', '');
  archive.append(node('summary', '2026 年寒暑假例外 · 已过期，仅供查阅'));
  for (const entry of first.exceptions) {
    const { period, start, end } = entry.date_range;
    const heading = node('h4', period + (start ? ' ' + start + ' 至 ' + end : '') + ' · ');
    heading.append(link(entry.published + ' ' + entry.source_desc, entry.source_url));
    archive.append(heading);
    const groups = new Map();
    for (const campus of data.campuses) {
      const match = campus.exceptions.find(e => e.date_range.period === period);
      if (!match) continue;
      if (!groups.has(match.hours)) groups.set(match.hours, []);
      groups.get(match.hours).push(campus.name);
    }
    for (const [hours, names] of groups) archive.append(node('p', names.join('、') + ' · ' + hours));
  }
  root.replaceChildren(title, sources,
    node('p', '以下为阅览区、自修室常规时间。节假日及寒暑假另行通知，2026 年旧安排不适用于 2027 年。'),
    grid, node('small', '空间位置据馆方假期通知整理，具体开放区域以当期公告为准。'), archive);
  root.hidden = false;
}

export async function mountGdutLibrary(root) {
  if (!root) return;
  try {
    const response = await fetch('/static/data/gdut-library.json');
    if (!response.ok) return;
    renderLibrary(root, await response.json(), new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' }));
  } catch {
    root.hidden = true;
  }
}
