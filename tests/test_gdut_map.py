import hashlib
import json
import re

import pytest
from shapely.geometry import shape

from scripts import build_gdut_map as compiler


@pytest.fixture(scope='module')
def features():
    return compiler.build()['features']


def test_rebuild_matches_release(features):
    payload = compiler.encode(compiler.build())
    assert json.loads(payload)['features'] == json.loads(compiler.encode(features))
    slug = hashlib.sha256(payload).hexdigest()[:16]
    assert (compiler.OUT / f'campus.{slug}.geojson').read_bytes() == payload


def test_snapshot_baseline(features):
    main = [f['properties'] for f in features if f['properties']['kind'] == 'building']
    parts = [f['properties'] for f in features if f['properties']['kind'] == 'part']
    assert (len(main), len(parts)) == (109, 34)
    assert sum(bool(b['name']) for b in main) == 78
    assert sum(bool(b['levels']) for b in main) == 99
    assert all(b['height_source'] == ('levels' if b['levels'] else 'unknown') for b in main)
    assert all(b['height_m'] is None for b in main if not b['levels'])
    assert all(not b['searchable'] and not b['navigable'] for b in main if b['name'] is None)
    assert all(p['parent_id'] in {b['id'] for b in main} for p in parts)
    for f in features:
        assert shape(f['geometry']).is_valid
        if 'node_ids' in f['properties']:
            assert len(f['properties']['node_ids']) == len(f['geometry']['coordinates'])


def test_identity_and_entrances(features):
    rows = {f['id']: f['properties'] for f in features}
    assert len(rows) == len(features)
    for key, row in rows.items():
        if 'id' not in row:
            continue
        assert re.fullmatch(r'gdut-dxc-[begp]-\d+', key)
        if row['kind'] in ('gate', 'entrance'):
            assert row['verified'] is False
        if row['kind'] in ('building', 'part'):
            assert not row['navigable']
            assert all(rows[e]['building_id'] == key for e in row['entrance_ids'])
            assert all(rows[p]['osm_ref'] == row['osm_ref'] for p in row['food_refs'])


def test_food_excludes_neighbor_canteens(features):
    campus = shape(next(f['geometry'] for f in features if f['properties']['kind'] == 'campus'))
    places = [f for f in features if f['properties']['kind'] == 'place']
    assert all(campus.covers(shape(f['geometry'])) for f in places)
    assert {f['properties']['osm_ref'] for f in places if f['properties']['category'] == 'canteen'} == {
        'way/316015566', 'way/316015568', 'relation/18802514'}


def test_height_priority():
    assert compiler.height({'height': '12 m', 'building:levels': '2'}, 3.9, 15) == (12, 'height')
    assert compiler.height({'building:levels': '2'}, 3.9, 15) == (7.8, 'levels')
    assert compiler.height({}, 3.9, 15) == (15, 'override')
    assert compiler.height({}, 3.9) == (None, 'unknown')


def test_walk_segments_do_not_bridge_barriers_or_restricted_roads():
    from shapely.geometry import LineString, Polygon
    campus = Polygon([(0, 0), (4, 0), (4, 4), (0, 4)])
    line = LineString([(0, 1), (1, 1), (2, 1), (3, 1), (5, 1)])
    geo = {
        'way/1': ({'barrier': 'wall'}, LineString([(1.5, 0), (1.5, 2)])),
        'way/2': ({'building': 'yes'}, Polygon([(2.1, 0), (2.9, 0), (2.9, 2), (2.1, 2)])),
    }
    allowed = compiler.walking_filter(geo, campus, [])
    assert allowed({'highway': 'footway'}, line) == [0]
    for extra in [{'access': 'private'}, {'foot': 'no'}, {'indoor': 'yes'}, {'highway': 'construction'}]:
        assert not allowed({'highway': 'footway', **extra}, line)
