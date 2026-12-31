import {walker} from './map-routing.js';
import {directory, search} from './map-search.js';
import {render} from './map-view.js';

const $ = selector => document.querySelector(selector);
const unknown = '暂未核实';
const dataURL = '/static/data/gdut-map/campus.7d8d5df71b52b058.geojson';
const vendor = '/static/vendor/maplibre/';
const engine = vendor + 'maplibre-gl-csp.js';
const worker = vendor + 'maplibre-gl-csp-worker.js';

// First visit can precede SW activation. Warm the complete map, including its HTML.
if ('serviceWorker' in navigator) navigator.serviceWorker.ready.then(reg => {
  const channel = new MessageChannel();
  channel.port1.onmessage = e => {
    if (e.data) $('#offline').textContent = '离线地图已就绪';
    channel.port1.close();
  };
  reg.active.postMessage({type:'cache-map', dataURL}, [channel.port2]);
});

function button(title, action) {
  const node = document.createElement('button');
  node.textContent = title;
  node.onclick = action;
  return node;
}

async function start() {
  const response = await fetch(dataURL);
  if (!response.ok) throw Error('map data');
  const data = await response.json();
  $('time').textContent = data.snapshot_at.slice(0,10);
  const rows = directory(data.features);
  const find = id => rows.find(row => row.id === id);
  let category = '全部', current, view;
  const {places,route} = walker(data);
  const start = $('#start'), end = $('#end');
  for (const node of [start,end]) {
    node.add(new Option(places.size ? '请选择地点' : '暂无已核实入口',''));
    for (const place of places.values()) node.add(new Option(place.name,place.id));
    node.disabled = !places.size;
    node.onchange = () => setRoute(start.value,end.value);
  }
  function setRoute(from,to) {
    const params = new URLSearchParams();
    if (from) params.set('from',from);
    if (to) params.set('to',to);
    location.hash = params.toString();
  }
  $('#swap').onclick = () => setRoute(end.value,start.value);
  $('#clear').onclick = () => setRoute('','');
  $('#share').onclick = async () => {
    const url = new URL(location.href);
    url.hash = new URLSearchParams({from:start.value,to:end.value});
    try {
      await navigator.clipboard.writeText(url.href);
      $('#distance').textContent += ' · 已复制';
    } catch { window.prompt('请复制路线链接',url.href); }
  };
  function itinerary(params) {
    const a = params.get('from'), b = params.get('to');
    start.value = places.has(a) ? a : '';
    end.value = places.has(b) ? b : '';
    const result = route(a,b);
    if (a || b) $('#walk').open = true;
    $('#share').disabled = !result;
    $('#swap').disabled = !start.value && !end.value;
    $('#distance').textContent = result
      ? Math.round(result.distance)+' 米 · 预计步行 '+Math.ceil(result.minutes)+' 分钟'+(result.steps?' · 含台阶':'')
      : (a && b) ? '无可用路径，请以现场通行为准。'
      : places.size ? '请选择两个已核实的地点。' : '入口待核实，暂无可用路径。';
    view?.path(result?.coordinates);
  }
  const input = $('input');
  input.disabled = false;
  function list() {
    const matches = search(rows,input.value,category);
    $('#status').textContent = matches.length ? matches.length + ' 个地点' : '未找到地点，请换个关键词';
    $('#results').replaceChildren(...matches.map(row => {
      const node = button(row.name, () => select(row.id));
      const small = document.createElement('small');
      small.textContent = row.category;
      node.append(small);
      node.setAttribute('aria-current', String(current?.id === row.id));
      return node;
    }));
    return matches;
  }
  for (const label of ['全部','教学','宿舍','食堂','图书馆','体育馆','店铺','其他']) {
    const node = button(label, () => {
      category = label;
      for (const item of $('#filters').children) item.setAttribute('aria-pressed',String(item === node));
      list();
    });
    node.setAttribute('aria-pressed',String(label === category));
    $('#filters').append(node);
  }
  input.oninput = list;
  $('form').onsubmit = e => {
    e.preventDefault();
    const first = list()[0];
    if (first) select(first.id);
  };
  function select(id) {
    const params = new URLSearchParams(location.hash.slice(1));
    params.set('place',id);
    if (find(id)) location.hash = params.toString();
    if (current?.id === id) view?.focus(current);
  }
  function state() {
    const params = new URLSearchParams(location.hash.slice(1));
    const from = find(params.get('from')), to = find(params.get('to'));
    current = find(params.get('place')) || to || from;
    $('#card').hidden = !current;
    list();
    view?.focus(current);
    itinerary(params);
    if (!current) return;
    $('#card h2').textContent = current.name;
    const fields = {
      '类别':current.category, '已核实入口':current.entrances.map(e => e.name || '已核实').join('、'),
      '说明':current.description, '关联餐饮与店铺':current.related.join('、'), '业务核查':current.verified_at
    };
    $('dl').replaceChildren();
    for (const [label,value] of Object.entries(fields)) {
      const dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = label;
      dd.textContent = value || unknown;
      $('dl').append(dt,dd);
    }
    for (const key of ['from','to']) {
      const node = $('#'+key);
      node.hidden = node.disabled = !places.has(current.id);
      node.onclick = () => {
        params.delete('place');
        params.set(key,current.id);
        location.hash = params.toString();
      };
    }
    $('#hint').textContent = [from && '起点 '+from.name, to && '终点 '+to.name,
      places.has(current.id) ? '' : '入口待核实，暂不可导航'].filter(Boolean).join(' · ');
    $('aside').scrollTop = 0;
  }
  $('#copy').onclick = async () => {
    try {
      const url = new URL(location.href);
      url.hash = 'place=' + current.id;
      await navigator.clipboard.writeText(url.href);
      $('#hint').textContent = '已复制地点链接';
    } catch { $('#hint').textContent = '请复制地址栏中的链接'; }
  };
  $('#close').onclick = () => { history.replaceState(null,'',location.pathname); state(); };
  $('#reset').onclick = () => { $('#close').click(); view?.focus(null); };
  window.addEventListener('hashchange',state);
  state();
  view = render(data, rows, select, engine, worker);
  view.focus(current);
  itinerary(new URLSearchParams(location.hash.slice(1)));
}
start().catch(() => { $('#status').textContent = '地图数据未能载入，请联网后刷新。'; });
