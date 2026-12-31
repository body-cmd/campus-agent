const colors = {land:'#dce4d3', water:'#d7e4e6', road:'#fffaf0', building:'#e9e1d3', edge:'#cfc5b5', selected:'#c4472d'};

function layer({properties:p, geometry:g}) {
  if (p.kind === 'building') return 'building';
  if (p.kind === 'place') return 'place';
  if (p.kind === 'campus') return 'boundary';
  if (p.kind === 'context') return 'context';
  if (p.kind === 'highway' && g.type.includes('Line')) return 'road';
  if (p.natural === 'water' || p.landuse === 'reservoir') return 'water';
  if (['wood','grassland'].includes(p.natural) || ['grass','forest','recreation_ground'].includes(p.landuse)
    || ['pitch','garden','park','track'].includes(p.leisure)) return 'land';
}

export function render(data, rows, select, engine, worker) {
  const host = document.querySelector('#map'), labels = document.querySelector('#labels');
  const ids = new Map(rows.map(r => [r.id,r]));
  const features = [];
  for (const item of data.features) {
    const group = layer(item);
    if (group) features.push({type:'Feature',geometry:item.geometry, id:features.length,
      properties:{group,key:item.id}});
  }
  const index = new Map(features.map(f => [f.properties.key,f.id]));
  const boundary = features.find(f => f.properties.group === 'boundary').geometry;
  const coords = boundary.coordinates.flat(boundary.type === 'Polygon' ? 1 : 2);
  const xs = coords.map(p => p[0]), ys = coords.map(p => p[1]);
  const west = Math.min(...xs), east = Math.max(...xs), south = Math.min(...ys), north = Math.max(...ys);
  const bounds = [[west,south],[east,north]];
  let current, map, ready=false, fallback=false, previous, timer;
  const light = matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.deviceMemory <= 4 || navigator.hardwareConcurrency <= 4;
  function annotate() {
    if (!ready || fallback) return;
    const boxes = [], nodes = [];
    for (const row of [current,...rows]) {
      if (!row || (row === current && nodes.length)) continue;
      if (row !== current && row.kind === 'place' && map.getZoom() < 17) continue;
      const {x,y} = map.project(row.label);
      const w = row.name.length * 7 + 5;
      if (x<w || x>host.clientWidth-w || y<14 || y>host.clientHeight-32 ||
          boxes.some(b => Math.abs(b.x-x)<b.w+w && Math.abs(b.y-y)<24)) continue;
      boxes.push({x,y,w});
      const node = document.createElement('span');
      node.textContent = row.name;
      node.style.left = x+'px';
      node.style.top = y+'px';
      nodes.push(node);
      if (nodes.length >= (light ? 12 : 42)) break;
    }
    labels.replaceChildren(...nodes);
  }
  function focus(row) {
    current = row;
    if (fallback) {
      host.querySelector('.selected')?.classList.remove('selected');
      if (row) host.querySelector('[data-id="'+row.id+'"]')?.classList.add('selected');
    } else if (ready) {
      if (previous != null) map.removeFeatureState({source:'campus',id:previous},'selected');
      previous = index.get(row?.id);
      if (row) {
        map.setFeatureState({source:'campus',id:previous},{selected:true});
        map.easeTo({center:row.label,zoom:17.5,duration:light ? 0 : 300});
      } else map.fitBounds(bounds,{padding:38,duration:0});
      annotate();
    }
  }
  function simple() {
    if (fallback) return;
    fallback = true;
    clearTimeout(timer);
    labels.replaceChildren();
    map?.remove();
    host.replaceChildren();
    try {
      const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
      const project = ([x,y]) => [(x-west)*920000,(north-y)*1000000];
      svg.setAttribute('viewBox',[-35,-35,(east-west)*920000+70,(north-south)*1000000+70].join(' '));
      for (const {properties:{group,key},geometry:g} of features) {
        if (!['building','boundary','place'].includes(group)) continue;
        const point = group === 'place';
        const node = document.createElementNS(svg.namespaceURI,point?'circle':'path');
        if (point) {
          const [x,y] = project(g.coordinates);
          node.setAttribute('cx',x); node.setAttribute('cy',y); node.setAttribute('r',32);
        } else {
          const rings = g.type === 'Polygon' ? g.coordinates : g.coordinates.flat();
          node.setAttribute('d',rings.map(r => 'M'+r.map(project).join('L')+'Z').join(''));
          node.setAttribute('fill-rule','evenodd');
        }
        node.setAttribute('fill',group === 'boundary' ? 'none' : point ? '#4b4238' : colors.building);
        node.setAttribute('stroke','#948877');
        node.setAttribute('stroke-width',10);
        if (ids.has(key)) {
          node.dataset.id = key;
          node.onclick = () => select(key);
        }
        svg.append(node);
      }
      host.append(svg);
      focus(current);
    } catch {
      host.closest('.frame').classList.add('directory-only');
      host.textContent = '简图不可用，请使用地点目录';
    }
  }
  function init() {
    if (fallback) return;
    try {
      const gl = window.maplibregl;
      gl.setWorkerUrl(worker);
      const selected = ['boolean',['feature-state','selected'],false];
      const layers = [];
      const add = (group,type,paint) => layers.push({id:group+'-'+type,type,source:'campus',
        filter:['==',['get','group'],group], paint});
      for (const key of ['land','water','context']) add(key,'fill',{'fill-color':colors[key] || colors.building});
      add('road','line',{'line-color':colors.road,'line-width':['interpolate',['linear'],['zoom'],14,1,18,8]});
      add('boundary','line',{'line-color':'#847963','line-width':1.5,'line-dasharray':[4,3]});
      add('building','fill',{'fill-color':['case',selected,colors.selected,colors.building]});
      add('building','line',{'line-color':colors.edge,'line-width':1});
      add('place','circle',{'circle-color':['case',selected,colors.selected,'#4b4238'],'circle-radius':['case',selected,8,4]});
      map = new gl.Map({container:host,bounds,fitBoundsOptions:{padding:38},maxZoom:20,
        dragRotate:false,maxPitch:0,attributionControl:false,style:{version:8,
          sources:{campus:{type:'geojson',data:{type:'FeatureCollection',features}}},
          layers:[{id:'paper',type:'background',paint:{'background-color':'#f5f0e7'}},...layers]}});
      map.touchZoomRotate.disableRotation();
      map.addControl(new gl.NavigationControl({showCompass:false}));
      map.on('webglcontextlost',simple);
      map.on('load',() => {
        clearTimeout(timer);
        ready=true;
        focus(current);
        map.on('movestart',() => labels.replaceChildren());
        map.on('moveend',annotate);
        map.on('resize',annotate);
      });
      map.on('click',event => {
        const hit = map.queryRenderedFeatures(event.point,{layers:['building-fill','place-circle']})
          .find(f => ids.has(f.properties.key));
        if (hit) select(hit.properties.key);
      });
    } catch { simple(); }
  }
  timer = setTimeout(simple,12000);
  const script = document.createElement('script');
  script.src = engine;
  script.onload = init;
  script.onerror = simple;
  document.head.append(script);
  return {focus};
}
