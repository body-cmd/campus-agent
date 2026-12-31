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

// The compiler resolves measured height, levels and overrides. Never invent
// missing heights here. Partial upper floors share the parent's selection.
export function sceneFeatures(data) {
  const features = [];
  const parents = new Map();
  for (const item of data.features) {
    const group = layer(item);
    if (!group) continue;
    const properties = {group,key:item.id};
    if (group === 'building') {
      const {height_m:h,base_m:base} = item.properties;
      if (Number.isFinite(h) && base >= 0 && h > base) {
        Object.assign(properties,{h,base});
        parents.set(item.id,h);
      }
    }
    features.push({type:'Feature',geometry:item.geometry,id:features.length,properties});
  }
  for (const {geometry,properties:p} of data.features) {
    if (p.kind !== 'part' || !parents.has(p.parent_id)) continue;
    // Omit overlap with the solid parent, retaining any real gap above it.
    const base = Math.max(parents.get(p.parent_id),p.base_m);
    if (Number.isFinite(p.height_m) && p.height_m > base) {
      features.push({type:'Feature',geometry,id:features.length,
        properties:{group:'part',key:p.parent_id,h:p.height_m,base}});
    }
  }
  return features;
}

export function render(data, rows, select, engine, worker) {
  const host = document.querySelector('#map'), labels = document.querySelector('#labels');
  const ids = new Map(rows.map(r => [r.id,r]));
  const features = sceneFeatures(data);
  const index = new Map();
  for (const {id, properties:{key}} of features) {
    if (!index.has(key)) index.set(key,[]);
    index.get(key).push(id);
  }
  const boundary = features.find(f => f.properties.group === 'boundary').geometry;
  const coords = boundary.coordinates.flat(boundary.type === 'Polygon' ? 1 : 2);
  const xs = coords.map(p => p[0]), ys = coords.map(p => p[1]);
  const west = Math.min(...xs), east = Math.max(...xs), south = Math.min(...ys), north = Math.max(...ys);
  const bounds = [[west,south],[east,north]];
  let current, map, ready=false, fallback=false, previous, timer;
  const weak = navigator.deviceMemory <= 4 || navigator.hardwareConcurrency <= 4;
  const light = matchMedia('(prefers-reduced-motion: reduce)').matches || weak;
  const toggle = document.querySelector('#dimension');
  const notice = document.querySelector('#height-note');
  const slow = document.querySelector('#slow');
  let three = false, started, frames;
  // Sample a bounded period of actual map rendering, not idle time between gestures.
  function sample() {
    if (!three || fallback || document.hidden) {
      map.off('render',sample);
      return;
    }
    const now = performance.now();
    started ??= now;
    const elapsed = now - started;
    if (elapsed < 1000) {
      frames++;
      map.triggerRepaint();
    } else {
      map.off('render',sample);
      if (frames * 1000 / elapsed < 30) slow.hidden = false;
    }
  }
  function dimension(enabled) {
    three = enabled;
    toggle.textContent = three ? '2D' : '3D';
    toggle.setAttribute('aria-pressed',String(three));
    notice.hidden = !three;
    slow.hidden = !three || !weak;
    map.off('render',sample);
    map.setLayoutProperty('volumes','visibility',three ? 'visible' : 'none');
    map.easeTo({pitch:three ? 45 : 0,bearing:0,duration:light ? 0 : 300});
    if (three && !weak) {
      started = undefined;
      frames = 0;
      map.on('render',sample);
    }
  }
  toggle.onclick = () => dimension(!three);
  document.querySelector('#flat').onclick = () => dimension(false);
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
      for (const id of previous ?? []) map.removeFeatureState({source:'campus',id},'selected');
      previous = index.get(row?.id);
      if (row) {
        for (const id of previous) map.setFeatureState({source:'campus',id},{selected:true});
        map.easeTo({center:row.label,zoom:17.5,duration:light ? 0 : 300});
      } else map.fitBounds(bounds,{padding:38,duration:0});
      annotate();
    }
  }
  let routePoints;
  function path(points) {
    const changed = routePoints || points;
    routePoints = points;
    if (!changed) return;
    if (fallback) {
      const svg = host.querySelector('svg');
      svg?.querySelector('polyline')?.remove();
      if (!svg || !points) return;
      const line = document.createElementNS(svg.namespaceURI,'polyline');
      line.setAttribute('points',points.map(([x,y]) => [(x-west)*920000,(north-y)*1000000]).join(' '));
      line.setAttribute('fill','none');
      line.setAttribute('stroke',colors.selected);
      line.setAttribute('stroke-width',42);
      line.style.pointerEvents = 'none';
      svg.append(line);
    } else if (ready) {
      map.getSource('walk').setData({type:'FeatureCollection',features:points ?
        [{type:'Feature',properties:{},geometry:{type:'LineString',coordinates:points}}] : []});
      if (points) {
        const bounds = new window.maplibregl.LngLatBounds();
        for (const point of points) bounds.extend(point);
        map.fitBounds(bounds,{padding:55,maxZoom:18,duration:0,pitch:three ? 45 : 0});
      }
    }
  }
  function simple() {
    if (fallback) return;
    fallback = true;
    toggle.hidden = notice.hidden = slow.hidden = true;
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
      path(routePoints);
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
      layers.push({id:'volumes',type:'fill-extrusion',source:'campus',
        filter:['has','h'],layout:{visibility:'none'},paint:{
          'fill-extrusion-height':['get','h'],'fill-extrusion-base':['get','base'],
          'fill-extrusion-color':['case',selected,colors.selected,colors.building],
          'fill-extrusion-vertical-gradient':true
        }});
      add('place','circle',{'circle-color':['case',selected,colors.selected,'#4b4238'],'circle-radius':['case',selected,8,4]});
      layers.push({id:'walking',source:'walk',type:'line',layout:{'line-join':'round','line-cap':'round'},
        paint:{'line-color':colors.selected,'line-width':5}});
      map = new gl.Map({container:host,bounds,fitBoundsOptions:{padding:38},maxZoom:20,
        dragRotate:false,maxPitch:45,attributionControl:false,style:{version:8,
          sources:{walk:{type:'geojson',data:{type:'FeatureCollection',features:[]}},campus:{type:'geojson',data:{type:'FeatureCollection',features}}},
          layers:[{id:'paper',type:'background',paint:{'background-color':'#f5f0e7'}},...layers]}});
      map.touchZoomRotate.disableRotation();
      map.touchPitch.disable();
      map.keyboard.disableRotation();
      map.addControl(new gl.NavigationControl({showCompass:false}));
      map.on('webglcontextlost',simple);
      map.on('load',() => {
        clearTimeout(timer);
        ready=true;
        toggle.hidden=false;
        focus(current);
        path(routePoints);
        map.on('movestart',() => labels.replaceChildren());
        map.on('moveend',annotate);
        map.on('resize',annotate);
      });
      map.on('click',event => {
        const hit = map.queryRenderedFeatures(event.point,{layers:['volumes','building-fill','place-circle']})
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
  return {focus,path};
}
