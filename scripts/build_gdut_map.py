"""Offline GDUT map compiler. See data/gdut/map/README.md."""
import gzip
import hashlib
import json
from pathlib import Path

from pyproj import Transformer
from shapely.geometry import mapping
from shapely import LineString, Point, Polygon, make_valid, get_parts, orient_polygons
from shapely.ops import polygonize, unary_union
from shapely import transform, STRtree, prepare

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data/gdut/map"
OUT = ROOT / "static/data/gdut-map"
project = Transformer.from_crs(4326, 32649, always_xy=True).transform
inverse = Transformer.from_crs(32649, 4326, always_xy=True).transform


def read(name):
    return json.loads((DATA / name).read_bytes())


def ref(e):
    return f"{e['type']}/{e['id']}"


def polygons(g):
    return unary_union([p for p in get_parts(make_valid(g)) if p.geom_type in ('Polygon', 'MultiPolygon')])


def geometries(raw):
    nodes = {e['id']: (e['lon'], e['lat']) for e in raw if e['type'] == 'node'}
    ways = {e['id']: LineString([nodes[n] for n in e['nodes']]) for e in raw if e['type'] == 'way'}

    def rings(e, role):
        lines = [ways[m['ref']] for m in e['members'] if m['type'] == 'way' and m['role'] == role]
        return unary_union(list(polygonize(lines)))

    result = {}
    for e in raw:
        t = e.get('tags', {})
        if not t:
            continue
        if e['type'] == 'node':
            geom = Point(nodes[e['id']])
        elif e['type'] == 'way':
            geom = ways[e['id']]
            if geom.is_ring and (t.get('area') == 'yes' or not ('highway' in t or 'barrier' in t or 'waterway' in t)):
                geom = polygons(Polygon(geom))
        elif t.get('type') == 'multipolygon':
            geom = polygons(rings(e, 'outer').difference(rings(e, 'inner')))
        else:
            continue
        if not geom.is_empty:
            result[ref(e)] = (t, geom)
    return result


def food(campus):
    groups = json.loads((ROOT / "app/nearby_food.json").read_bytes())['schools']['gdut']['categories']
    rows = {}
    for key, items in groups.items():
        for item in items:
            point = Point(item['lon'], item['lat'])
            if campus.covers(point):
                source = item['osm_url'].split('openstreetmap.org/')[1]
                rows[source] = (key, item['name'], point)
    return rows


def height(tags, rate, override=None):
    for source, value in [('height', tags.get('height')), ('levels', tags.get('building:levels')),
                          ('override', override)]:
        try:
            n = float(str(value).removesuffix('m').strip())
        except ValueError:
            continue
        if 0 < n < float('inf'):
            return round(n * rate if source == 'levels' else n, 2), source
    return None, 'unknown'


def walking_filter(geo, campus, entries):
    """Only original, unbroken outdoor road segments; never snap to nearby ways."""
    verified = {e['osm_ref'] for e in entries if e['verified']}
    barriers, interiors = [], []
    for ref_id, (tags, geom) in geo.items():
        if tags.get('building') not in (None, 'roof') or tags.get('natural') == 'water':
            interiors.append(geom)
        if tags.get('barrier') not in (None, 'kerb', 'bollard') and ref_id not in verified:
            barriers.append(geom)
        if geom.geom_type == 'Point' and (tags.get('foot') in ('private', 'no') or
                tags.get('access') in ('private', 'no') or ('entrance' in tags and ref_id not in verified)):
            barriers.append(geom)
    walls, areas = STRtree(barriers), STRtree(interiors)
    prepare(campus)

    def segments(tags, line):
        if tags.get('highway') not in ('footway', 'path', 'steps', 'pedestrian', 'service', 'residential',
                                       'living_street', 'unclassified'):
            return []
        if (tags.get('access', 'yes') not in ('yes', 'public', 'permissive') or
                tags.get('foot', 'yes') not in ('yes', 'designated', 'permissive') or
                tags.get('indoor', 'no') != 'no' or tags.get('area') == 'yes' or
                'construction' in tags or 'access:conditional' in tags or 'foot:conditional' in tags):
            return []
        valid = []
        for i, (a, b) in enumerate(zip(line.coords, list(line.coords)[1:])):
            edge = LineString([a, b])
            if a == b or not campus.covers(edge) or len(walls.query(edge, predicate='intersects')):
                continue
            if any(edge.relate_pattern(interiors[j], 'T********') for j in areas.query(edge)):
                continue
            valid.append(i)
        return valid
    return segments


