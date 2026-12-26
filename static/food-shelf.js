import * as nearby from './gdut-food.js';

const foodUrls = new Set(Object.values(nearby).filter(value =>
  typeof value === 'string' && value.endsWith('-food.json')));

export function resolveHubFood(schoolId, data, nearbyData) {
  const hasItems = nearbyData?.school_id === schoolId &&
    Array.isArray(nearbyData.items) && nearbyData.items.length > 0;
  if (!hasItems || (data?.verified && ['gdut', 'tsinghua'].includes(schoolId))) {
    return { shelf: data, lot: data };
  }
  const categories = { canteen: [], off_campus: [], cafe: [] };
  for (const item of nearbyData.items) {
    const key = item.category === 'cafe' ? 'cafe'
      : ['canteen', 'food_court'].includes(item.category) ? 'canteen' : 'off_campus';
    categories[key].push(item);
  }
  const lot = { ...nearbyData, verified: true, categories, nearby: true };
  return { shelf: data?.verified ? data : null, lot };
}

/* Pure helpers + renderer for Day 30 "附近吃什么" (FoodShelf) on /campus/{id}. */
export const FOOD_CATEGORIES = ['canteen', 'off_campus', 'cafe'];
export const MAX_VISIBLE_ROWS = 5;

const LABELS = {
  zh: {
    title: '附近吃什么',
    note: '按学校固定坐标与步行距离排序（不采集用户定位），无评分无排名；点外链查看真实评价。',
    canteen: '食堂',
    off_campus: '校外',
    cafe: '咖啡甜品',
    random: '随机来一个',
    picked: '随机选中',
    walkPrefix: '步行约 ',
    walkSuffix: ' 分钟',
    empty: '该分类暂未在 OSM 检索到已核实地点',
    unverified: '该校暂未纳入试点（当前覆盖 {n} 所高校真实 OSM 数据）',
    sourcePrefix: '来源：',
    checkedPrefix: '核实于 ',
    hoursPrefix: '常规时段：',
    osmLabel: 'OSM',
  },
  en: {
    title: 'What to eat nearby',
    note: 'Sorted by walking distance from fixed campus coordinates. No ratings or rankings — open links for real reviews.',
    canteen: 'Canteens',
    off_campus: 'Off-campus',
    cafe: 'Coffee & sweets',
    random: 'Pick one at random',
    picked: 'Random pick',
    walkPrefix: '~',
    walkSuffix: ' min walk',
    empty: 'No verified OSM venues in this category yet',
    unverified: 'Not yet in the {n}-school OSM pilot.',
    sourcePrefix: 'Source: ',
    checkedPrefix: 'Checked ',
    hoursPrefix: 'Hours: ',
    osmLabel: 'OSM',
  },
  ja: {
    title: '近くで何食べる？',
    note: '大学固定座標からの徒歩距離順（評価・順位なし）。口コミは外部リンクで確認。',
    canteen: '学食',
    off_campus: '学外',
    cafe: 'カフェ・甘味',
    random: 'ランダムで1軒',
    picked: 'ランダム選択',
    walkPrefix: '徒歩約 ',
    walkSuffix: ' 分',
    empty: 'このカテゴリの確認済み地点はありません',
    unverified: '試験導入{n}校以外の大学です。',
    sourcePrefix: '出典：',
    checkedPrefix: '確認日 ',
    hoursPrefix: '営業時間：',
    osmLabel: 'OSM',
  },
  ko: {
    title: '근처에서 뭐 먹지?',
    note: '학교 고정 좌표 기준 도보 거리순(별점·순위 없음). 후기는 외부 링크에서 확인하세요.',
    canteen: '학식',
    off_campus: '교외',
    cafe: '카페·디저트',
    random: '랜덤 선택',
    picked: '랜덤 추천',
    walkPrefix: '도보 약 ',
    walkSuffix: ' 분',
    empty: '이 분류의 확인된 장소가 아직 없습니다',
    unverified: '시범 {n}개 대학 외 학교입니다.',
    sourcePrefix: '출처: ',
    checkedPrefix: '확인일 ',
    hoursPrefix: '운영시간: ',
    osmLabel: 'OSM',
  },
};

function labelsFor(language) {
  const base = String(language || 'zh-CN').split('-')[0];
  return LABELS[base] || LABELS.en;
}

export function safeHttpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function visibleRows(items, pickedOsmUrl = null, limit = MAX_VISIBLE_ROWS) {
  if (!Array.isArray(items) || !items.length) return [];
  const sorted = [...items].sort((a, b) => a.distance_m - b.distance_m || a.name.localeCompare(b.name));
  const slice = sorted.slice(0, limit);
  if (pickedOsmUrl && !slice.some(item => item.osm_url === pickedOsmUrl)) {
    const picked = sorted.find(item => item.osm_url === pickedOsmUrl);
    if (picked) return [picked, ...slice.slice(0, Math.max(0, limit - 1))];
  }
  return slice;
}

export function pickRandomItem(items, prevOsmUrl = null, rng = Math.random) {
  if (!Array.isArray(items) || !items.length) return null;
  if (items.length === 1) return items[0];
  const pool = prevOsmUrl ? items.filter(item => item.osm_url !== prevOsmUrl) : items;
  const target = pool.length ? pool : items;
  const idx = Math.floor(rng() * target.length) % target.length;
  return target[idx];
}

function foodIconSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.6');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of [
    'M4 11h16a8 8 0 0 1-16 0Z',
    'M8 19h8',
    'M9 7c0-1.5 1-2 1-3',
    'M14 7c0-1.5 1-2 1-3',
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

export async function mountFoodShelf(container, schoolId, language = 'zh-CN') {
  if (!container) return;
  const copy = labelsFor(language);
  const url = `/static/data/${encodeURIComponent(schoolId)}-food.json`;
  const [legacy, local] = await Promise.all([
    fetch(`/campus/food/${encodeURIComponent(schoolId)}`)
      .then(res => res.ok ? res.json() : null).catch(() => null),
    foodUrls.has(url) ? nearby.loadNearbyFood(url) : null,
  ]);
  const { shelf, lot } = resolveHubFood(schoolId, legacy, local);
  // Some early schools have no dedicated nearby card in the hub.
  const data = shelf ?? (document.getElementById(schoolId + '-food') ? null : lot);
  if (!data) {
    container.hidden = true;
    container.replaceChildren();
    return lot;
  }

  container.hidden = false;
  container.classList.add('food-shelf');

  const head = makeEl('header', 'fs-head');
  const titleWrap = makeEl('div', 'fs-title-wrap');
  const h2 = makeEl('h2', 'fs-title');
  h2.id = 'hub-food-heading';
  h2.append(foodIconSvg(), makeEl('span', '', copy.title));
  titleWrap.append(h2, makeEl('p', 'fs-note', copy.note));
  head.append(titleWrap);

  const meta = makeEl('small', 'fs-meta');
  const parts = [`${copy.sourcePrefix}${data.source} (${data.license})`];
  if (data.checked) parts.push(`${copy.checkedPrefix}${data.checked}`);
  meta.textContent = parts.join(' · ');
  head.append(meta);

  if (!data.verified) {
    const pilotCount = foodUrls.size || data.pilot_schools?.length || 0;
    container.replaceChildren(head, makeEl('p', 'empty', copy.unverified.replace('{n}', String(pilotCount))));
    return;
  }

  let activeCat = FOOD_CATEGORIES.find(c => (data.categories?.[c] || []).length) || 'canteen';
  let pickedUrl = null;

  const controls = makeEl('div', 'fs-controls');
  const chipGroup = makeEl('div', 'fs-chips');
  chipGroup.setAttribute('role', 'group');
  chipGroup.setAttribute('aria-label', copy.title);

  const list = makeEl('ul', 'fs-list');
  list.setAttribute('role', 'list');

  const randomBtn = makeEl('button', 'fs-random', copy.random);
  randomBtn.type = 'button';

  function render() {
    for (const btn of chipGroup.querySelectorAll('button')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.cat === activeCat));
    }
    const pool = data.categories?.[activeCat] || [];
    randomBtn.disabled = pool.length === 0;
    const rows = visibleRows(pool, pickedUrl, MAX_VISIBLE_ROWS);
    list.replaceChildren();
    if (!rows.length) {
      list.append(makeEl('li', 'fs-empty', copy.empty));
      return;
    }
    for (const item of rows) {
      const isPicked = pickedUrl && item.osm_url === pickedUrl;
      const li = makeEl('li', 'fs-row' + (isPicked ? ' is-picked' : ''));
      const top = makeEl('div', 'fs-row-top');
      const nameWrap = makeEl('div', 'fs-name-wrap');
      nameWrap.append(makeEl('strong', 'fs-name', item.name));
      if (isPicked) nameWrap.append(makeEl('span', 'fs-picked-tag', copy.picked));
      const walk = makeEl('span', 'fs-walk', `${copy.walkPrefix}${item.walk_minutes}${copy.walkSuffix}`);
      walk.title = `${item.distance_m} m`;
      top.append(nameWrap, walk);
      li.append(top);

      if (item.opening_hours) {
        li.append(makeEl('small', 'fs-hours', `${copy.hoursPrefix}${item.opening_hours}`));
      }

      const links = makeEl('div', 'fs-links');
      const osmHref = safeHttpsUrl(item.osm_url);
      if (osmHref) links.append(extLink(osmHref, `${copy.osmLabel} ↗`, 'fs-osm'));
      for (const link of item.links || []) {
        const href = safeHttpsUrl(link.url);
        if (href) links.append(extLink(href, `${link.label} ↗`, 'fs-ext'));
      }
      li.append(links);
      list.append(li);
    }
  }

  for (const cat of FOOD_CATEGORIES) {
    const count = (data.categories?.[cat] || []).length;
    const chip = makeEl('button', 'fs-chip', `${copy[cat]} (${count})`);
    chip.type = 'button';
    chip.dataset.cat = cat;
    chip.onclick = () => {
      activeCat = cat;
      pickedUrl = null;
      render();
    };
    chipGroup.append(chip);
  }

  randomBtn.onclick = () => {
    const picked = pickRandomItem(data.categories?.[activeCat] || [], pickedUrl);
    if (!picked) return;
    pickedUrl = picked.osm_url;
    render();
  };

  controls.append(chipGroup, randomBtn);
  container.replaceChildren(head, controls, list);
  render();
  return lot;
}
