import { areaName, language, normalizeSchoolQuery, schoolKeywords, schoolName } from './i18n.js';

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
  figure.append(caption);
  if (photo && (full || photo.local)) {
    const img = new Image();
    img.alt = school.name + ' · ' + photo.caption;
    img.onload = () => {
      figure.prepend(img);
      caption.replaceChildren(source(photo.author + ' · ' + photo.license, photo.page));
    };
    img.src = photo.local || photo.url;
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
  const deep = new Set(Object.keys(i18n.schools));
  $('coverage').textContent = '已核实图书馆时段与校历、并有四语（中/英/日/韩）档案的学校：' + deep.size + ' / ' + schools.length +
    ' 所；其余学校的档案目前只有中文，开放时段和校历显示“未核实”。';
  const region = $('continent'), place = $('country'), query = $('lookup');
  const unique = values => [...new Set(values)];
  unique(schools.map(s=>s.region)).forEach(x=>region.add(new Option(x,x)));
  function updatePlaces() {
    const entries = schools.filter(s=>!region.value || s.region === region.value);
    place.length = 1;
    unique(entries.map(s=>s.area.name)).forEach(x=>place.add(new Option(x,x)));
    render();
  }
  function render() {
    const list = schools.filter(s=>(!region.value || s.region===region.value) &&
      (!place.value || place.value===s.area.name) && schoolKeywords(s).includes(normalizeSchoolQuery(query.value)));
    $('total').textContent = list.length + ' / ' + schools.length + ' 所';
    const results = $('results');
    results.replaceChildren();
    if (!list.length) results.append(make('p','没有符合条件的学校，请调整筛选。'));
    groups.forEach((_,i)=>{
      const items = list.filter(s=>domestic(s)===!i);
      if (!items.length) return;
      const grid = make('div','');
      grid.className = 'atlas-grid';
      results.append(make('h2', (i ? '海外高校' : '国内高校') + ' · ' + items.length),grid);
      for (const s of items) {
        const card = make('article','');
        const link = make('a',s.name);
        link.href = '/campus/' + s.id + '?lang=' + encodeURIComponent(language);
        const text = make('div','');
        text.append(make('small',s.area.name + ' · ' + s.id.toUpperCase() + (deep.has(s.id) ? ' · 时段已核实' : '')),link,make('p',s.english_name));
        card.append(art(s,country(s),photos[s.id],false),text);
        grid.append(card);
      }
    });
  }
  $('filters').onsubmit = e => e.preventDefault();
  $('filters').onreset = () => setTimeout(updatePlaces);
  query.oninput = place.onchange = render;
  region.onchange = updatePlaces;
  updatePlaces();
}

if ($('atlas') || $('school-profile')) atlas().catch(() => {
  ($('total') || $('school-profile')).textContent = '资料暂时无法加载，请刷新页面。';
});
