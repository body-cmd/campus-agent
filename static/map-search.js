export const normalize = s => s.normalize('NFKC').toLowerCase().replace(/[\s·._—–-]+/gu, '');

export function directory(features) {
  const all = new Map(features.map(f => [f.id, f]));
  const linked = new Set();
  const rows = [];
  for (const {id, properties:p} of features) {
    if (p.kind !== 'building' || !p.searchable || !p.name) continue;
    const related = [...p.food_refs, ...p.shop_refs].map(key => {
      linked.add(key);
      return all.get(key).properties.name;
    });
    rows.push({id, ...p, related, entrances:p.entrance_ids.map(k => all.get(k).properties).filter(e => e.verified)});
  }
  for (const {id, properties:p, geometry} of features) {
    if (p.kind === 'place' && !linked.has(id) && p.name) {
      rows.push({...p, id, category:'店铺', label:geometry.coordinates, aliases:[], related:[], entrances:[]});
    }
  }
  return rows;
}

export function search(rows, input, category='全部') {
  const q = normalize(input);
  function rank(row) {
    const name = normalize(row.name);
    const aliases = row.aliases.map(normalize);
    if (!q || name === q) return 0;
    if (aliases.includes(q)) return 1;
    if (name.startsWith(q)) return 2;
    if (name.includes(q) || aliases.some(s => s.includes(q))) return 3;
    return row.related.some(s => normalize(s).includes(q)) ? 4 : Infinity;
  }
  return rows.filter(r => category === '全部' || category === r.category)
    .map(row => ({row, score:rank(row)})).filter(x => isFinite(x.score))
    .sort((a,b) => a.score-b.score || a.row.name.localeCompare(b.row.name,'zh')).map(x => x.row);
}
