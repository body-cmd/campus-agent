let photosPromise;
const photoUrl = value => typeof value === 'string' ? value : (value && (value.url || value.src || value.photo));
const COMMONS_RE = /^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/([0-9a-f]\/[0-9a-f]{2})\/([^/?#]+)$/;
const COMMONS_THUMB_RE = /^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/thumb\/([0-9a-f]\/[0-9a-f]{2})\/([^/?#]+)\//;

export const heroCopy = Object.freeze({
  'zh-CN': { noVerifiedPhoto: '暂无经核实校园照片', photo: '照片', viaCommons: '来自 Wikimedia Commons' },
  'zh-TW': { noVerifiedPhoto: '暫無經核實校園照片', photo: '照片', viaCommons: '來自 Wikimedia Commons' },
  en: { noVerifiedPhoto: 'No verified campus photo yet', photo: 'Photo', viaCommons: 'via Wikimedia Commons' },
  ja: { noVerifiedPhoto: '確認済みのキャンパス写真はありません', photo: '写真', viaCommons: 'Wikimedia Commons より' },
  ko: { noVerifiedPhoto: '확인된 캠퍼스 사진이 없습니다', photo: '사진', viaCommons: 'Wikimedia Commons 제공' },
  es: { noVerifiedPhoto: 'Aún no hay foto verificada del campus', photo: 'Foto', viaCommons: 'vía Wikimedia Commons' },
  fr: { noVerifiedPhoto: 'Aucune photo de campus vérifiée', photo: 'Photo', viaCommons: 'via Wikimedia Commons' },
});

const HERO_THUMB_WIDTHS = Object.freeze({ tsinghua: 500, harvard: 500 });

export function commonsThumbUrl(url, width = 1280) {
  if (typeof url !== 'string') return url;
  const match = COMMONS_RE.exec(url);
  if (!match) return url;
  return `https://upload.wikimedia.org/wikipedia/commons/thumb/${match[1]}/${match[2]}/${width}px-${match[2]}`;
}

export function commonsPageUrl(photo) {
  if (typeof photo?.page === 'string' && photo.page.startsWith('https://')) return photo.page;
  const url = photoUrl(photo);
  if (typeof url !== 'string') return null;
  const match = COMMONS_THUMB_RE.exec(url) || COMMONS_RE.exec(url);
  return match ? `https://commons.wikimedia.org/wiki/File:${match[2]}` : null;
}

export function renderCampusHero({ hero, img, credit, item, photo, language = 'zh-CN', doc = globalThis.document }) {
  const copy = heroCopy[language] ?? heroCopy.en;
  const rootStyle = doc?.documentElement?.style;
  if (!photo?.url) {
    hero.hidden = false;
    img.hidden = true;
    img.onerror = null;
    img.removeAttribute?.('src');
    credit.textContent = copy.noVerifiedPhoto;
    rootStyle?.removeProperty('--school-photo');
    return { mode: 'placeholder', text: copy.noVerifiedPhoto };
  }
  const fullUrl = photo.url;
  const heroUrl = commonsThumbUrl(fullUrl, HERO_THUMB_WIDTHS[item?.id] ?? 1280);
  const pageUrl = commonsPageUrl(photo);
  const license = photo.licence || photo.license || '';
  const author = photo.author || '';
  img.hidden = false;
  img.loading = 'eager';
  img.decoding = 'async';
  img.fetchPriority = 'high';
  img.src = heroUrl;
  img.alt = language.startsWith('zh')
    ? (photo.alt_zh || item?.name || '')
    : (photo.alt_en || item?.english_name || item?.name || '');
  let triedFull = heroUrl === fullUrl;
  img.onerror = () => {
    if (!triedFull) {
      triedFull = true;
      img.src = fullUrl;
      rootStyle?.setProperty('--school-photo', `url("${fullUrl}")`);
      return;
    }
    img.hidden = true;
    credit.textContent = copy.noVerifiedPhoto;
    rootStyle?.removeProperty('--school-photo');
  };
  const prefix = `${copy.photo}: ${[author, license].filter(Boolean).join(', ')}, `;
  const nodes = [doc.createTextNode(prefix)];
  if (pageUrl) {
    const anchor = doc.createElement('a');
    anchor.href = pageUrl;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.textContent = copy.viaCommons;
    nodes.push(anchor);
  } else {
    nodes.push(doc.createTextNode(copy.viaCommons));
  }
  credit.replaceChildren(...nodes);
  hero.hidden = false;
  rootStyle?.setProperty('--school-photo', `url("${heroUrl}")`);
  return { mode: 'photo', src: heroUrl, fullSrc: fullUrl, pageUrl };
}

async function photos() {
  if (!photosPromise) photosPromise = fetch('/static/data/school-photos.json').then(r => r.ok ? r.json() : {}).catch(() => ({}));
  return photosPromise;
}
export async function setSchoolBackground(schoolId, preloaded = null) {
  const token = (setSchoolBackground.token = (setSchoolBackground.token || 0) + 1);
  const data = preloaded && typeof preloaded === 'object' ? preloaded : await photos();
  if (token !== setSchoolBackground.token) return;
  const value = Array.isArray(data) ? data.find(x => x.id === schoolId || x.schoolId === schoolId) : data[schoolId];
  const url = photoUrl(value);
  if (!url) { document.body.removeAttribute('data-school-background'); document.body.style.removeProperty('--school-background-image'); return; }
  const bgUrl = commonsThumbUrl(url, HERO_THUMB_WIDTHS[schoolId] ?? 1280);
  document.body.style.setProperty('--school-background-image', `url(${JSON.stringify(bgUrl)})`);
  document.body.setAttribute('data-school-background', schoolId);
}
