"""Tests for campus-agent: tools, demo mode, and the HTTP API.

Run:  pip install -r requirements-dev.txt && pytest
No API key needed — everything here runs in demo mode.
"""
from __future__ import annotations

import os

os.environ.pop("DEEPSEEK_API_KEY", None)  # force demo mode

from fastapi.testclient import TestClient  # noqa: E402

from app.llm import demo_reply, run_tool_call  # noqa: E402
from app.main import app  # noqa: E402
from app.tools import calculator, get_time  # noqa: E402


# --- calculator ---

def test_calculator_basic():
    assert calculator("128*46") == "5888"
    assert calculator("(1+2)*3") == "9"
    assert calculator("-5+3") == "-2"
    assert calculator("10/4") == "2.5"


def test_calculator_rejects_code():
    assert "could not parse" in calculator("__import__('os').system('echo hi')")
    assert "could not parse" in calculator("open('/etc/passwd').read()")


def test_calculator_pow_bomb_is_stopped():
    # 9**9**9 must return quickly with an error, never hang.
    result = calculator("9**9**9")
    assert "too large" in result


def test_calculator_garbage():
    assert "could not parse" in calculator("hello")
    assert calculator("1+" * 150) == "expression too long"


# --- get_time / demo mode ---

def test_get_time_has_offset():
    value = get_time()
    assert "T" in value and ("+" in value or value.endswith("Z"))


def test_demo_reply_runs_tools():
    reply = demo_reply("现在几点了？再算 128*46")
    assert "get_time" in reply
    assert "5888" in reply


def test_demo_reply_no_tool_match():
    assert "try asking" in demo_reply("hello there")


def test_run_tool_call():
    assert run_tool_call("calculator", '{"expression": "2+3"}') == "5"
    assert run_tool_call("nope", "{}").startswith("unknown tool")
    assert "not valid JSON" in run_tool_call("calculator", "not json")


# --- HTTP API ---

def test_health_demo_mode():
    with TestClient(app) as client:
        data = client.get("/health").json()
    assert data["status"] == "ok"
    assert data["mode"] == "demo"
    assert data["llm_configured"] is False


def test_chat_streams_sse():
    with TestClient(app) as client:
        resp = client.post("/chat", json={"message": "算一下 128*46"})
    assert resp.status_code == 200
    assert "5888" in resp.text
    assert "[DONE]" in resp.text


def test_chat_rejects_blank_message():
    with TestClient(app) as client:
        assert client.post("/chat", json={"message": ""}).status_code == 422
        assert client.post("/chat", json={"message": "   "}).status_code == 422
        assert client.post("/chat", json={"message": "x" * 4001}).status_code == 422


def test_index_serves_web_ui():
    with TestClient(app) as client:
        resp = client.get("/")
    assert resp.status_code == 200
    assert "campus-agent" in resp.text
