// Static changelog data and pure renderer for /changelog (Day 57).
// All dates and entries are verified from repository git history.
// Zero backend API calls, zero external requests.

export const CHANGELOG_ENTRIES = [
  {
    day: 57,
    date: '2026-12-24',
    kind: 'product',
    title: '更新日志页',
    summary: '新增 /changelog 页面按日期倒序展示功能更新与里程碑，并在首页页脚挂入直达入口（不增顶部导航）。',
  },
  {
    day: 56,
    date: '2026-12-24',
    kind: 'docs',
    title: '包装刷新',
    summary: '核实并刷新 README 与两份 promo 草稿中的测试数（pytest 459/2、node 271/0/5）、99/100 核实细分、9 个 vendored MIT 许可证与 Day 50–55 功能清单。',
  },
  {
    day: 55,
    date: '2026-12-24',
    kind: 'product',
    title: '重要日期倒计时',
    summary: '首屏上线四六级、考研初试与寒假倒计时，全部标注官方来源；未公布轮次诚实标「待公布」，寒假支持选校升级为本校官方校历。',
  },
  {
    day: 54,
    date: '2026-12-24',
    kind: 'product',
    title: '今日校园',
    summary: '首屏增加按日期哈希确定性轮换的焦点卡，使用本地核实照片与校训，「问问它 →」复用 ?school= 深链预选。',
  },
  {
    day: 53,
    date: '2026-12-24',
    kind: 'product',
    title: '答案分享卡',
    summary: 'AI 回答反馈栏新增「分享」按钮，点击才懒渲染 1080×1350 纸墨风 Canvas PNG（含学校名、问题、防溢出截断摘要与日期文件名）并支持下载预览。',
  },
  {
    day: 52,
    date: '2026-12-24',
    kind: 'product',
    title: '相关问题推荐',
    summary: '单校 AI 回答下方基于既有 dashboard / hub / food 核实数据给出最多 3 条同校、去重且排除当前话题的点击即问推荐；稀疏校不凑数。',
  },
  {
    day: 51,
    date: '2026-12-24',
    kind: 'product',
    title: '问答历史',
    summary: '自动将提问（学校 + 问题）记录到本机 localStorage，最新在前、去重、上限 30 条淘汰最旧，前门与对话区均支持一键回填切校与清空轻提示。',
  },
  {
    day: 50,
    date: '2026-12-24',
    kind: 'product',
    title: '问答深链与答案反馈',
    summary: '支持 ?school=<slug> 预选学校及「复制链接」按钮；每条 AI 回答下方增加仅存本机的「有帮助 / 没帮助」反馈与计数。',
  },
  {
    day: 49,
    date: '2026-12-24',
    kind: 'fun',
    title: 'Commit 老虎机（配菜收齐 · 3×4 宫格）',
    summary: '本地 vendored ngerakines/commitment（MIT），挂至 /games/commitment；至此首页「趣味探索」集齐 12 个入口、对称 3×4 宫格。',
  },
  {
    day: 48,
    date: '2026-12-23',
    kind: 'fun',
    title: '今日宜忌抽签卡',
    summary: '本地 vendored 6tail/lunar-javascript（MIT），上线纸墨风农历宜忌抽签卡（/games/lunar）。',
  },
  {
    day: 47,
    date: '2026-12-23',
    kind: 'fun',
    title: 'emoji 扫雷',
    summary: '本地 vendored muan/emoji-minesweeper（MIT），剥离 PWA 与统计外链后挂至 /games/minesweeper。',
  },
  {
    day: 46,
    date: '2026-12-23',
    kind: 'fun',
    title: '俄罗斯方块',
    summary: '本地 vendored dionyziz/canvas-tetris（MIT），挂至 /games/tetris。',
  },
  {
    day: 45,
    date: '2026-12-23',
    kind: 'fun',
    title: '2048',
    summary: '本地 vendored gabrielecirulli/2048（MIT），挂至 /games/2048。',
  },
  {
    day: 44,
    date: '2026-12-23',
    kind: 'docs',
    title: 'README 包装与演示动图',
    summary: '重写 README，录制 oneko-demo.gif，补齐徽章、本地快速启动与 promo 草稿归档。',
  },
  {
    day: 43,
    date: '2026-12-23',
    kind: 'fun',
    title: '吃豆人',
    summary: '本地 vendored mumuy/pacman（MIT），清除跳转与追踪脚本并补充触屏方向键（/games/pacman）。',
  },
  {
    day: 42,
    date: '2026-12-23',
    kind: 'fun',
    title: '今晚肝什么转盘',
    summary: '本地 vendored CrazyTim/spin-wheel（MIT），纸墨风换皮 8 项校园待办转盘（/games/wheel）。',
  },
  {
    day: 41,
    date: '2026-12-23',
    kind: 'fun',
    title: '兔了个兔三消',
    summary: '本地 vendored chenxch/xlegex（MIT），移除统计与外链 CDN 后挂至 /games/xlegex。',
  },
  {
    day: 40,
    date: '2026-12-23',
    kind: 'fun',
    title: '桌面小猫 oneko.js',
    summary: '本地 vendored adryd325/oneko.js（MIT），全站挂载并配 localStorage 开关，触屏与减少动画模式下自动隐藏。',
  },
  {
    day: 39,
    date: '2026-12-23',
    kind: 'product',
    title: '多校问答前门改版',
    summary: '首页确立为「全部 100 校」多校问答门户，首屏收敛为问答主框 + 4 张支撑卡与趣味探索入口，移除过时水墨占位块。',
  },
];

