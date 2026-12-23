from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app


def test_wheel_game_route_serves_local_vendored_bundle():
    client = TestClient(app)
    res = client.get("/games/wheel")
    assert res.status_code == 200
    body = res.text
    assert "/static/vendor/spin-wheel/spin-wheel-iife.js" in body
    assert "/static/games-wheel.js" in body
    assert "娱乐，不作准" in body
    assert "prefers-reduced-motion: reduce" in body
    assert Path("static/vendor/spin-wheel/LICENSE").is_file()
