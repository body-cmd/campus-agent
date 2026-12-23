import asyncio
import json
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from app import campus_context as cc
from app.campus import SCHOOLS
from app.main import app

ROOT = Path(__file__).resolve().parent.parent
client = TestClient(app)


@pytest.fixture(autouse=True)
def _clear_caches():
    cc.reset_context_caches()
    yield
    cc.reset_context_caches()


def test_school_coords_file_covers_all_100_without_touching_v3_files():
    coords = json.loads((ROOT / "app" / "school_coords.json").read_text(encoding="utf-8"))
    assert set(coords) == set(SCHOOLS)
    assert len(coords) == 100
    for sid, entry in coords.items():
        if entry["verified"]:
            assert -90 <= entry["lat"] <= 90, sid
            assert -180 <= entry["lon"] <= 180, sid
            assert entry["source"].startswith("https://"), sid
        else:
            assert entry["lat"] is None and entry["lon"] is None, sid


def test_campus_context_weather_cache_and_attribution(monkeypatch):
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url)
        return httpx.Response(200, json={
            "timezone": "Asia/Shanghai",
            "current": {"temperature_2m": 16.5, "weather_code": 0, "wind_speed_10m": 4.2},
        })

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as mock:
            first = await cc.campus_context("gdut", mock)
            second = await cc.campus_context("gdut", mock)
            return first, second

    first, second = asyncio.run(run())
    assert len(calls) == 1, "second call must hit TTL cache"
    assert first["weather"]["status"] == "ok"
    assert first["weather"]["temperature_c"] == 16.5
    assert first["weather"]["condition"] == "clear"
    assert first["weather"]["cached"] is False
    assert second["weather"]["cached"] is True
    assert "CC BY 4.0" in first["weather"]["attribution"]
    assert first["weather"]["fetched_at"].endswith("Z")
    assert 1800 <= first["weather"]["ttl_seconds"] <= 3600
    assert first["news"]["last_checked"].endswith("Z")


def test_campus_context_endpoint_handles_unknown_and_upstream_failure(monkeypatch):
    assert client.get("/campus/context/no-such-school").status_code == 404

    def fail(request: httpx.Request) -> httpx.Response:
        return httpx.Response(503)

    monkeypatch.setattr(
        app.state, "http",
        httpx.AsyncClient(transport=httpx.MockTransport(fail)),
        raising=False,
    )
    resp = client.get("/campus/context/pku")
    assert resp.status_code == 200
    data = resp.json()
    assert data["school_id"] == "pku"
    assert data["weather"]["status"] == "unavailable"
    assert "CC BY 4.0" in data["weather"]["attribution"]
    assert data["coords"]["verified"] is True
