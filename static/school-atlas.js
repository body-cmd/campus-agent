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
  const [schools, profiles, countries, photos] = await Promise.all([
    fetch('/campus/schools').then(r => r.json()), data('school-profiles'), data('countries'), data('school-photos')
  ]);
  const country = s => countries[domestic(s) ? '中国' : s.area.name];
  if ($('school-profile')) {
    const s = schools.find(item => item.id === location.pathname.split('/').pop());
    const c = country(s);
    const profile = profiles[s.id];
    const info = make('div', '');
    info.append(make('h2', '校园一瞥'), make('p', profile.fact || '高校特色未核实'));
    if (photos[s.id]) info.append(source('图片资料 · ' + photos[s.id].caption, photos[s.id].page));
    const place = placeLabel(s);
    info.append(make('h3', place + ' · ' + c.language), make('p', '当地时间 ' +
      new Intl.DateTimeFormat('zh-CN', {timeZone:s.area.zone,hour:'2-digit',minute:'2-digit'}).format(new Date()) +
      ' · ' + s.area.zone), make('p', '国家文化地标 · ' + c.feature));
    const refs = make('nav','');
    if (profile.source) refs.append(source('学校资料', profile.source));
    refs.append(source('语言', c.reference), source('文化地标', c.source), source('时区', 'https://www.iana.org/time-zones'));
    info.append(refs);
    $('school-profile').replaceChildren(art(s,c,photos[s.id],true),info);
    return;
  }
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
        text.append(make('small',s.area.name + ' · ' + s.id.toUpperCase()),link,make('p',s.english_name));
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
