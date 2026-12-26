/* Day 37 "今日吃什么 · 校园签筒" (FoodLot) — pure client-side bamboo fortune tube on /campus/{id}.
 * Draws ONLY from verified OSM venues (nearby JSON or pilot API) and/or user-saved localStorage spots.
 * Never fabricates places, ratings, prices, or rankings; never reveals the result before drawing.
 */
export const CUSTOM_FOOD_PREFIX = 'campus-agent:food-custom:v1:';
export const MAX_CUSTOM_SPOTS = 30;
export const LOT_FILTERS = ['all', 'canteen', 'off_campus', 'cafe', 'custom'];

const LABELS = {
  zh: {
    title: '今日吃什么 · 校园签筒',
    note: '仅从已核实 OSM 地点或本地自存食堂中随机抽签；抽中前不透露结果，无评分无排名。',
    all: '全部',
    canteen: '食堂',
    off_campus: '校外',
    cafe: '咖啡甜品',
    custom: '自存',
    draw: '摇一签',
    redraw: '再摇一签',
    ready: '签筒已备好 · 共 {n} 个真实候选，点击后揭晓',
    empty: '该校暂无已核实地点（未核实），请先在下方添加自存食堂再抽签。',
    emptyFilter: '当前筛选下暂无候选地点，可切换分类或添加自存食堂。',
    sourceOsm: 'OSM 已核实',
    sourceCustom: '自存食堂',
    walkPrefix: '步行约 ',
    walkSuffix: ' 分钟',
    addPlaceholder: '输入常去的食堂或小店（仅存本地）',
    addBtn: '加入签筒',
    customHeading: '我的自存食堂（仅存于本机浏览器，不上传服务端）',
    removeLabel: '移除',
    osmLabel: 'OSM',
    dianping: '大众点评',
    meituan: '美团',
    xiaohongshu: '小红书',
    amap: '高德',
    google_maps: 'Google Maps',
  },
  en: {
    title: 'Today’s Meal · Campus Fortune Tube',
    note: 'Draws strictly from verified OSM venues or your local saved spots. Hidden until drawn — no ratings or rankings.',
    all: 'All',
    canteen: 'Canteens',
    off_campus: 'Off-campus',
    cafe: 'Coffee & sweets',
    custom: 'Saved',
    draw: 'Shake a slip',
    redraw: 'Shake again',
    ready: 'Tube ready · {n} real candidates (hidden until drawn)',
    empty: 'No verified venues yet (unverified). Add a local spot below to draw.',
    emptyFilter: 'No candidates in this filter yet. Switch filter or add a spot.',
    sourceOsm: 'OSM verified',
    sourceCustom: 'Saved locally',
    walkPrefix: '~',
    walkSuffix: ' min walk',
    addPlaceholder: 'Add a canteen or spot (local only)',
    addBtn: 'Add to tube',
    customHeading: 'My saved spots (browser localStorage only, never uploaded)',
    removeLabel: 'Remove',
    osmLabel: 'OSM',
    dianping: 'Dianping',
    meituan: 'Meituan',
    xiaohongshu: 'Xiaohongshu',
    amap: 'Amap',
    google_maps: 'Google Maps',
  },
};

function copyFor(language) {
  return String(language || 'zh-CN').startsWith('zh') ? LABELS.zh : LABELS.en;
}

function storageKey(schoolId) {
  return CUSTOM_FOOD_PREFIX + String(schoolId || '').replace(/[^a-z0-9_-]/gi, '');
}

