from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app


def test_xlegex_game_route_serves_local_vendored_bundle():
    client = TestClient(app)
    res = client.get("/games/xlegex")
    assert res.status_code == 200
    body = res.text
    assert "/static/vendor/xlegex/assets/index.b2b973cb.js" in body
    assert "/static/vendor/xlegex/assets/index.338b321b.css" in body
    assert "hm.baidu.com" not in body
    assert "chenxch.github.io" not in body
    assert "prefers-reduced-motion: reduce" in body
    assert Path("static/vendor/xlegex/LICENSE").is_file()
