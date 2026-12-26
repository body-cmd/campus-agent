// Inclusive period numbers, matching the timetable's HH:MM course fields.
export function periodTimes(periods, first, last = first) {
  if (!Number.isInteger(first) || !Number.isInteger(last) ||
      first < 1 || first > last || last > periods.length) return null;
  for (let n = first; n <= last; n++) {
    if (periods[n - 1]?.n !== n) return null;
  }
  return { start: periods[first - 1].start, end: periods[last - 1].end };
}

export async function mountGdutClassTimes(root) {
  if (!root) return;
  try {
    const response = await fetch('/static/data/gdut-class-times.json');
    if (!response.ok) return;
    const data = await response.json();
    const make = (tag, text) => {
      const node = document.createElement(tag);
      node.textContent = text;
      return node;
    };
    const title = make('h2', '作息时间');
    title.id = 'gdut-times-title';
    root.replaceChildren(title);
    for (const { name, periods } of data.variants) {
      if (data.variants.length > 1) root.append(make('h3', name));
      const grid = document.createElement('div');
      for (const session of new Set(periods.map(p => p.session))) {
        const list = document.createElement('dl');
        list.append(make('dt', session));
        for (const p of periods.filter(p => p.session === session)) {
          const { start, end } = periodTimes(periods, p.n);
          const row = make('dd', '第 ' + p.n + ' 节');
          row.append(make('span', start + '–' + end));
          list.append(row);
        }
        grid.append(list);
      }
      root.append(grid);
    }
    const source = make('a', '学校作息时间 ↗');
    source.href = data.source_url;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    root.append(source, make('small', ' · 核实 ' + data.verified + ' · ' + data.source_desc));
    root.hidden = false;
  } catch {
    root.hidden = true;
  }
}
