import { areaName, language, schoolName } from './i18n.js';
import { filterAtlasSchools, listAtlasPlaces } from './school-atlas-filter.js';
import { getFavoriteSchools, readFavorites, toggleFavorite, updateFavoriteButton } from './school-favorites.js';

const $ = id => document.getElementById(id);
const make = (tag, text) => Object.assign(document.createElement(tag), {textContent: text});
const domestic = school => school.region.startsWith('中国');
const placeLabel = s => (s.region === '中国内地' ? '中国 · ' : '') + s.area.name;
const local = language.startsWith('zh');
const groups = local ? ['国内高校', '海外高校'] : ['China', 'International'];
const data = async name => {
  const response = await fetch('/static/data/' + name + '.json');
  if (!response.ok) throw Error(name);
  return response.json();
};

export function fillPicker(picker, schools) {
  picker.replaceChildren();
  groups.forEach((label, i) => {
    const group = document.createElement('optgroup');
    group.label = label;
    for (const school of schools.filter(s => domestic(s) === !i)) {
      const suffix = i ? ' · ' + areaName(school) : '';
      group.append(new Option(schoolName(school) + suffix, school.id));
    }
    picker.append(group);
  });
}

function source(label, url) {
  const link = make('a', label + ' ↗');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener';
  return link;
}

function art(school, country, photo, full) {
  const figure = document.createElement('figure');
  figure.className = 'atlas-art weave-' + country.pattern;
  figure.style.setProperty('--tone', country.hue);
  const caption = make('figcaption', placeLabel(school) + ' · 地区纹样');
  figure.dataset.mark = school.id.toUpperCase();
  const mark = make('span', school.id.toUpperCase());
  mark.className = 'atlas-mark';
  mark.setAttribute('aria-hidden', 'true');
  figure.append(mark, caption);
  // Cards use a small local thumbnail that loads lazily; the profile page keeps the full local photo.
  const src = full ? photo?.local || photo?.url : photo?.thumb || photo?.local;
  if (src) {
    const img = new Image();
    img.alt = school.name + ' · ' + photo.caption;
    img.loading = full ? 'eager' : 'lazy';
    img.decoding = 'async';
    img.onload = () => caption.replaceChildren(source(photo.author + ' · ' + photo.license, photo.page));
    img.onerror = () => img.remove();
    img.src = src;
    figure.prepend(img);
  }
  return figure;
}

