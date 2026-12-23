/* Day 31 VideoShelf ("校园画卷 · 视频架") — click-to-load official embeds only. */
export const IFRAME_SANDBOX = 'allow-scripts allow-same-origin allow-presentation';

const BVID_RE = /^BV[0-9A-Za-z]{10}$/;
const YT_ID_RE = /^[0-9A-Za-z_-]{11}$/;

export function isAllowedEmbedUrl(url) {
  if (typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false;
    if (parsed.searchParams.get('autoplay') === '1') return false;
    if (parsed.hostname === 'player.bilibili.com' && parsed.pathname === '/player.html') {
      const bvids = parsed.searchParams.getAll('bvid');
      return bvids.length === 1 && BVID_RE.test(bvids[0]);
    }
    if (parsed.hostname === 'www.youtube-nocookie.com' && parsed.pathname.startsWith('/embed/')) {
      const vid = parsed.pathname.slice('/embed/'.length);
      return YT_ID_RE.test(vid);
    }
    return false;
  } catch {
    return false;
  }
}

export function safeExternalUrl(value) {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    if (parsed.hostname === 'www.bilibili.com' || parsed.hostname === 'www.youtube.com') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export function buildIframeElement(video, doc = document) {
  if (!isAllowedEmbedUrl(video?.embed_url)) {
    throw new Error('Disallowed embed URL');
  }
  const iframe = doc.createElement('iframe');
  iframe.src = video.embed_url;
  iframe.title = video.title || 'Campus video';
  iframe.loading = 'lazy';
  iframe.setAttribute('sandbox', IFRAME_SANDBOX);
  iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
  iframe.setAttribute('allow', 'fullscreen; picture-in-picture');
  iframe.setAttribute('allowfullscreen', '');
  iframe.className = 'ws-iframe';
  return iframe;
}

function formatDuration(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function playSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '28');
  svg.setAttribute('height', '28');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.6');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const poly = document.createElementNS(ns, 'polygon');
  poly.setAttribute('points', '9 7 18 12 9 17 9 7');
  svg.append(poly);
  return svg;
}

function makeEl(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const VERIFY_LABELS = {
  bilibili_view_api: 'B 站 API 核实',
  official_site_embed: '校方官网核实',
  web_search_verified: '公开检索核实',
};

const TAG_LABELS = {
  promo: '宣传片',
  tour: '校园导览',
  dining: '食堂',
  lecture: '公开课',
  campus: '校园风光',
};

function renderPosterCard(video) {
  const card = makeEl('article', 'ws-card');
  const stage = makeEl('div', 'ws-stage');

  const btn = makeEl('button', 'ws-poster');
  btn.type = 'button';
  btn.setAttribute('aria-label', `播放：${video.title}`);

  const topMeta = makeEl('span', 'ws-poster-top');
  topMeta.append(makeEl('span', 'ws-school-chip', video.school_name));
  topMeta.append(makeEl('span', 'ws-tag', TAG_LABELS[video.tag] || video.tag));

  const playWrap = makeEl('span', 'ws-play-ring');
  playWrap.append(playSvg());

  const bottomMeta = makeEl('span', 'ws-poster-bottom');
  bottomMeta.append(makeEl('span', 'ws-provider', video.provider === 'bilibili' ? 'Bilibili 官方播放器' : 'YouTube 无 Cookie 播放器'));
  const dur = formatDuration(video.duration);
  if (dur) bottomMeta.append(makeEl('span', 'ws-duration', dur));

  btn.append(topMeta, playWrap, bottomMeta);
  btn.onclick = () => {
    try {
      const iframe = buildIframeElement(video);
      stage.replaceChildren(iframe);
    } catch {
      btn.disabled = true;
    }
  };
  stage.append(btn);

  const body = makeEl('div', 'ws-body');
  body.append(makeEl('h2', 'ws-title', video.title));

  const meta = makeEl('p', 'ws-meta');
  const bits = [video.author];
  if (video.official_account) bits.push('官方号');
  bits.push(VERIFY_LABELS[video.verify_method] || video.checked);
  meta.textContent = bits.join(' · ');

  const foot = makeEl('div', 'ws-foot');
  const extHref = safeExternalUrl(video.watch_url);
  if (extHref) {
    const a = makeEl('a', 'ws-ext', video.provider === 'bilibili' ? '在 B 站打开 ↗' : '在 YouTube 打开 ↗');
    a.href = extHref;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    foot.append(a);
  }
  foot.append(makeEl('span', 'ws-checked', `核实于 ${video.checked}`));

  body.append(meta, foot);
  card.append(stage, body);
  return card;
}

async function init() {
  const statusEl = document.getElementById('watch-status');
  const chipsEl = document.getElementById('watch-chips');
  const gridEl = document.getElementById('watch-grid');
  if (!gridEl || !chipsEl) return;

  const params = new URLSearchParams(location.search);
  let activeSchool = params.get('school') || '';

  let payload;
  try {
    const res = await fetch('/campus/videos');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    payload = await res.json();
  } catch {
    if (statusEl) statusEl.textContent = '视频清单暂不可用，请稍后重试。';
    return;
  }

  const allVideos = Array.isArray(payload.videos) ? payload.videos : [];
  const schools = Array.isArray(payload.schools) ? payload.schools : [];

  function render() {
    for (const btn of chipsEl.querySelectorAll('button')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.school === activeSchool));
    }
    const filtered = activeSchool ? allVideos.filter(v => v.school_id === activeSchool) : allVideos;
    if (statusEl) {
      statusEl.textContent = filtered.length
        ? `已核实 ${schools.length} 所重点校 · 共 ${filtered.length} 条视频（点击封面后才加载第三方播放器）`
        : `该校视频暂未核实（当前覆盖 ${schools.length} 所重点校）`;
    }
    if (!filtered.length) {
      gridEl.replaceChildren(makeEl('p', 'ws-empty', '该校暂未收录已核实视频（未核实），请切换到上方重点校或直接前往官方频道检索。'));
      return;
    }
    gridEl.replaceChildren(...filtered.map(renderPosterCard));
  }

  const allBtn = makeEl('button', 'ws-chip', `全部 (${allVideos.length})`);
  allBtn.type = 'button';
  allBtn.dataset.school = '';
  allBtn.onclick = () => {
    activeSchool = '';
    render();
  };
  chipsEl.append(allBtn);

  for (const s of schools) {
    const btn = makeEl('button', 'ws-chip', `${s.name} (${s.count})`);
    btn.type = 'button';
    btn.dataset.school = s.id;
    btn.onclick = () => {
      activeSchool = s.id;
      render();
    };
    chipsEl.append(btn);
  }

  render();
}

if (typeof document !== 'undefined' && document.getElementById('watch-grid')) {
  init();
}
