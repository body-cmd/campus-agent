from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app


def test_commitment_game_route_serves_local_vendored_bundle():
    client = TestClient(app)
    res = client.get("/games/commitment")
    assert res.status_code == 200
    body = res.text
    assert "/static/games-commitment.js" in body
    assert "娱乐，不作准" in body
    assert "prefers-reduced-motion: reduce" in body
    assert Path("static/vendor/commitment/LICENSE").is_file()
    assert Path("static/vendor/commitment/commit_messages.txt").is_file()
