from fastapi.testclient import TestClient

from app.main import app


def test_map_shell_and_local_assets():
    with TestClient(app) as client:
        page = client.get('/map')
        assert page.status_code == 200
        assert '© OpenStreetMap contributors · ODbL' in page.text
        assert 'maplibre' not in client.get('/').text
        for name in ('map.js', 'map-view.js', 'map-search.js', 'vendor/maplibre/maplibre-gl-csp-worker.js'):
            assert client.get('/static/' + name).status_code == 200
