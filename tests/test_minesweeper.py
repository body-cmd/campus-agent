from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app


def test_minesweeper_game_route_serves_local_vendored_bundle():
    client = TestClient(app)
    res = client.get("/games/minesweeper")
    assert res.status_code == 200
    body = res.text
    assert "/static/vendor/emoji-minesweeper/game.js" in body
    assert "google-analytics" not in body
    assert "serviceWorker" not in body
    assert "prefers-reduced-motion: reduce" in body
    assert Path("static/vendor/emoji-minesweeper/LICENSE").is_file()
