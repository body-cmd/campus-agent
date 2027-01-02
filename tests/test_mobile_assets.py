import json
import re

from mobile.build_assets import build


def test_android_assets_are_self_contained(tmp_path):
    out = tmp_path / 'bundle'
    build(out)
    assets = out / 'static'
    for page in ('index', 'timetable', 'map', 'competitions'):
        html = (out / f'{page}.html').read_text()
        assert 'register.js' not in html
        for src in re.findall(r'(?:src|href)="(/[^"]+)"', html):
            assert (out / src.lstrip('/')).is_file(), src
    assert not (assets / 'planner-account.js').exists()
    assert 'localStorage' in (out / 'courses.js').read_text()
    assert '/api/' not in (assets / 'competitions.js').read_text()
    assert len(json.loads((assets / 'data/competitions.json').read_text())['events']) == 185
    geo = re.search(r"dataURL = '/([^']+)'", (assets / 'map.js').read_text())[1]
    assert json.loads((out / geo).read_text())['features']
    for name in ('maplibre-gl-csp.js', 'maplibre-gl-csp-worker.js'):
        assert (assets / 'vendor/maplibre' / name).is_file()
