from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app


def test_2048_game_route_serves_local_vendored_bundle():
    client = TestClient(app)
    res = client.get("/games/2048")
    assert res.status_code == 200
    body = res.text
    assert "/static/vendor/2048/js/game_manager.js" in body
    assert "/static/vendor/2048/style/main.css" in body
    assert "prefers-reduced-motion: reduce" in body
    assert Path("static/vendor/2048/LICENSE.txt").is_file()
