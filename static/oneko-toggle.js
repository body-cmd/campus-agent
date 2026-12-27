// Lightweight opt-out loader & toggle for vendored adryd325/oneko.js (MIT).
// Zero external network requests, zero backend, auto-hidden on touch/reduced-motion.
(function initOnekoToggle() {
  const STORAGE_KEY = 'campus-agent:oneko';
  const scriptEl = document.currentScript;
  const onekoSrc = scriptEl?.dataset?.onekoSrc || '/static/vendor/oneko/oneko.js';
  const catImg = scriptEl?.dataset?.cat || '/static/vendor/oneko/oneko.gif';

  const reducedMq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const pointerMq = window.matchMedia?.('(hover: hover) and (pointer: fine)');

  function isEnvironmentAllowed() {
    if (reducedMq?.matches) return false;
    if (pointerMq && !pointerMq.matches) return false;
    return true;
  }

  function readEnabled() {
    try {
      return window.localStorage.getItem(STORAGE_KEY) !== 'off';
    } catch {
      return true;
    }
  }

  function writeEnabled(enabled) {
    try {
      window.localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
    } catch {
      // Ignore storage failures in restricted browsing modes.
    }
  }

  function labels() {
    const lang = (document.documentElement.lang || 'zh-CN').toLowerCase();
    if (lang.startsWith('zh-tw') || lang.startsWith('zh-hk') || lang.startsWith('zh-mo')) {
      return { on: '小貓：開', off: '小貓：關', ariaOn: '隱藏桌面小貓', ariaOff: '顯示桌面小貓' };
    }
    if (lang.startsWith('zh')) {
      return { on: '小猫：开', off: '小猫：关', ariaOn: '隐藏桌面小猫', ariaOff: '显示桌面小猫' };
    }
    if (lang.startsWith('ja')) {
      return { on: 'ねこ：ON', off: 'ねこ：OFF', ariaOn: 'ねこを隠す', ariaOff: 'ねこを表示' };
    }
    if (lang.startsWith('ko')) {
      return { on: '고양이: 켬', off: '고양이: 끔', ariaOn: '고양이 숨기기', ariaOff: '고양이 표시' };
    }
    return { on: 'Cat: on', off: 'Cat: off', ariaOn: 'Hide desktop cat', ariaOff: 'Show desktop cat' };
  }

  function catSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.4');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M3 6.5V3l2.6 2h4.8L13 3v3.5c0 3.3-2.2 5.5-5 5.5S3 9.8 3 6.5Z');
    svg.append(path);
    return svg;
  }

  function removeOneko() {
    const el = document.getElementById('oneko');
    if (el) el.remove();
    document.querySelectorAll('script[data-oneko-runtime="true"]').forEach(s => s.remove());
  }

  // Top-left corner holds the logo, back link and menu button on every page.
  const PROTECTED_X = 360;
  const PROTECTED_Y = 140;

  function parkOneko() {
    const x = Math.max(PROTECTED_X, window.innerWidth - 48);
    const y = Math.max(PROTECTED_Y, window.innerHeight - 48);
    try {
      window.localStorage.setItem('oneko', JSON.stringify({
        nekoPosX: x, nekoPosY: y, mousePosX: x, mousePosY: y,
        frameCount: 0, idleTime: 0, idleAnimation: null, idleAnimationFrame: 0,
        bgPos: '-96px -96px',
      }));
    } catch {
      // Storage unavailable: the cat falls back to its default spot.
    }
  }

  function mountOneko() {
    if (!isEnvironmentAllowed() || document.getElementById('oneko')) return;
    // Guard vendored oneko.js JSON.parse against any corrupted localStorage state.
    // The vendored cat starts at (32, 32), on top of the logo and back links, so a
    // fresh visitor (or a saved spot in the top-left corner) is parked bottom-right.
    try {
      const raw = window.localStorage.getItem('oneko');
      const parsed = raw === null ? null : JSON.parse(raw);
      if (raw !== null && (!parsed || typeof parsed !== 'object')) window.localStorage.removeItem('oneko');
      else if (!parsed || (parsed.nekoPosX < PROTECTED_X && parsed.nekoPosY < PROTECTED_Y)) parkOneko();
    } catch {
      try { window.localStorage.removeItem('oneko'); } catch {}
      parkOneko();
    }
    const runtime = document.createElement('script');
    runtime.src = onekoSrc;
    runtime.dataset.cat = catImg;
    runtime.dataset.onekoRuntime = 'true';
    (document.head || document.documentElement).appendChild(runtime);
  }

  let button = null;
  let host = null;

  function renderButton() {
    if (!button) return;
    const enabled = readEnabled();
    const copy = labels();
    button.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    button.setAttribute('aria-label', enabled ? copy.ariaOn : copy.ariaOff);
    button.replaceChildren(catSvg(), document.createTextNode(enabled ? copy.on : copy.off));
  }

  function ensureToggle() {
    if (button) return;
    const entryMeta = document.querySelector('#entry .entry-meta');
    button = document.createElement('button');
    button.type = 'button';
    button.id = 'oneko-toggle';
    button.className = 'oneko-toggle';
    button.style.cssText = [
      'display:inline-flex',
      'align-items:center',
      'gap:4px',
      'padding:4px 8px',
      'border:1px solid #b6ab98',
      'border-radius:4px',
      'background:#fbf8f0',
      'color:#595245',
      'font:inherit',
      'font-size:12px',
      'line-height:1.3',
      'cursor:pointer',
      'box-shadow:none',
    ].join(';');
    button.addEventListener('click', () => {
      const next = !readEnabled();
      writeEnabled(next);
      if (next) mountOneko();
      else removeOneko();
      renderButton();
    });
    if (entryMeta) {
      entryMeta.appendChild(button);
      host = button;
    } else {
      host = document.createElement('div');
      host.className = 'oneko-footer-wrap';
      host.style.cssText = 'display:flex;justify-content:flex-end;padding:8px 16px 16px;';
      host.appendChild(button);
      (document.querySelector('main') || document.body).appendChild(host);
    }
    renderButton();
  }

  function sync() {
    const allowed = isEnvironmentAllowed();
    if (!allowed) {
      removeOneko();
      if (host) host.hidden = true;
      return;
    }
    ensureToggle();
    if (host) host.hidden = false;
    renderButton();
    if (readEnabled()) mountOneko();
    else removeOneko();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', sync, { once: true });
  } else {
    sync();
  }

  reducedMq?.addEventListener?.('change', sync);
  pointerMq?.addEventListener?.('change', sync);
})();
