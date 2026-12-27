import json
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app import llm, main
from app.main import app, reset_chat_rate_limit
from app.schedule_parse import (
    BELL_SCHEDULES,
    ParseScheduleRequest,
    ParsedCourse,
    parse_schedule_rules,
)

ROOT = Path(__file__).resolve().parent.parent
client = TestClient(app)


@pytest.fixture(autouse=True)
def _clean_limits(monkeypatch):
    reset_chat_rate_limit()
    monkeypatch.setattr(llm, "API_KEY", "")
    yield
    reset_chat_rate_limit()


def test_schema_forbids_extra_fields_and_invalid_times():
    with pytest.raises(ValidationError):
        ParseScheduleRequest.model_validate({"text": "周一 08:00-09:00 数学", "password": "secret"})
    with pytest.raises(ValidationError):
        ParsedCourse.model_validate({"name": "Bad", "weekday": 1, "start": "10:00", "end": "09:00"})
    with pytest.raises(ValidationError):
        ParsedCourse.model_validate({"name": "Bad", "weekday": 8, "start": "09:00", "end": "10:00"})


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


def test_schedule_parse_eval_cases():
    cases = [
        json.loads(line)
        for line in (ROOT / "eval" / "schedule_parse_cases.jsonl").read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    assert len(cases) >= 8
    for case in cases:
        resp = client.post("/planner/parse-schedule", json={
            "text": case["text"],
            "school": case["school"],
            "existing": case["existing"],
        })
        assert resp.status_code == 200, case["id"]
        data = resp.json()
        assert data["persisted"] is False and data["mode"] == "rules", case["id"]
        assert len(data["candidates"]) == case["expect_count"], (case["id"], data)
        codes = {w["code"] for w in data["warnings"]}
        for expected in case["expect_warnings"]:
            assert expected in codes, (case["id"], expected, codes)
        for forbidden in case["forbid_warnings"]:
            assert forbidden not in codes, (case["id"], forbidden, codes)
        if "expect_parities" in case:
            assert [c["parity"] for c in data["candidates"]] == case["expect_parities"], case["id"]
        if "expect_times" in case:
            assert [[c["start"], c["end"]] for c in data["candidates"]] == case["expect_times"], case["id"]


def test_parse_schedule_rejects_credential_text():
    resp = client.post("/planner/parse-schedule", json={"text": "password=123456\n周一 08:00-09:00 高数"})
    assert resp.status_code == 200
    data = resp.json()
    assert data["candidates"] == [] and data["warnings"]


def test_parse_schedule_llm_success_and_fallback(monkeypatch):
    monkeypatch.setattr(llm, "API_KEY", "test-key")
    good_payload = {
        "choices": [{
            "message": {
                "content": json.dumps({
                    "candidates": [{
                        "name": "编译原理",
                        "weekday": 2,
                        "start": "19:00",
                        "end": "20:35",
                        "location": "教三201",
                        "parity": "all",
                        "weeks": "1-16周",
                        "source_line": "周二 19:00-20:35 编译原理 教三201",
                        "confidence": "high",
                    }]
                })
            }
        }]
    }
    monkeypatch.setattr(
        app.state, "http",
        httpx.AsyncClient(transport=httpx.MockTransport(lambda req: httpx.Response(200, json=good_payload))),
        raising=False,
    )
    ok = client.post("/planner/parse-schedule", json={"text": "周二 19:00-20:35 编译原理 教三201"})
    assert ok.status_code == 200
    body = ok.json()
    assert body["mode"] == "llm" and body["persisted"] is False
    assert body["candidates"][0]["name"] == "编译原理"
    assert "evening_class" in {w["code"] for w in body["warnings"]}

    monkeypatch.setattr(
        app.state, "http",
        httpx.AsyncClient(transport=httpx.MockTransport(lambda req: httpx.Response(503, text="down"))),
        raising=False,
    )
    fb = client.post("/planner/parse-schedule", json={"text": "周二 19:00-20:35 编译原理 @教三201"})
    assert fb.status_code == 200
    fb_body = fb.json()
    assert fb_body["mode"] == "rules" and fb_body["candidates"][0]["name"] == "编译原理"
    assert "fallback_rules" in {w["code"] for w in fb_body["warnings"]}


def test_parse_schedule_rate_limit(monkeypatch):
    monkeypatch.setattr(main, "PARSE_RATE_LIMIT_PER_MINUTE", 2)
    for _ in range(2):
        assert client.post("/planner/parse-schedule", json={"text": "周一 08:00-09:00 高数"}).status_code == 200
    blocked = client.post("/planner/parse-schedule", json={"text": "周一 08:00-09:00 高数"})
    assert blocked.status_code == 429 and blocked.headers["Retry-After"] == "60"


def test_non_object_model_response_falls_back(monkeypatch):
    monkeypatch.setattr(llm, "API_KEY", "test-key")
    reply = {"choices": [{"message": {"content": "[]"}}]}
    transport = httpx.MockTransport(lambda req: httpx.Response(200, json=reply))
    monkeypatch.setattr(app.state, "http", httpx.AsyncClient(transport=transport), raising=False)
    result = client.post("/planner/parse-schedule", json={"text": "周二 19:00-20:35 编译原理 @教三201"})
    assert result.json()["mode"] == "rules" and result.json()["candidates"]


def test_reverse_existing_slot_is_serializable_422():
    slot = dict(name="x", weekday=1, start="11:00", end="10:00")
    response = client.post("/planner/parse-schedule", json={"text": "x", "existing": [slot]})
    assert response.status_code == 422 and response.json()["detail"][0]["loc"] == ["existing", 0]


@pytest.mark.parametrize("path", ["/chat", "/planner/parse-schedule"])
def test_raw_body_bounded_before_json(path):
    large = b"x" * (1024 * 1024 + 1)
    for data in (large, iter([large])):
        assert client.post(path, content=data, headers={"content-type": "application/json"}).status_code == 413
