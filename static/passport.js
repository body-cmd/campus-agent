export const PASSPORT_KEY = 'campus-agent:passport:v1';
export const POSTCARD_WIDTH = 1080;
export const POSTCARD_HEIGHT = 1350;
let _schoolPhotosPromise = null;

export function isSameOriginPhoto(path) {
  return (
    typeof path === 'string'
    && /^\/static\/campuses\/[a-z0-9_-]+\.(?:jpg|jpeg|png|webp)$/i.test(path)
  );
}

export function loadSchoolPhotos(fetchImpl = globalThis.fetch) {
  if (_schoolPhotosPromise) return _schoolPhotosPromise;
  if (typeof fetchImpl !== 'function') return Promise.resolve({});
  _schoolPhotosPromise = fetchImpl('/static/data/school-photos.json')
    .then(r => (r.ok ? r.json() : {}))
    .catch(() => ({}));
  return _schoolPhotosPromise;
}

export function loadCampusPhotoElement(entry, ImageCtor = globalThis.Image) {
  const localPath = entry?.local;
  if (!isSameOriginPhoto(localPath) || typeof ImageCtor !== 'function') {
    return Promise.resolve(null);
  }
  return new Promise(resolve => {
    const img = new ImageCtor();
    img.onload = () => resolve(img.naturalWidth > 0 ? img : null);
    img.onerror = () => resolve(null);
    img.src = localPath;
  });
}

function drawCoverImage(ctx, img, x, y, w, h) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return false;
  const targetRatio = w / h;
  const imgRatio = iw / ih;
  let sx = 0, sy = 0, sw = iw, sh = ih;
  if (imgRatio > targetRatio) {
    sw = ih * targetRatio;
    sx = (iw - sw) / 2;
  } else {
    sh = iw / targetRatio;
    sy = (ih - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  return true;
}

export function readPassport(storage) {
  try {
    const raw = storage?.getItem(PASSPORT_KEY);
    if (!raw) return { stamps: {} };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || typeof parsed.stamps !== 'object' || Array.isArray(parsed.stamps)) {
      return { stamps: {} };
    }
    return { stamps: { ...parsed.stamps } };
  } catch {
    return { stamps: {} };
  }
}

export function stampCount(passport) {
  return Object.keys(passport?.stamps || {}).length;
}

export function hasStamp(passport, schoolId) {
  return Boolean(passport?.stamps?.[schoolId]);
}

export function recordStamp(storage, schoolId, meta = {}) {
  const passport = readPassport(storage);
  if (!schoolId || typeof schoolId !== 'string') return { passport, added: false };
  const existing = passport.stamps[schoolId];
  const today = meta.date || new Date().toISOString().slice(0, 10);
  if (existing) {
    return { passport, added: false };
  }
  passport.stamps[schoolId] = {
    stampedAt: today,
    via: meta.via === 'quiz' ? 'quiz' : 'hub',
    name: meta.name || schoolId,
    englishName: meta.englishName || '',
  };
  try {
    storage?.setItem(PASSPORT_KEY, JSON.stringify(passport));
  } catch {
    return { passport, added: false };
  }
  return { passport, added: true };
}

