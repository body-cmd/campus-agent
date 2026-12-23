// Pure frontend "附近吃什么 v1" section for GDUT University Town Campus (Day 62).
// Backed strictly by static/data/gdut-food.json (OpenStreetMap Overpass, ODbL).
// Zero backend API requests, zero scraping, zero ratings/rankings/prices, zero user GPS.

export const GDUT_FOOD_DATA_URL = '/static/data/gdut-food.json';
export const INITIAL_VISIBLE_COUNT = 6;
export const FORBIDDEN_FIELDS = Object.freeze(['rating', 'ratings', 'score', 'rank', 'ranking', 'stars', 'price']);

export function sortByDistanceAsc(items) {
  if (!Array.isArray(items)) return [];
  return [...items].sort((a, b) => {
    const byDist = (Number(a?.distance_m) || 0) - (Number(b?.distance_m) || 0);
    if (byDist !== 0) return byDist;
    return String(a?.name || '').localeCompare(String(b?.name || ''));
  });
}

export function hasForbiddenFields(item) {
  if (!item || typeof item !== 'object') return false;
  return FORBIDDEN_FIELDS.some(key => Object.prototype.hasOwnProperty.call(item, key));
}

export function formatDistanceLabel(item) {
  const dist = Number(item?.distance_m);
  const mins = Number(item?.walk_minutes);
  const parts = [];
  if (Number.isFinite(dist) && dist >= 0) parts.push(`直线约 ${Math.round(dist)} 米`);
  if (Number.isFinite(mins) && mins >= 0) parts.push(`步行约 ${Math.round(mins)} 分钟`);
  return parts.join(' · ');
}

function safeHttps(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? parsed.href : null;
  } catch {
    return null;
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export async function mountGdutFoodCard(container, options = {}) {
  if (!container) return null;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  let data = options.data ?? null;
  if (!data && typeof fetchImpl === 'function') {
    try {
      const res = await fetchImpl(GDUT_FOOD_DATA_URL);
      if (!res?.ok) return null;
      data = await res.json();
    } catch {
      return null;
    }
  }
  if (!data || !Array.isArray(data.items) || !data.items.length) return null;

  const sorted = sortByDistanceAsc(data.items);
  let showAll = false;

  const head = el('div', 'gf-head');
  const titleWrap = el('div', 'gf-title-wrap');
  const title = el('h3', 'gf-title', '广工大学城 · 附近吃什么');
  const meta = el(
    'p',
    'gf-meta',
    `${data.distance_method || ''} · 来源：${data.source} (${data.license}) · 核实于 ${data.checked} · 无评分无排名`,
  );
  titleWrap.append(title, meta);

  const actions = el('div', 'gf-head-actions');
  const moreBtn = el('button', 'gf-more-btn', `展开全部 ${sorted.length} 家`);
  moreBtn.type = 'button';
  moreBtn.id = 'gdut-food-more';
  const hubLink = el('a', 'gf-hub-link', '校情页签筒 ↗');
  hubLink.href = '/campus/gdut#hub-food-card';
  actions.append(moreBtn, hubLink);
  head.append(titleWrap, actions);

  const list = el('ul', 'gf-grid');
  list.setAttribute('role', 'list');

  function render() {
    const visible = showAll ? sorted : sorted.slice(0, INITIAL_VISIBLE_COUNT);
    moreBtn.textContent = showAll ? '收起为前 6 家' : `展开全部 ${sorted.length} 家`;
    moreBtn.setAttribute('aria-expanded', showAll ? 'true' : 'false');

    const nodes = visible.map((item) => {
      const li = el('li', 'gf-item');
      const top = el('div', 'gf-item-top');
      top.append(
        el('strong', 'gf-name', item.name),
        el('span', 'gf-cat', item.category_label || item.category),
      );
      const dist = el('p', 'gf-dist', formatDistanceLabel(item));
      const links = el('div', 'gf-links');
      for (const link of item.links || []) {
        const href = safeHttps(link.url);
        if (!href) continue;
        const a = el('a', 'gf-link', `${link.label} ↗`);
        a.href = href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        links.append(a);
      }
      const osmHref = safeHttps(item.osm_url);
      if (osmHref) {
        const a = el('a', 'gf-link gf-osm', 'OSM ↗');
        a.href = osmHref;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        links.append(a);
      }
      li.append(top, dist, links);
      return li;
    });
    list.replaceChildren(...nodes);
  }

  moreBtn.addEventListener('click', () => {
    showAll = !showAll;
    render();
  });

  render();
  container.replaceChildren(head, list);
  container.hidden = false;
  return data;
}
