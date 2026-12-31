"""Cross-runtime account compatibility against an isolated SQLite database."""
import os
import subprocess
from contextlib import contextmanager
from urllib.parse import urlsplit

import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import app


@contextmanager
def rust_server():
    binary = os.getenv("CAMPUS_RUST_BIN")
    if not binary:
        pytest.skip("Set CAMPUS_RUST_BIN to the compiled Rust executable")
    with subprocess.Popen([binary, "account", "0"], stdout=subprocess.PIPE, text=True) as process:
        try:
            endpoint = urlsplit(process.stdout.readline().strip())
            assert endpoint.hostname == "127.0.0.1"
            yield f"http://{endpoint.netloc}"
        finally:
            process.terminate()
            process.wait(timeout=10)


def test_shared_sessions(tmp_path, monkeypatch):
    monkeypatch.setenv("CAMPUS_DB_PATH", str(tmp_path / "accounts.sqlite3"))
    with rust_server() as origin, TestClient(app, base_url=origin, client=("127.0.0.1", 4040)) as py, \
            httpx.Client(base_url=origin, trust_env=False, timeout=30) as rust:
        base = "/api/account"
        headers = {"Origin": origin}
        user = {"username": "alice"}
        credentials = {"username": "ALICE", "password": "  Géométrie 密码🧭  "}
        for client in [rust, py]:
            assert client.get("/account").status_code == 200
            assert client.get(base + "/sessions").status_code == 401
            assert client.post(base + "/register", json=credentials).status_code == 403
            client.headers.update(headers)
        assert py.post(base + "/register", json=credentials).json() == user
        assert rust.post(base + "/login", json=credentials).json() == user
        assert rust.get(base + "/sessions").json() == {**user, "others": 1}
        assert py.get(base + "/sessions").json() == {**user, "others": 1}
        assert rust.post(base + "/logout-others", json={"username": "bob"}).status_code == 409
        assert py.get(base).json() == user
        assert rust.post(base + "/logout-others", json=user).json() == {**user, "others": 0}
        assert py.get(base).json() == {"username": None}
        py.cookies.update(rust.cookies)
        assert py.get(base).json() == user
        assert py.get("/api/planner").json()["username"] == "alice"
        assert py.post(base + "/logout", json=user).status_code == 200
        assert rust.get(base).json() == {"username": None}
        bob = {**credentials, "username": "bob"}
        assert rust.post(base + "/register", json=bob).json() == {"username": "bob"}
        assert py.post(base + "/login", json=bob).json() == {"username": "bob"}
        assert py.post(base + "/logout-others", json=user).status_code == 409
        assert py.post(base + "/logout-others", json={"username": "bob"}).json()["others"] == 0
        assert rust.get(base + "/sessions").status_code == 401
        assert rust.post(base + "/login", json=bob).status_code == 200
        assert rust.post(base + "/logout", json=user).status_code == 409
        assert rust.post(base + "/logout", json={"username": "bob"}).status_code == 200
        assert rust.get(base).json() == {"username": None}
        assert rust.post(base + "/register", json=bob).status_code == 409
        assert rust.post(base + "/login", json={**bob, "password": "incorrect-password"}).status_code == 401
        assert rust.post(base + "/login", json={"blob": "x" * 8192}).status_code == 413
        for _ in range(13):
            response = rust.post(base + "/login", json={})
            if response.status_code == 429:
                break
        assert response.status_code == 429
        assert int(response.headers["retry-after"]) > 0
        assert response.headers["cache-control"] == "no-store"


def test_shared_planner(tmp_path, monkeypatch):
    from concurrent.futures import ThreadPoolExecutor

    monkeypatch.setenv("CAMPUS_DB_PATH", str(tmp_path / "planner.sqlite3"))
    with rust_server() as origin, TestClient(app, base_url=origin, client=("127.0.0.1", 4040)) as py, \
            httpx.Client(base_url=origin, trust_env=False, timeout=30) as rust:
        url = "/api/planner/mit/deadlines"
        assert rust.get("/api/planner").status_code == 401
        assert rust.put(url, json={}).status_code == 403
        py.headers.update({"Origin": origin})
        rust.headers.update({"Origin": origin})
        assert rust.put(url, json={}).status_code == 401
        assert py.post("/api/account/register", json={"username":"alice","password":"school-test-password"}).is_success
        rust.cookies.update(py.cookies)
        task = dict(id="abc", title="物理", category="考试", dueDate="", completed=False)
        body = dict(username="alice", revision=0, items=[task])
        assert rust.put("/api/planner/mit/timetable", json=body).status_code == 404
        assert rust.put(url, json=body, headers={"Origin":"https://example.org"}).status_code == 403
        assert rust.put(url, json={**body,"username":"bob"}).status_code == 409
        assert rust.put(url, json={**body,"items":[task,task]}).status_code == 400
        assert rust.put(url, json={**body,"items":[{**task,"completed":1}]}).status_code == 400
        with ThreadPoolExecutor(2) as pool:
            responses = list(pool.map(lambda c:c.put(url, json=body), [rust,py]))
        winner, conflict = sorted(responses, key=lambda r:r.status_code)
        assert winner.status_code == 200 and conflict.status_code == 409
        assert conflict.json()["current"] == winner.json()
        assert rust.put(url, json=body).json()["current"] == winner.json()
        assert rust.put(url, json={**body,"revision":1,"items":[]}).json()["revision"] == 2
        for scope,section,items in [
            ("personal","bookmarks",["https://www.mit.edu/"]),
            ("pku","deadlines",[dict(id="t", title="测试", category="考试", dueDate="2028-02-29", completed=False)]),
        ]:
            assert rust.put(f"/api/planner/{scope}/{section}",json={**body,"items":items}).is_success
        def snapshots(client):
            response = client.get("/api/planner")
            assert response.headers["cache-control"] == "no-store"
            return {(r["scope"],r["section"]):r for r in response.json()["sections"]}
        assert snapshots(rust) == snapshots(py)
        assert py.post("/api/account/logout", json={"username":"alice"}).is_success
        assert rust.put(url,json=body).status_code == 401
