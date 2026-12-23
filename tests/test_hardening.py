import asyncio
import json
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from app import llm, llm_guard, main
from app.main import app, reset_chat_rate_limit

ROOT = Path(__file__).resolve().parent.parent
client = TestClient(app)


@pytest.fixture(autouse=True)
def _reset_guards():
    reset_chat_rate_limit()
    llm_guard.reset_llm_guard()
    yield
    reset_chat_rate_limit()
    llm_guard.reset_llm_guard()


def test_security_headers_on_root_health_and_https():
    resp = client.get("/")
    assert resp.status_code == 200
    csp = resp.headers["content-security-policy"]
    assert "default-src 'self'" in csp
    assert "frame-ancestors 'self'" in csp
    assert "frame-src 'none'" in csp
    assert resp.headers["x-content-type-options"] == "nosniff"
    assert resp.headers["referrer-policy"] == "strict-origin-when-cross-origin"
    assert resp.headers["x-frame-options"] == "SAMEORIGIN"
    assert "permissions-policy" in resp.headers
    assert "strict-transport-security" not in resp.headers

    https_resp = client.get("/health", headers={"x-forwarded-proto": "https"})
    assert https_resp.status_code == 200
    assert "max-age=31536000" in https_resp.headers["strict-transport-security"]


def test_global_llm_guard_concurrency_and_daily_budget(monkeypatch):
    async def run():
        llm_guard.reset_llm_guard(max_concurrency=1, daily_budget=2)
        async with llm_guard.llm_guard.slot():
            with pytest.raises(llm_guard.LLMGuardError) as exc:
                async with llm_guard.llm_guard.slot():
                    pass
            assert exc.value.reason == "concurrency"
        async with llm_guard.llm_guard.slot():
            pass
        # Budget (2) is now exhausted for today.
        with pytest.raises(llm_guard.LLMGuardError) as exc:
            async with llm_guard.llm_guard.slot():
                pass
        assert exc.value.reason == "budget"
        # Next UTC day resets the counter.
        tomorrow = datetime.now(timezone.utc).date() + timedelta(days=1)
        monkeypatch.setattr(llm_guard.LLMGuard, "_today", staticmethod(lambda: tomorrow))
        async with llm_guard.llm_guard.slot():
            pass

    asyncio.run(run())


def test_chat_falls_back_to_local_when_guard_blocks(monkeypatch):
    monkeypatch.setattr(llm, "API_KEY", "test-key")
    monkeypatch.setattr(main, "API_KEY", "test-key")
    llm_guard.reset_llm_guard(max_concurrency=1, daily_budget=0)
    with TestClient(app) as tc:
        resp = tc.post("/chat", json={"message": "广工官网", "school": "gdut"})
        assert resp.status_code == 200
        frames = [json.loads(line[6:]) for line in resp.text.splitlines() if line.startswith("data: {")]
        assert frames and frames[0]["content"]
        assert frames[1]["sources"][0]["url"].startswith("https://")


def test_jittered_backoff_stays_within_expected_band(monkeypatch):
    delays = []

    async def sleep(seconds):
        delays.append(seconds)

    class DummyClient:
        async def send(self, request, stream=True):
            return httpx.Response(503)

    monkeypatch.setattr(llm.asyncio, "sleep", sleep)
    with pytest.raises(llm.LLMError):
        asyncio.run(llm._send_with_retry(DummyClient(), httpx.Request("POST", "https://example.test")))
    assert len(delays) == 3
    for base, actual in zip((0.5, 2.0, 8.0), delays):
        assert base * 0.8 <= actual <= base * 1.2


def test_ci_workflow_and_rag_integrity_gate():
    ci = (ROOT / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8")
    assert "gitleaks/gitleaks-action" in ci
    assert "scripts/check_rag_integrity.py" in ci
    assert "scripts/check_eval_gate.py" in ci
    proc = subprocess.run([sys.executable, str(ROOT / "scripts" / "check_rag_integrity.py")],
                          cwd=ROOT, text=True, capture_output=True)
    assert proc.returncode == 0, proc.stderr
    assert "gdut_chunks=45" in proc.stdout and "pdf_chunks=320" in proc.stdout