const KIND_LABELS = {
  all: '全部',
  product: '产品',
  fun: '配菜',
  docs: '包装',
};

export function sortChangelogEntries(entries) {
  if (!Array.isArray(entries)) return [];
  return [...entries].sort((a, b) => {
    const byDate = String(b?.date || '').localeCompare(String(a?.date || ''));
    if (byDate !== 0) return byDate;
    return (Number(b?.day) || 0) - (Number(a?.day) || 0);
  });
}

export function renderChangelog(listEl, entries, filter = 'all', doc = globalThis.document) {
  if (!listEl || !doc) return [];
  const sorted = sortChangelogEntries(entries).filter(e => filter === 'all' || e.kind === filter);
  const nodes = sorted.map((entry) => {
    const li = doc.createElement('li');
    li.className = 'cl-item';
    li.dataset.day = String(entry.day);
    li.dataset.date = entry.date;
    li.dataset.kind = entry.kind;

    const meta = doc.createElement('div');
    meta.className = 'cl-meta';

    const dateEl = doc.createElement('time');
    dateEl.className = 'cl-date';
    dateEl.setAttribute('datetime', entry.date);
    dateEl.textContent = entry.date;

    const dayEl = doc.createElement('span');
    dayEl.className = 'cl-day';
    dayEl.textContent = `Day ${entry.day}`;

    const tagEl = doc.createElement('span');
    tagEl.className = 'cl-tag';
    tagEl.textContent = KIND_LABELS[entry.kind] || entry.kind;

    meta.append(dateEl, dayEl, tagEl);

    const body = doc.createElement('div');
    body.className = 'cl-body';

    const titleEl = doc.createElement('h2');
    titleEl.className = 'cl-title';
    titleEl.textContent = entry.title;

    const sumEl = doc.createElement('p');
    sumEl.className = 'cl-summary';
    sumEl.textContent = entry.summary;

    body.append(titleEl, sumEl);
    li.append(meta, body);
    return li;
  });
  listEl.replaceChildren(...nodes);
  return sorted;
}

function boot() {
  if (typeof document === 'undefined') return;
  const listEl = document.getElementById('cl-list');
  const filterEl = document.getElementById('cl-filter');
  if (!listEl) return;

  let active = 'all';
  const kinds = ['all', 'product', 'fun', 'docs'];

  function renderFilter() {
    if (!filterEl) return;
    filterEl.replaceChildren(...kinds.map((kind) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cl-filter-btn' + (active === kind ? ' is-active' : '');
      btn.setAttribute('aria-pressed', active === kind ? 'true' : 'false');
      const count = kind === 'all' ? CHANGELOG_ENTRIES.length : CHANGELOG_ENTRIES.filter(e => e.kind === kind).length;
      btn.textContent = `${KIND_LABELS[kind]} (${count})`;
      btn.addEventListener('click', () => {
        active = kind;
        renderFilter();
        renderChangelog(listEl, CHANGELOG_ENTRIES, active);
      });
      return btn;
    }));
  }

  renderFilter();
  renderChangelog(listEl, CHANGELOG_ENTRIES, active);
}

boot();
