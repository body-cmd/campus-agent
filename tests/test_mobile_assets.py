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
            assert (out / src.split('?')[0].lstrip('/')).is_file(), src
    assert not (assets / 'planner-account.js').exists()
    assert 'localStorage' in (out / 'courses.js').read_text()
    assert '/api/' not in (assets / 'competitions.js').read_text()
    assert len(json.loads((assets / 'data/competitions.json').read_text())['events']) == 185
    geo = re.search(r"dataURL = '/([^']+)'", (assets / 'map.js').read_text())[1]
    assert json.loads((out / geo).read_text())['features']
    for name in ('maplibre-gl-csp.js', 'maplibre-gl-csp-worker.js'):
        assert (assets / 'vendor/maplibre' / name).is_file()


def test_android_local_shell():
    import xml.etree.ElementTree as ET
    from mobile.build_assets import HERE

    shell = HERE / 'src-tauri'
    config = json.loads((shell / 'tauri.conf.json').read_text())
    assert config['identifier'] == 'com.bodycmd.campusagent'
    assert config['productName'] == '工大口袋'
    assert config['build'] == {'frontendDist': '../frontend-dist'}
    assert "script-src 'self';" in config['app']['security']['csp']
    xml = ET.parse(shell / 'gen/android/app/src/main/AndroidManifest.xml')
    android = '{http://schemas.android.com/apk/res/android}'
    assert xml.find('application').get(android + 'allowBackup') == 'false'
    assert [p.get(android + 'name') for p in xml.findall('uses-permission')] == [
        'android.permission.INTERNET', 'android.permission.ACCESS_NETWORK_STATE'
    ]
    # Android startup rejects 16-bit PNG channels as twice the expected RGBA length.
    icon = (shell / 'icons/icon.png').read_bytes()
    assert icon[12:16] == b'IHDR' and icon[24:26] == bytes([8, 6])