def build():
    meta = read('metadata.json')
    snapshot = json.loads(gzip.decompress((DATA / 'snapshots' / meta['snapshot']).read_bytes()))
    stamp = snapshot['osm3s']['timestamp_osm_base']
    if not stamp.startswith(meta['snapshot_date']) or snapshot.get('remark'):
        raise ValueError('Snapshot date or response invalid')
    geo = geometries(snapshot['elements'])
    nodes = {ref(e): e['nodes'] for e in snapshot['elements'] if e['type'] == 'way'}
    campus = geo[meta['relation']][1]
    extent = transform(transform(campus, project, interleaved=False).buffer(meta['buffer_m']),
                       inverse, interleaved=False)
    rates, overrides = read('height-rules.json'), read('overrides.json')
    buildings, entries, places = read('buildings.json'), read('entrances.json'), read('places.json')
    foods = food(campus)
    records = buildings + entries + places
    ids = {row['id'] for row in records}
    if len(ids) != len(records) or ids.intersection(meta['retired_ids']):
        raise ValueError('Duplicate or retired ID')
    by_id = {row['id']: row for row in records}
    objects = {row['osm_ref']: row for row in buildings}
    expected = {r for r, (t, x) in geo.items() if ('building' in t or 'building:part' in t) and campus.covers(x)}
    if set(objects) != expected or len(objects) != len(buildings) or set(overrides) - ids:
        raise ValueError(f'Review changed building references: {set(objects) ^ expected}')
    if {p['osm_ref'] for p in places} != set(foods):
        raise ValueError('Review campus food changes')
    features = []

    def add(key, kind, geom, **props):
        if geom.is_empty or not geom.is_valid:
            raise ValueError(key)
        features.append(dict(type='Feature', id=key, geometry=mapping(orient_polygons(geom)),
                             properties=dict(kind=kind, **props)))

    add(meta['relation'], 'campus', campus)
    for row in buildings:
        key, r = row['id'], row['osm_ref']
        t, x = geo[r]
        kind = 'part' if 'building:part' in t else 'building'
        if x.geom_type not in ('Polygon', 'MultiPolygon'):
            raise ValueError(r)
        parent = row['parent_id']
        if parent and (kind != 'part' or not geo[by_id[parent]['osm_ref']][1].covers(x)):
            raise ValueError(key)
        if row['searchable'] and not row['name']:
            raise ValueError(key)
        for pid in row['food_refs'] + row['shop_refs']:
            if by_id[pid]['osm_ref'] != r:
                raise ValueError('Food must match the exact OSM reference')
        for eid in row['entrance_ids']:
            if by_id[eid]['building_id'] != key:
                raise ValueError(eid)
        primary = row['primary_entrance_id']
        if primary and primary not in row['entrance_ids']:
            raise ValueError(primary)
        rate = rates[row['category']]
        h, source = height(t, rate, overrides.get(key, {}).get('height_m'))
        base = float(t.get('min_height', float(t.get('building:min_level', 0)) * rate))
        if h is not None and not 0 <= base < h:
            raise ValueError(key)
        add(key, kind, x, **row, levels=t.get('building:levels'), height_m=h, base_m=round(base, 2),
            height_source=source, height_estimated=source == 'levels', label=list(x.representative_point().coords[0]),
            navigable=bool(primary and by_id[primary]['verified'] and row['status'] == '正常'))
    for row in entries:
        t, x = geo[row['osm_ref']]
        owner = row['building_id']
        if not campus.covers(x) or (owner and row['id'] not in by_id[owner]['entrance_ids']):
            raise ValueError(row['id'])
        if row['verified'] and not row['verified_at']:
            raise ValueError('Missing verification date')
        add(row['id'], 'entrance' if 'entrance' in t else 'gate', x, **row)
    for row in places:
        category, name, point = foods[row['osm_ref']]
        add(row['id'], 'place', point, **row, category=category, name=name)
    walk = walking_filter(geo, campus, entries)
    keep = 'highway foot access surface layer bridge tunnel barrier oneway:foot steps area natural landuse leisure waterway'.split()
    for r, (t, x) in sorted(geo.items()):
        if r in objects or r == meta['relation'] or not extent.intersects(x):
            continue
        kind = next((k for k in ['building', 'highway', 'barrier', 'waterway', 'natural', 'landuse', 'leisure'] if k in t), None)
        if kind:
            # Never align the original node IDs to clipped/split line coordinates.
            topology = {}
            if kind == 'highway' and r in nodes and x.geom_type == 'LineString' and extent.covers(x):
                topology['node_ids'] = nodes[r]
                topology['walk_segments'] = walk(t, x)
            add(r, 'context' if kind == 'building' else kind, x if topology else x.intersection(extent), **topology,
                **{k: t[k] for k in keep if k in t})
    speed = json.loads((ROOT / 'app/nearby_food.json').read_bytes())['walk_speed_m_per_min']
    return dict(type='FeatureCollection', walk_speed_m_per_min=speed, snapshot_at=stamp, attribution=meta['attribution'],
                features=features)


def encode(data):
    return json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()


if __name__ == '__main__':
    payload = encode(build())
    digest = hashlib.sha256(payload).hexdigest()
    OUT.mkdir(parents=True, exist_ok=True)
    target = OUT / f'campus.{digest[:16]}.geojson'
    target.write_bytes(payload)
    print(target.name, digest)
