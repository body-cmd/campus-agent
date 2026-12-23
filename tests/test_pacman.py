from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app


def test_pacman_game_route_serves_local_vendored_bundle():
    client = TestClient(app)
    res = client.get("/games/pacman")
    assert res.status_code == 200
    body = res.text
    assert "/static/vendor/pacman/static/script/game.js" in body
    assert "/static/vendor/pacman/static/script/index.js" in body
    assert "passer-by.com" not in body
    assert "stat.js" not in body
    assert "prefers-reduced-motion: reduce" in body
    assert Path("static/vendor/pacman/LICENSE").is_file()