async function atlas() {
  const [schools, profiles, countries, photos, i18n] = await Promise.all([
    fetch('/campus/schools').then(r => r.json()), data('school-profiles'), data('countries'), data('school-photos'),
    data('school-profiles-i18n')
  ]);
  const column = language.startsWith('zh') ? 0 : {ja: 2, ko: 3}[language.slice(0, 2)] ?? 1;
  const label = key => i18n.labels[key][column];
  const tongue = ['zh', 'en', 'ja', 'ko'][column];
  const country = s => countries[domestic(s) ? '中国' : s.area.name];
  if ($('school-profile')) {
    const s = schools.find(item => item.id === location.pathname.split('/').pop());
    const c = country(s);
    const profile = profiles[s.id];
    const entry = i18n.schools[s.id];
    const countryText = i18n.countries[domestic(s) ? '中国' : s.area.name];
    const info = make('div', '');
    let fact = profile.fact || label('unverified');
    let note = '';
    if (tongue !== 'zh' && entry) {
      fact = i18n.labels.kind[entry.kind][column] + ' · ' + (entry.kind === 'motto' || entry.kind === 'style' ?
        (entry.original === entry[tongue] ? entry.original : entry.original + ' (' + entry[tongue] + ')') : entry[tongue]);
      if (entry.kind === 'motto' || entry.kind === 'style') note = label('gloss_note');
    } else if (tongue !== 'zh') {
      fact = profile.fact || label('unverified');
      note = label('zh_only');
    }
    info.append(make('h2', label('title')), make('p', fact));
    if (note) info.append(make('small', note));
    if (photos[s.id]) info.append(source(label('photo') + ' · ' + photos[s.id].caption, photos[s.id].page));
    const place = tongue === 'zh' || !countryText ? placeLabel(s) : (s.region === '中国内地' ? 'China · ' : '') + areaName(s);
    const spoken = tongue !== 'zh' && countryText ? countryText.language[tongue] : c.language;
    const landmark = tongue !== 'zh' && countryText ? countryText.feature[tongue] : c.feature;
    info.append(make('h3', place + ' · ' + spoken), make('p', label('local_time') + ' ' +
      new Intl.DateTimeFormat(language, {timeZone:s.area.zone,hour:'2-digit',minute:'2-digit'}).format(new Date()) +
      ' · ' + s.area.zone), make('p', label('country_feature') + ' · ' + landmark));
    const refs = make('nav','');
    if (profile.source) refs.append(source(label('ref_school'), profile.source));
    refs.append(source(label('ref_lang'), c.reference), source(label('ref_feature'), c.source), source(label('ref_zone'), 'https://www.iana.org/time-zones'));
    info.append(refs);
    $('school-profile').replaceChildren(art(s,c,photos[s.id],true),info);
    return;
  }
  const translated = new Set(Object.keys(i18n.schools));
  $("coverage").textContent = `中英日韩四语档案 ${translated.size} / ${schools.length} 所。图书馆时段与校历分别核实，缺少官方依据的项目标为“未核实”。`;
  const region = $('continent'), place = $('country'), query = $('lookup');
  const mySchoolsEl = $('my-schools');
  const favButtons = new Map();

  function syncCardFavButtons(favIds) {
    const activeSet = new Set(favIds);
    for (const [id, entry] of favButtons.entries()) {
      updateFavoriteButton(entry.btn, {
        schoolLabel: entry.label,
        favorited: activeSet.has(id.toLowerCase()),
      });
    }
  }

  function renderMySchools() {
    if (!mySchoolsEl) return;
    const favIds = readFavorites(globalThis.localStorage);
    const saved = getFavoriteSchools(schools, favIds);

    const head = make('div', '');
    head.className = 'my-schools-head';
    const title = make('h2', '我的学校');
    title.id = 'my-schools-title';
    const count = make('span', `${saved.length} 所`);
    count.className = 'my-schools-count';
    head.append(title, count);

    if (!saved.length) {
      const empty = make('p', '还没有收藏的学校，点击下方学校旁的星标即可加入。');
      empty.className = 'my-schools-empty';
      mySchoolsEl.replaceChildren(head, empty);
      return;
    }

    const list = make('ul', '');
    list.className = 'my-schools-list';
    list.setAttribute('role', 'list');
    for (const s of saved) {
      const li = make('li', '');
      li.className = 'my-school-chip';
      const link = make('a', s.name);
      link.href = '/campus/' + s.id + '?lang=' + encodeURIComponent(language);
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'fav-star-btn my-school-unfav';
      rmBtn.dataset.schoolId = s.id;
      updateFavoriteButton(rmBtn, { schoolLabel: s.name, favorited: true });
      rmBtn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const { ids } = toggleFavorite(globalThis.localStorage, s.id);
        syncCardFavButtons(ids);
        renderMySchools();
      };
      li.append(link, rmBtn);
      list.append(li);
    }
    mySchoolsEl.replaceChildren(head, list);
  }

  const unique = values => [...new Set(values)];
  unique(schools.map(s=>s.region)).forEach(x=>region.add(new Option(x,x)));
  function updatePlaces() {
    const prevPlace = place.value;
    const options = listAtlasPlaces(schools, region.value);
    place.length = 1;
    options.forEach(x => place.add(new Option(x, x)));
    place.value = options.includes(prevPlace) ? prevPlace : '';
    render();
  }
  function clearSearch() {
    query.value = '';
    region.value = '';
    place.value = '';
    updatePlaces();
    query.focus();
  }
  function render() {
    const list = filterAtlasSchools(schools, {
      query: query.value,
      region: region.value,
      place: place.value,
    });
    const favSet = new Set(readFavorites(globalThis.localStorage));
    favButtons.clear();
    $('total').textContent = list.length + ' / ' + schools.length + ' 所';
    const results = $('results');
    results.replaceChildren();
    if (!list.length) {
      const empty = make('div', '');
      empty.className = 'atlas-empty';
      empty.setAttribute('role', 'status');
      const msg = make('p', '没有找到匹配的学校');
      const btn = make('button', '清空搜索');
      btn.type = 'button';
      btn.id = 'atlas-clear-search';
      btn.className = 'atlas-clear-btn';
      btn.onclick = clearSearch;
      empty.append(msg, btn);
      results.append(empty);
      return;
    }
    groups.forEach((_,i)=>{
      const items = list.filter(s=>domestic(s)===!i);
      if (!items.length) return;
      const grid = make('div','');
      grid.className = 'atlas-grid';
      results.append(make('h2', (i ? '海外高校' : '国内高校') + ' · ' + items.length),grid);
      for (const s of items) {
        const card = make('article','');
        card.dataset.schoolId = s.id;
        const link = make('a',s.name);
        link.href = '/campus/' + s.id + '?lang=' + encodeURIComponent(language);
        const metaRow = make('div', '');
        metaRow.className = 'atlas-card-meta';
        metaRow.append(make('small',s.area.name + ' · ' + s.id.toUpperCase() + (translated.has(s.id) ? ' · 四语档案' : '')));
        const favBtn = document.createElement('button');
        favBtn.type = 'button';
        favBtn.className = 'fav-star-btn atlas-fav-btn';
        favBtn.dataset.schoolId = s.id;
        updateFavoriteButton(favBtn, {
          schoolLabel: s.name,
          favorited: favSet.has(s.id.toLowerCase()),
        });
        favBtn.onclick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          const { ids } = toggleFavorite(globalThis.localStorage, s.id);
          syncCardFavButtons(ids);
          renderMySchools();
        };
        favButtons.set(s.id, { btn: favBtn, label: s.name });
        metaRow.append(favBtn);
        const text = make('div','');
        text.append(metaRow,link,make('p',s.english_name));
        card.append(art(s,country(s),photos[s.id],false),text);
        grid.append(card);
      }
    });
  }
  $('filters').onsubmit = e => e.preventDefault();
  $('filters').onreset = () => setTimeout(updatePlaces);
  query.oninput = place.onchange = render;
  region.onchange = updatePlaces;
  renderMySchools();
  updatePlaces();
}

if ($('atlas') || $('school-profile')) atlas().catch(() => {
  ($('total') || $('school-profile')).textContent = '资料暂时无法加载，请刷新页面。';
});