export function readCustomSpots(storage, schoolId) {
  if (!storage || !schoolId) return [];
  try {
    const raw = storage.getItem(storageKey(schoolId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(item => String(item || '').trim())
      .filter(Boolean)
      .slice(0, MAX_CUSTOM_SPOTS);
  } catch {
    return [];
  }
}

function writeCustomSpots(storage, schoolId, spots) {
  if (!storage || !schoolId) return;
  try {
    storage.setItem(storageKey(schoolId), JSON.stringify(spots.slice(0, MAX_CUSTOM_SPOTS)));
  } catch {
    // Ignore storage quota errors
  }
}

export function addCustomSpot(storage, schoolId, rawName) {
  const name = String(rawName || '').trim().slice(0, 40);
  const current = readCustomSpots(storage, schoolId);
  if (!name) return { spots: current, added: false };
  if (current.some(x => x.toLowerCase() === name.toLowerCase())) {
    return { spots: current, added: false };
  }
  const next = [...current, name].slice(0, MAX_CUSTOM_SPOTS);
  writeCustomSpots(storage, schoolId, next);
  return { spots: next, added: next.length > current.length };
}

export function removeCustomSpot(storage, schoolId, name) {
  const current = readCustomSpots(storage, schoolId);
  const next = current.filter(x => x !== name);
  writeCustomSpots(storage, schoolId, next);
  return next;
}

export function buildCustomLinks(name, schoolName = '', cityName = '') {
  const qName = encodeURIComponent(name);
  const qCity = encodeURIComponent(cityName || '');
  const qXhs = encodeURIComponent(`${schoolName} ${name}`.trim());
  return [
    { id: 'dianping', label: '大众点评', url: `https://m.dianping.com/shoplist/0/search?keyword=${qName}` },
    { id: 'meituan', label: '美团', url: `https://www.meituan.com/s/${qName}/` },
    { id: 'xiaohongshu', label: '小红书', url: `https://www.xiaohongshu.com/search_result?keyword=${qXhs}` },
    { id: 'amap', label: '高德', url: `https://uri.amap.com/search?keyword=${qName}&city=${qCity}&src=campus-agent` },
  ];
}

export function buildLotPool(foodData, customSpots = [], filter = 'all', schoolName = '', cityName = '') {
  const pool = [];
  if (foodData?.verified && foodData.categories) {
    for (const cat of ['canteen', 'off_campus', 'cafe']) {
      if (filter !== 'all' && filter !== cat) continue;
      for (const item of foodData.categories[cat] || []) {
        pool.push({
          key: `osm:${item.osm_url}`,
          name: item.name,
          category: cat,
          sourceType: 'osm',
          distance_m: item.distance_m,
          walk_minutes: item.walk_minutes,
          osm_url: item.osm_url,
          checked: item.checked,
          links: item.links || [],
        });
      }
    }
  }
  if (filter === 'custom' || (filter === 'all' && !foodData?.nearby)) {
    for (const name of customSpots || []) {
      pool.push({
        key: `custom:${name}`,
        name,
        category: 'custom',
        sourceType: 'custom',
        distance_m: null,
        walk_minutes: null,
        osm_url: null,
        checked: null,
        links: buildCustomLinks(name, schoolName, cityName),
      });
    }
  }
  return pool;
}

export function drawLot(pool, prevKey = null, rng = Math.random) {
  if (!Array.isArray(pool) || !pool.length) return null;
  if (pool.length === 1) return pool[0];
  const candidates = prevKey ? pool.filter(item => item.key !== prevKey) : pool;
  const target = candidates.length ? candidates : pool;
  const idx = Math.floor(rng() * target.length) % target.length;
  return target[idx];
}

function safeHttps(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? parsed.href : null;
  } catch {
    return null;
  }
}

function tubeSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('width', '56');
  svg.setAttribute('height', '56');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('fl-tube-svg');
  for (const d of [
    'M22 24h20l-2 30a4 4 0 0 1-4 4h-8a4 4 0 0 1-4-4l-2-30Z',
    'M20 24c0-3 24-3 24 0',
    'M22 36h20',
    'M27 22l-3-12',
    'M32 21V6',
    'M37 22l4-11',
  ]) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

function makeEl(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function extLink(url, label, className) {
  const a = makeEl('a', className, label);
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}

export function mountFoodLot(container, schoolId, foodData, schoolName = '', cityName = '', language = 'zh-CN') {
  if (!container || !schoolId) return;
  const copy = copyFor(language);
  const storage = globalThis.localStorage;
  let filter = 'all';
  let drawn = null;
  let prevKey = null;

  container.hidden = false;
  container.classList.add('food-lot');

  const head = makeEl('header', 'fl-head');
  const titleWrap = makeEl('div', 'fl-title-wrap');
  const h2 = makeEl('h2', 'fl-title', copy.title);
  h2.id = 'hub-lot-heading';
  titleWrap.append(h2, makeEl('p', 'fl-note', copy.note));
  head.append(titleWrap);

  const filterBar = makeEl('div', 'fl-filters');
  filterBar.setAttribute('role', 'group');
  filterBar.setAttribute('aria-label', copy.title);

  const stage = makeEl('div', 'fl-stage');
  const tubeBox = makeEl('div', 'fl-tube-box');
  const svg = tubeSvg();
  const drawBtn = makeEl('button', 'fl-draw-btn', copy.draw);
  drawBtn.type = 'button';
  tubeBox.append(svg, drawBtn);

  const resultBox = makeEl('div', 'fl-result');
  stage.append(tubeBox, resultBox);

  const customWrap = makeEl('div', 'fl-custom');
  customWrap.append(makeEl('p', 'fl-custom-head', copy.customHeading));
  const form = document.createElement('form');
  form.className = 'fl-form';
  const input = document.createElement('input');
  input.type = 'text';
  input.maxLength = 40;
  input.placeholder = copy.addPlaceholder;
  input.setAttribute('aria-label', copy.addPlaceholder);
  const addBtn = makeEl('button', 'fl-add-btn', copy.addBtn);
  addBtn.type = 'submit';
  form.append(input, addBtn);
  const customList = makeEl('div', 'fl-custom-list');
  customWrap.append(form, customList);

  function render() {
    const customSpots = readCustomSpots(storage, schoolId);
    const allPool = buildLotPool(foodData, customSpots, 'all', schoolName, cityName);
    const pool = buildLotPool(foodData, customSpots, filter, schoolName, cityName);

    filterBar.replaceChildren();
    for (const f of LOT_FILTERS) {
      const fCount = buildLotPool(foodData, customSpots, f, schoolName, cityName).length;
      const chip = makeEl('button', 'fl-chip', `${copy[f]} (${fCount})`);
      chip.type = 'button';
      chip.dataset.filter = f;
      chip.setAttribute('aria-pressed', String(f === filter));
      chip.onclick = () => {
        filter = f;
        drawn = null;
        render();
      };
      filterBar.append(chip);
    }

    drawBtn.textContent = drawn ? copy.redraw : copy.draw;
    drawBtn.disabled = pool.length === 0;

    if (drawn) {
      const slip = makeEl('div', 'fl-slip is-revealed');
      const top = makeEl('div', 'fl-slip-top');
      top.append(makeEl('strong', 'fl-slip-name', drawn.name));
      top.append(makeEl('span', 'fl-slip-badge', drawn.sourceType === 'osm' ? copy.sourceOsm : copy.sourceCustom));
      slip.append(top);
      if (drawn.walk_minutes !== null && drawn.walk_minutes !== undefined) {
        const walk = makeEl('p', 'fl-slip-meta', `${copy.walkPrefix}${drawn.walk_minutes}${copy.walkSuffix}`);
        if (drawn.distance_m) walk.title = `${drawn.distance_m} m`;
        slip.append(walk);
      }
      const links = makeEl('div', 'fl-slip-links');
      const osmHref = drawn.osm_url ? safeHttps(drawn.osm_url) : null;
      if (osmHref) links.append(extLink(osmHref, `${copy.osmLabel} ↗`, 'fl-osm'));
      for (const lk of drawn.links || []) {
        const href = safeHttps(lk.url);
        if (href) links.append(extLink(href, `${copy[lk.id] || lk.label} ↗`, 'fl-ext'));
      }
      slip.append(links);
      resultBox.replaceChildren(slip);
    } else if (!allPool.length) {
      resultBox.replaceChildren(makeEl('p', 'fl-empty', copy.empty));
    } else if (!pool.length) {
      resultBox.replaceChildren(makeEl('p', 'fl-empty', copy.emptyFilter));
    } else {
      resultBox.replaceChildren(makeEl('p', 'fl-ready', copy.ready.replace('{n}', String(pool.length))));
    }

    customList.replaceChildren();
    for (const spot of customSpots) {
      const tag = makeEl('span', 'fl-saved-tag');
      tag.append(makeEl('span', '', spot));
      const del = makeEl('button', 'fl-del-btn', '×');
      del.type = 'button';
      del.setAttribute('aria-label', `${copy.removeLabel} ${spot}`);
      del.onclick = () => {
        removeCustomSpot(storage, schoolId, spot);
        if (drawn && drawn.key === `custom:${spot}`) drawn = null;
        render();
      };
      tag.append(del);
      customList.append(tag);
    }
  }

  drawBtn.onclick = () => {
    const customSpots = readCustomSpots(storage, schoolId);
    const pool = buildLotPool(foodData, customSpots, filter, schoolName, cityName);
    if (!pool.length) return;
    svg.classList.remove('is-shaking');
    void svg.getBoundingClientRect();
    svg.classList.add('is-shaking');
    drawn = drawLot(pool, prevKey);
    prevKey = drawn?.key || null;
    render();
  };

  form.onsubmit = event => {
    event.preventDefault();
    const res = addCustomSpot(storage, schoolId, input.value);
    if (res.added) {
      input.value = '';
      render();
    }
  };

  container.replaceChildren(head, filterBar, stage, customWrap);
  render();
}
