// Client-only paper-ink answer share card rendered lazily to Canvas PNG (Day 53).
// Zero backend changes, zero data uploaded, zero external requests.

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1350;
export const MAX_QUESTION_CHARS = 90;
export const MAX_SUMMARY_CHARS = 320;

export function formatLocalDate(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function truncateText(text, maxChars) {
  const cleaned = String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!cleaned) return '';
  if (cleaned.length <= maxChars) return cleaned;
  return `${cleaned.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

export function sanitizeFilenamePart(text) {
  const cleaned = String(text || '')
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return cleaned || 'campus';
}

function labelsFor(language) {
  const lang = String(language || 'zh-CN').toLowerCase();
  if (lang === 'zh-tw') {
    return {
      btn: '分享',
      downloaded: '已生成並下載',
      downloadAgain: '再次下載 PNG',
      close: '關閉',
      allSchools: '全部 100 校',
      brand: '高校校園助手 · 問答摘錄',
      qLabel: '問題',
      aLabel: '回答摘要',
      footer: '內容僅來自本次問答 · 請核對官方來源',
      seal: '問',
      prefix: '校園問答',
    };
  }
  if (lang.startsWith('zh')) {
    return {
      btn: '分享',
      downloaded: '已生成并下载',
      downloadAgain: '再次下载 PNG',
      close: '关闭',
      allSchools: '全部 100 校',
      brand: '高校校园助手 · 问答摘录',
      qLabel: '问题',
      aLabel: '回答摘要',
      footer: '内容仅来自本次问答 · 请核对官方来源',
      seal: '问',
      prefix: '校园问答',
    };
  }
  return {
    btn: 'Share',
    downloaded: 'PNG downloaded',
    downloadAgain: 'Download PNG',
    close: 'Close',
    allSchools: 'All 100 schools',
    brand: 'Campus Agent · Q&A Card',
    qLabel: 'QUESTION',
    aLabel: 'ANSWER SUMMARY',
    footer: 'From this Q&A only · Verify official sources',
    seal: 'Q',
    prefix: 'campus-qa',
  };
}

export function buildShareCardData(input = {}) {
  const labels = labelsFor(input.language);
  const schoolLabel = String(input.schoolName || '').trim() || labels.allSchools;
  const rawQuestion = String(input.question || '').trim();
  const rawAnswer = String(input.answer || '').trim();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(input.date || '')) ? input.date : formatLocalDate();
  const question = truncateText(rawQuestion, MAX_QUESTION_CHARS);
  const summary = truncateText(rawAnswer, MAX_SUMMARY_CHARS);
  const truncated = summary.endsWith('…') && rawAnswer.length > MAX_SUMMARY_CHARS;
  const filename = `${labels.prefix}-${sanitizeFilenamePart(schoolLabel)}-${date}.png`;
  return {
    schoolLabel,
    question,
    summary,
    date,
    filename,
    truncated,
    labels,
  };
}

export function wrapCanvasLines(ctx, text, maxWidth, maxLines) {
  const paragraphs = String(text || '').split('\n');
  const lines = [];
  let overflowed = false;
  const measure = (s) => (typeof ctx?.measureText === 'function' ? ctx.measureText(s).width : s.length * 16);

  outer: for (let pIdx = 0; pIdx < paragraphs.length; pIdx += 1) {
    const para = paragraphs[pIdx].trim();
    if (!para) {
      if (lines.length && lines.length < maxLines) lines.push('');
      continue;
    }
    let current = '';
    for (const ch of para) {
      const next = current + ch;
      if (current && measure(next) > maxWidth) {
        lines.push(current);
        current = ch.trimStart();
        if (lines.length >= maxLines) {
          overflowed = true;
          break outer;
        }
      } else {
        current = next;
      }
    }
    if (current) {
      lines.push(current);
      if (lines.length >= maxLines && (pIdx < paragraphs.length - 1)) {
        overflowed = true;
        break outer;
      }
    }
  }

  if (overflowed && lines.length) {
    let last = lines[maxLines - 1].replace(/[…\s]+$/g, '');
    while (last && measure(`${last}…`) > maxWidth) {
      last = last.slice(0, -1);
    }
    lines.length = maxLines;
    lines[maxLines - 1] = `${last}…`;
  }
  return lines.slice(0, maxLines);
}

export function renderShareCardCanvas(cardData, doc = globalThis.document) {
  const canvas = doc.createElement('canvas');
  canvas.width = SHARE_CARD_WIDTH;
  canvas.height = SHARE_CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const paper = '#f6f0e3';
  const cardBg = '#fbf8f0';
  const ink = '#292720';
  const muted = '#595245';
  const rule = '#b6ab98';
  const seal = '#a63224';

  // Paper background & outer border.
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);

  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.strokeRect(48, 48, SHARE_CARD_WIDTH - 96, SHARE_CARD_HEIGHT - 96);

  ctx.fillStyle = cardBg;
  ctx.fillRect(72, 72, SHARE_CARD_WIDTH - 144, SHARE_CARD_HEIGHT - 144);
  ctx.strokeStyle = rule;
  ctx.lineWidth = 2;
  ctx.strokeRect(72, 72, SHARE_CARD_WIDTH - 144, SHARE_CARD_HEIGHT - 144);

  // Header: vermilion seal stamp + brand + date.
  ctx.fillStyle = seal;
  ctx.fillRect(112, 114, 52, 52);
  ctx.fillStyle = '#fffaf0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 28px "Noto Serif SC", Georgia, serif';
  ctx.fillText(cardData.labels.seal, 138, 141);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = muted;
  ctx.font = '500 24px "Noto Serif SC", Georgia, sans-serif';
  ctx.fillText(cardData.labels.brand, 182, 140);

  ctx.textAlign = 'right';
  ctx.font = '500 24px Georgia, "Noto Serif SC", serif';
  ctx.fillText(cardData.date, SHARE_CARD_WIDTH - 112, 140);

  // School name.
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = ink;
  ctx.font = '700 54px "Noto Serif SC", Georgia, serif';
  const schoolLines = wrapCanvasLines(ctx, cardData.schoolLabel, SHARE_CARD_WIDTH - 224, 2);
  let y = 212;
  for (const line of schoolLines) {
    ctx.fillText(line, 112, y);
    y += 66;
  }

  // Divider.
  y += 14;
  ctx.strokeStyle = rule;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(112, y);
  ctx.lineTo(SHARE_CARD_WIDTH - 112, y);
  ctx.stroke();

  // Question block.
  y += 38;
  ctx.fillStyle = muted;
  ctx.font = '600 22px system-ui, "Noto Serif SC", sans-serif';
  ctx.fillText(cardData.labels.qLabel, 112, y);
  y += 40;
  ctx.fillStyle = ink;
  ctx.font = '600 34px "Noto Serif SC", Georgia, serif';
  const qLines = wrapCanvasLines(ctx, cardData.question, SHARE_CARD_WIDTH - 224, 3);
  for (const line of qLines) {
    ctx.fillText(line, 112, y);
    y += 50;
  }

  // Subtle dashed separator.
  y += 22;
  ctx.save();
  ctx.strokeStyle = rule;
  ctx.lineWidth = 1.5;
  if (typeof ctx.setLineDash === 'function') ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(112, y);
  ctx.lineTo(SHARE_CARD_WIDTH - 112, y);
  ctx.stroke();
  ctx.restore();

  // Answer summary block.
  y += 36;
  ctx.fillStyle = muted;
  ctx.font = '600 22px system-ui, "Noto Serif SC", sans-serif';
  ctx.fillText(cardData.labels.aLabel, 112, y);
  y += 42;
  ctx.fillStyle = ink;
  ctx.font = '400 30px "Noto Serif SC", Georgia, serif';
  const remainingHeight = 1170 - y;
  const maxAnswerLines = Math.max(3, Math.min(11, Math.floor(remainingHeight / 48)));
  const aLines = wrapCanvasLines(ctx, cardData.summary, SHARE_CARD_WIDTH - 224, maxAnswerLines);
  for (const line of aLines) {
    ctx.fillText(line, 112, y);
    y += 48;
  }

  // Footer.
  ctx.strokeStyle = rule;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(112, 1200);
  ctx.lineTo(SHARE_CARD_WIDTH - 112, 1200);
  ctx.stroke();

  ctx.textBaseline = 'middle';
  ctx.fillStyle = muted;
  ctx.textAlign = 'left';
  ctx.font = '400 22px "Noto Serif SC", Georgia, sans-serif';
  ctx.fillText(cardData.labels.footer, 112, 1238);

  ctx.textAlign = 'right';
  ctx.font = '500 22px Georgia, serif';
  ctx.fillText('campus-agent', SHARE_CARD_WIDTH - 112, 1238);

  return canvas;
}

export function downloadShareCard(canvas, filename, doc = globalThis.document) {
  const url = typeof canvas.toDataURL === 'function' ? canvas.toDataURL('image/png') : '';
  if (!url) return '';
  const a = doc.createElement('a');
  a.href = url;
  a.download = filename;
  doc.body.append(a);
  a.click();
  a.remove();
  return url;
}

export function mountShareButton(feedbackBar, answerItem, payload, options = {}) {
  if (!feedbackBar || !answerItem) return null;
  const doc = options.document ?? globalThis.document;
  const labels = labelsFor(options.language);

  const btn = doc.createElement('button');
  btn.type = 'button';
  btn.className = 'share-card-btn';
  btn.textContent = labels.btn;

  let previewEl = null;
  let lastDataUrl = '';
  let lastFilename = '';
  let timer = 0;

  function showPreview(cardData, dataUrl) {
    if (previewEl) previewEl.remove();
    const wrap = doc.createElement('div');
    wrap.className = 'share-card-preview';
    wrap.setAttribute('role', 'region');
    wrap.setAttribute('aria-label', cardData.filename);

    const img = doc.createElement('img');
    img.className = 'share-card-img';
    img.src = dataUrl;
    img.alt = `${cardData.schoolLabel} - ${cardData.question}`;

    const meta = doc.createElement('div');
    meta.className = 'share-card-meta';

    const nameEl = doc.createElement('span');
    nameEl.className = 'share-card-filename';
    nameEl.textContent = cardData.filename;

    const actions = doc.createElement('div');
    actions.className = 'share-card-actions';

    const dlBtn = doc.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'share-card-action';
    dlBtn.textContent = labels.downloadAgain;
    dlBtn.addEventListener('click', () => {
      const a = doc.createElement('a');
      a.href = lastDataUrl;
      a.download = lastFilename;
      doc.body.append(a);
      a.click();
      a.remove();
    });

    const closeBtn = doc.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'share-card-action';
    closeBtn.textContent = labels.close;
    closeBtn.addEventListener('click', () => {
      wrap.remove();
      previewEl = null;
    });

    actions.append(dlBtn, closeBtn);
    meta.append(nameEl, actions);
    wrap.append(img, meta);
    feedbackBar.after(wrap);
    previewEl = wrap;
    if (typeof wrap.scrollIntoView === 'function') {
      wrap.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    }
  }

  btn.addEventListener('click', () => {
    const cardData = buildShareCardData({
      schoolName: payload?.schoolName,
      question: payload?.question,
      answer: payload?.answer,
      language: options.language,
      date: options.date,
    });
    const canvas = renderShareCardCanvas(cardData, doc);
    lastDataUrl = downloadShareCard(canvas, cardData.filename, doc);
    lastFilename = cardData.filename;
    btn.dataset.lastFilename = cardData.filename;
    btn.textContent = labels.downloaded;
    clearTimeout(timer);
    timer = setTimeout(() => { btn.textContent = labels.btn; }, 2000);
    if (lastDataUrl) showPreview(cardData, lastDataUrl);
  });

  const note = feedbackBar.querySelector('.fb-note');
  if (note) feedbackBar.insertBefore(btn, note);
  else feedbackBar.append(btn);
  return btn;
}
