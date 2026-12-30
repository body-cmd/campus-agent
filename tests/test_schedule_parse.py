import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
BELL_SCHEDULES = json.loads((Path(__file__).parents[1] / "static/data/bell-schedules.json").read_text())


def test_verified_bell_schedules_have_https_sources():
    assert len([s for s in BELL_SCHEDULES.values() if s["verified"]]) >= 5
    for code, entry in BELL_SCHEDULES.items():
        if entry["verified"]:
            assert entry["source"].startswith("https://"), code
            assert len(entry["periods"]) >= 11, code
            for start, end in entry["periods"]:
                assert start < end, (code, start, end)
        else:
            assert entry["periods"] == [], code


@pytest.mark.parametrize("body", [b"invalid", b'{"text":"private"}', b"x" * 1048577])
def test_retired_schedule_endpoint(body):
    response = client.post("/planner/parse-schedule", content=body)
    assert response.status_code == 410
    assert "private" not in response.text


def test_raw_body_bounded_before_json():
    large = b"x" * (1024 * 1024 + 1)
    for data in (large, iter([large])):
        assert client.post("/chat", content=data, headers={"content-type": "application/json"}).status_code == 413
