from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app


def test_tetris_game_route_serves_local_vendored_bundle():
    client = TestClient(app)
    res = client.get("/games/tetris")
    assert res.status_code == 200
    body = res.text
    assert "/static/vendor/canvas-tetris/js/tetris.js" in body
    assert "/static/vendor/canvas-tetris/js/controller.js" in body
    assert "/static/vendor/canvas-tetris/js/render.js" in body
    assert "prefers-reduced-motion: reduce" in body
    assert Path("static/vendor/canvas-tetris/LICENSE.md").is_file()
