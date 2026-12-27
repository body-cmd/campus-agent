import asyncio
import httpx
from collections import deque
from app import main, campus_context


def test_bad_weather_shapes_are_unavailable(monkeypatch):
    monkeypatch.setattr(campus_context._weather_cache, "get", lambda _: None)
    async def check(payload):
        transport = httpx.MockTransport(lambda req: httpx.Response(200, json=payload))
        async with httpx.AsyncClient(transport=transport) as client:
            result = await campus_context._fetch_weather("gdut", client)
            assert result["status"] == "unavailable"
    for payload in ([], {"current": ["bad"]}):
        asyncio.run(check(payload))


def test_expired_keys_swept_from_both_limiters(monkeypatch):
    monkeypatch.setattr(main, "_next_sweep", 0)
    for name in ("_chat_requests", "_parse_requests"):
        monkeypatch.setattr(main, name, {"old": deque([1]), "live": deque([199])})
    main._expire_request_keys(200)
    assert list(main._chat_requests) == list(main._parse_requests) == ["live"]


def test_sqlite_busy_returns_retryable_failure(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    from app import accounts
    monkeypatch.setenv("CAMPUS_DB_PATH", str(tmp_path / "locked.db"))
    connect = accounts.sqlite3.connect
    monkeypatch.setattr(accounts.sqlite3, "connect", lambda path: connect(path, timeout=0.01))
    with accounts._database() as db:
        db.execute("BEGIN IMMEDIATE")
        response = TestClient(main.app, base_url="https://aid.example.test").get("/api/aid/all")
        assert response.status_code == 503
        assert response.headers["Retry-After"] == "2"
        assert db.execute("SELECT count(*) FROM aid_posts").fetchone()[0] == 0
