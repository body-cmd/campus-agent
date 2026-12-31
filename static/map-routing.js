// WGS-84 great-circle distances in metres, also an admissible A* heuristic.
function metres([x,y],[u,v]) {
  const rad = Math.PI / 180;
  const a = Math.sin((v-y)*rad/2)**2 + Math.cos(y*rad)*Math.cos(v*rad)*Math.sin((u-x)*rad/2)**2;
  return 12742000 * Math.asin(Math.sqrt(a));
}

export function walker(data) {
  const graph = new Map(), places = new Map();
  const features = new Map(data.features.map(f => [f.id,f.properties]));
  function connect(a,b,steps) {
    const node = graph.get(a);
    const length = metres(node.point,graph.get(b).point);
    if (!node.edges.has(b) || !steps) node.edges.set(b,{length,steps});
  }
  for (const {properties:p,geometry} of data.features) {
    const direction = p['oneway:foot'] || 'no';
    if (!['yes','1','true','-1','no','0','false'].includes(direction)) continue;
    for (const i of p.walk_segments || []) {
      const [a,b] = p.node_ids.slice(i,i+2);
      for (const j of [i,i+1]) {
        const key = p.node_ids[j];
        if (!graph.has(key)) graph.set(key,{point:geometry.coordinates[j],edges:new Map()});
      }
      if (direction !== '-1') connect(a,b,p.highway === 'steps');
      if (!['yes','1','true'].includes(direction)) connect(b,a,p.highway === 'steps');
    }
  }
  // Resolve only explicit OSM node references. Unconnected entries stay unreachable.
  const nodeId = p => Number(p.osm_ref.split('/')[1]);
  for (const [id,p] of features) {
    if (!p.name) continue;
    if (p.kind === 'building' && p.navigable) {
      const entries = p.entrance_ids.map(k => features.get(k))
        .filter(e => e?.verified && e.building_id === id);
      if (entries.length) places.set(id,{id,name:p.name,nodes:entries.map(nodeId)});
    } else if ((p.kind === 'gate' || p.kind === 'entrance') && !p.building_id && p.verified) {
      places.set(id,{id,name:p.name,nodes:[nodeId(p)]});
    }
  }
  function route(from,to) {
    if (from === to || !places.has(from) || !places.has(to)) return null;
    const goals = places.get(to).nodes.filter(n => graph.has(n));
    if (!goals.length) return null;
    const open = new Map(), dist = new Map(), parent = new Map();
    function relax(n,d,prev) {
      if (d >= (dist.get(n) ?? Infinity)) return;
      dist.set(n,d);
      parent.set(n,prev);
      open.set(n,d + Math.min(...goals.map(g => metres(graph.get(n).point,graph.get(g).point))));
    }
    for (const n of places.get(from).nodes) if (graph.has(n)) relax(n,0,null);
    while (open.size) {
      let best = Infinity, n;
      for (const [id,f] of open) if (f < best) { n=id; best=f; }
      open.delete(n);
      if (goals.includes(n)) {
        const distance = dist.get(n);
        if (!distance) return null;
        const coordinates = [];
        let steps = false;
        for (let k=n; k!==null; k=parent.get(k)) {
          coordinates.push(graph.get(k).point);
          if (parent.get(k)!==null) steps ||= graph.get(parent.get(k)).edges.get(k).steps;
        }
        return {coordinates:coordinates.reverse(),distance,minutes:distance/data.walk_speed_m_per_min,steps};
      }
      for (const [next,edge] of graph.get(n).edges) relax(next,dist.get(n)+edge.length,n);
    }
    return null;
  }
  return {graph,places,route};
}

export function coverage(data) {
  const {graph,places,route} = walker(data);
  const buildings = data.features.filter(f => f.properties.kind==='building' && f.properties.name);
  const verified = new Set(data.features.filter(f => f.properties.kind==='entrance' && f.properties.verified)
    .map(f => f.properties.building_id));
  const edges = new Set();
  let arcs = 0;
  for (const [a,node] of graph) for (const b of node.edges.keys()) {
    edges.add(Math.min(a,b)+'/'+Math.max(a,b));
    arcs++;
  }
  return {named:buildings.length, verified:buildings.filter(b => verified.has(b.id)).length,
    nodes:graph.size,edges:edges.size,arcs,
    reachable:buildings.filter(b => [...places.keys()].some(id => route(id,b.id))).length};
}