function shiftIsoDate(iso, days) {
  const d = new Date(iso + 'T12:00:00Z');
  if (Number.isNaN(d.getTime())) return iso;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function shiftSpan(span, hours) {
  const m = /^(\d{2}):(\d{2})–(\d{2}):(\d{2})$/.exec(span || '');
  if (!m) return null;
  const h1 = (Number(m[1]) + hours + 24) % 24;
  const h2 = (Number(m[3]) + hours + 24) % 24;
  return `${String(h1).padStart(2, '0')}:${m[2]}–${String(h2).padStart(2, '0')}:${m[4]}`;
}

export function buildFactQuestion(schoolName, dashboardData, lang = 'zh-CN') {
  const zh = String(lang).startsWith('zh');
  if (!dashboardData) return null;
  const rem = dashboardData.remaining;
  if (rem && /^\d{4}-\d{2}-\d{2}$/.test(rem.date) && rem.name) {
    const answer = rem.date;
    const options = [shiftIsoDate(answer, -7), answer, shiftIsoDate(answer, 7)];
    return {
      prompt: zh
        ? `「${schoolName}」已核实的「${rem.name}」日期是？`
        : `Which verified date is "${rem.name}" at ${schoolName}?`,
      options,
      answer,
      source: dashboardData.source || null,
    };
  }
  const lib = (dashboardData.libraries || []).find(item => item.span && /^\d{2}:\d{2}–\d{2}:\d{2}$/.test(item.span));
  if (lib) {
    const alt1 = shiftSpan(lib.span, -1);
    const alt2 = shiftSpan(lib.span, 1);
    if (alt1 && alt2 && alt1 !== lib.span && alt2 !== lib.span) {
      const label = zh ? lib.label : (lib.label_en || lib.label);
      return {
        prompt: zh
          ? `「${schoolName}」${label}常规开放时段是？`
          : `Regular hours for ${label} at ${schoolName}?`,
        options: [alt1, lib.span, alt2],
        answer: lib.span,
        source: lib.url || dashboardData.hours_url || null,
      };
    }
  }
  return null;
}

export function renderPostcardCanvas(canvas, info) {
  canvas.width = POSTCARD_WIDTH;
  canvas.height = POSTCARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const ink = '#292720';
  const muted = '#595245';
  const paper = '#f6f0e3';
  const vermilion = '#a63224';

  // Rice-paper background + subtle border frame.
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, POSTCARD_WIDTH, POSTCARD_HEIGHT);

  ctx.strokeStyle = 'rgba(98, 85, 60, 0.14)';
  ctx.lineWidth = 1;
  for (let y = 96; y < POSTCARD_HEIGHT; y += 64) {
    ctx.beginPath();
    ctx.moveTo(64, y);
    ctx.lineTo(POSTCARD_WIDTH - 64, y);
    ctx.stroke();
  }

  ctx.strokeStyle = ink;
  ctx.lineWidth = 4;
  ctx.strokeRect(48, 48, POSTCARD_WIDTH - 96, POSTCARD_HEIGHT - 96);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(64, 64, POSTCARD_WIDTH - 128, POSTCARD_HEIGHT - 128);

  // Header label.
  ctx.fillStyle = muted;
  ctx.font = '600 26px system-ui, "Noto Serif SC", serif';
  ctx.textBaseline = 'top';
  ctx.fillText('CAMPUS PASSPORT · 校园护照', 112, 118);

  // Single vermilion seal stamp at top-right.
  ctx.save();
  ctx.translate(POSTCARD_WIDTH - 196, 196);
  ctx.rotate(-0.07);
  ctx.fillStyle = vermilion;
  ctx.fillRect(-72, -72, 144, 144);
  ctx.strokeStyle = paper;
  ctx.lineWidth = 4;
  ctx.strokeRect(-60, -60, 120, 120);
  ctx.fillStyle = paper;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 58px "Noto Serif SC", Georgia, serif';
  ctx.fillText(info.stamped ? '印' : '未', 0, -8);
  ctx.font = '600 20px Georgia, serif';
  ctx.fillText(String(info.schoolId || '').toUpperCase().slice(0, 8), 0, 40);
  ctx.restore();

  // School name.
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = ink;
  ctx.font = '700 72px "Noto Serif SC", Georgia, serif';
  const title = String(info.name || info.schoolId || 'Campus');
  ctx.fillText(title.slice(0, 14), 112, 320);
  if (title.length > 14) ctx.fillText(title.slice(14, 28), 112, 412);

  ctx.fillStyle = muted;
  ctx.font = '400 32px Georgia, serif';
  if (info.englishName) {
    ctx.fillText(String(info.englishName).slice(0, 38), 112, title.length > 14 ? 516 : 430);
  }

  // Framed campus art window: same-origin photo (never taints canvas) or ink-line fallback.
  const artX = 112, artY = 516, artW = POSTCARD_WIDTH - 224, artH = 380;
  let drewPhoto = false;
  if (info.photoImage && typeof ctx.drawImage === 'function') {
    ctx.save();
    ctx.beginPath();
    ctx.rect(artX, artY, artW, artH);
    ctx.clip();
    drewPhoto = drawCoverImage(ctx, info.photoImage, artX, artY, artW, artH);
    if (drewPhoto) {
      ctx.fillStyle = 'rgba(246, 240, 227, 0.08)';
      ctx.fillRect(artX, artY, artW, artH);
    }
    ctx.restore();
    if (drewPhoto) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.strokeRect(artX, artY, artW, artH);
      if (info.photoCredit) {
        ctx.fillStyle = muted;
        ctx.font = '400 18px system-ui, "Noto Serif SC", serif';
        ctx.fillText(String(info.photoCredit).slice(0, 68), artX, artY + artH + 14);
      }
    }
  }
  if (!drewPhoto) {
    // Minimal ink-line mountains & horizon art fallback.
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(112, 830);
    ctx.lineTo(290, 670);
    ctx.lineTo(430, 775);
    ctx.lineTo(610, 610);
    ctx.lineTo(800, 790);
    ctx.lineTo(968, 830);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(41, 39, 32, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(112, 864);
    ctx.lineTo(968, 864);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(190, 892);
    ctx.lineTo(880, 892);
    ctx.stroke();
  }

  // Metadata lines.
  const rows = [
    ['DATE', info.stampedAt || new Date().toISOString().slice(0, 10)],
    ['UNLOCK', info.via === 'quiz' ? 'Verified fact check' : (info.stamped ? 'School hub visit' : 'Not yet stamped')],
    ['PROGRESS', `${info.totalStamps ?? 0} / 100`],
  ];
  if (info.coordsText) rows.push(['COORDS', info.coordsText]);

  let y = 960;
  for (const [k, v] of rows) {
    ctx.fillStyle = muted;
    ctx.font = '600 22px system-ui, sans-serif';
    ctx.fillText(k, 112, y);
    ctx.fillStyle = ink;
    ctx.font = '500 28px Georgia, "Noto Serif SC", serif';
    ctx.fillText(String(v), 310, y - 4);
    y += 56;
  }

  // Footer.
  ctx.strokeStyle = 'rgba(98, 85, 60, 0.4)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(112, 1216);
  ctx.lineTo(968, 1216);
  ctx.stroke();

  ctx.fillStyle = muted;
  ctx.font = '400 24px Georgia, "Noto Serif SC", serif';
  ctx.fillText('校园助手 · campus-agent', 112, 1244);
  ctx.textAlign = 'right';
  ctx.fillText('1080 × 1350', 968, 1244);
  return canvas;
}

export function downloadPostcard(canvas, schoolId) {
  const filename = `campus-postcard-${String(schoolId || 'school').replace(/[^a-z0-9_-]/gi, '')}.png`;
  const trigger = url => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
  };
  if (typeof canvas.toBlob === 'function') {
    canvas.toBlob(blob => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      trigger(url);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  } else {
    trigger(canvas.toDataURL('image/png'));
  }
}
