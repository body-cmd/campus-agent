"""Account and planner API behavior across independent browser sessions."""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from http.cookies import SimpleCookie
from threading import Barrier

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import accounts, main

ORIGIN = "https://planner.example.test"
HEADERS = {"Origin": ORIGIN}
PASSWORD = "  Géométrie 密码🧭  "
COURSE = {"id": "course-1", "name": "代数", "weekday": 1, "start": "09:00", "end": "10:15", "location": "教室 A"}
LEGACY_TASK = {"id": "task-1", "title": "作业 1", "dueDate": "2028-02-29", "category": "作业", "completed": False}


@pytest.fixture
def database(tmp_path, monkeypatch):
    file = tmp_path / "data" / "campus.sqlite3"
    monkeypatch.setenv("CAMPUS_DB_PATH", str(file))
    return file


def browser(app=main.app, *, base_url=ORIGIN, client=("127.0.0.1", 50000)):
    return TestClient(app, base_url=base_url, client=client)


def credentials(client, action, username, password=PASSWORD, *, headers=HEADERS):
    return client.post(f"/api/account/{action}", headers=headers, json={"username": username, "password": password})


def put_section(client, username, scope, section, revision, items, *, headers=HEADERS):
    return client.put(f"/api/planner/{scope}/{section}", headers=headers, json={
        "username": username, "revision": revision, "items": items,
    })


def snapshot(client, scope, section):
    response = client.get("/api/planner")
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    return next(state for state in response.json()["sections"] if (state["scope"], state["section"]) == (scope, section))


def assert_error(response, status, detail):
    assert response.status_code == status
    assert response.json() == {"detail": detail}
    assert response.headers["cache-control"] == "no-store"


def test_anonymous_planner_needs_session_without_initializing_database(database):
    # Exercise the router alone: the application lifespan now initializes SQLite.
    app = FastAPI()
    app.include_router(accounts.router)
    with browser(app) as client:
        assert client.get("/api/account").json() == {"username": None}
        assert_error(client.get("/api/planner"), 401, "unauthenticated")
        assert_error(put_section(client, "alice", "mit", "deadlines", 0, []), 401, "unauthenticated")
    assert not database.exists()


def test_sync_shares_sections_and_keeps_other_accounts_isolated(database):
    with browser() as phone, browser() as laptop, browser() as other:
        assert credentials(phone, "register", "Alice").json() == {"username": "alice"}
        assert credentials(laptop, "login", "ALICE").json() == {"username": "alice"}
        assert credentials(other, "register", "bob").json() == {"username": "bob"}

        assert snapshot(laptop, "personal", "timetable") == {
            "scope": "personal", "section": "timetable", "revision": 0, "items": [],
        }
        course = put_section(phone, "alice", "personal", "timetable", 0, [COURSE])
        assert course.status_code == 200
        assert snapshot(laptop, "personal", "timetable") == {
            "scope": "personal", "section": "timetable", "revision": 1, "items": [COURSE],
        }
        tasks = [LEGACY_TASK, {
            "id": "task-2", "title": "Choisir un sujet", "dueDate": "", "category": "其他",
            "completed": True, "reminderLeadDays": None,
        }]
        assert put_section(laptop, "alice", "mit", "deadlines", 0, tasks).status_code == 200
        bookmarks = ["https://www.gdut.edu.cn/", "https://www.gdut.edu.cn/info?view=all#overview"]
        assert put_section(phone, "alice", "gdut", "bookmarks", 0, bookmarks).status_code == 200
        assert snapshot(phone, "mit", "deadlines")["items"] == tasks
        assert snapshot(laptop, "gdut", "bookmarks")["items"] == bookmarks
        assert snapshot(laptop, "mit", "timetable")["revision"] == 0
        assert snapshot(laptop, "personal", "deadlines")["revision"] == 0

        assert other.get("/api/planner").json()["username"] == "bob"
        assert snapshot(other, "mit", "deadlines")["items"] == []
        assert_error(put_section(other, "alice", "mit", "deadlines", 0, tasks), 409, "account_changed")
        bob_task = LEGACY_TASK | {"title": "Bob's task"}
        assert put_section(other, "bob", "mit", "deadlines", 0, [bob_task]).status_code == 200
        assert snapshot(other, "mit", "deadlines")["items"] == [bob_task]
        assert snapshot(phone, "mit", "deadlines")["items"] == tasks


def test_concurrent_updates_preserve_the_winning_revision(database):
    with browser() as phone, browser() as laptop:
        assert credentials(phone, "register", "alice").status_code == 200
        assert credentials(laptop, "login", "alice").status_code == 200
        for client in (phone, laptop):
            assert snapshot(client, "mit", "bookmarks")["revision"] == 0

        ready = Barrier(2)

        def write(client, value):
            ready.wait(timeout=5)
            return put_section(client, "alice", "mit", "bookmarks", 0, [value])

        with ThreadPoolExecutor(max_workers=2) as threads:
            first = threads.submit(write, phone, "https://www.mit.edu/")
            second = threads.submit(write, laptop, "https://libraries.mit.edu/")
            winner, stale = sorted((first.result(), second.result()), key=lambda response: response.status_code)
        assert winner.status_code == 200
        assert stale.status_code == 409
        current = winner.json()
        assert current["revision"] == 1
        assert stale.json() == {"detail": "revision_conflict", "current": current}
        assert snapshot(laptop, "mit", "bookmarks") == current

        combined = ["https://www.mit.edu/", "https://libraries.mit.edu/"]
        assert put_section(laptop, "alice", "mit", "bookmarks", current["revision"], combined).status_code == 200
        assert snapshot(phone, "mit", "bookmarks")["items"] == combined


def test_sessions_rotate_and_logout_revokes_only_the_matching_cookie(database):
    with browser() as first, browser() as second, browser() as replay:
        registered = credentials(first, "register", "Ali.ce-1")
        assert registered.json() == {"username": "ali.ce-1"}
        cookie = next(iter(SimpleCookie(registered.headers["set-cookie"]).values()))
        assert cookie["httponly"] and cookie["secure"] and cookie["samesite"].lower() == "lax"
        assert registered.headers["cache-control"] == "no-store"
        replay.cookies.update(first.cookies)
        assert replay.get("/api/account").json() == {"username": "ali.ce-1"}
        assert_error(credentials(first, "register", "ALI.CE-1"), 409, "username_taken")
        for username in ("ali.ce-1", "unknown"):
            assert_error(credentials(first, "login", username, PASSWORD.strip()), 401, "invalid_credentials")
        assert credentials(second, "login", "ali.ce-1").status_code == 200
        assert credentials(first, "login", "ALI.CE-1").status_code == 200
        assert replay.get("/api/account").json() == {"username": None}

        assert credentials(first, "register", "bob").status_code == 200
        stale_logout = first.post("/api/account/logout", headers=HEADERS, json={"username": "ali.ce-1"})
        assert_error(stale_logout, 409, "account_changed")
        assert first.get("/api/account").json() == {"username": "bob"}
        replay.cookies.update(first.cookies)
        for _ in range(2):
            assert first.post("/api/account/logout", headers=HEADERS, json={"username": "bob"}).json() == {"username": None}
        assert_error(replay.get("/api/planner"), 401, "unauthenticated")
        assert second.get("/api/account").json() == {"username": "ali.ce-1"}


def test_restart_preserves_records_credentials_and_unexpired_sessions(database, monkeypatch):
    now = 1_800_000_000
    monkeypatch.setattr(accounts, "time", lambda: now)
    with browser() as original:
        registered = credentials(original, "register", "alice")
        cookie = next(iter(SimpleCookie(registered.headers["set-cookie"]).values()))
        expires_after = int(cookie["max-age"])
        assert put_section(original, "alice", "mit", "deadlines", 0, [LEGACY_TASK]).status_code == 200
        previous_cookies = original.cookies

    restarted = FastAPI()
    restarted.include_router(accounts.router)
    with browser(restarted) as client:
        client.cookies.update(previous_cookies)
        assert client.get("/api/account").json() == {"username": "alice"}
        assert snapshot(client, "mit", "deadlines")["items"] == [LEGACY_TASK]
        now += expires_after
        assert client.get("/api/account").json() == {"username": None}
        assert_error(client.get("/api/planner"), 401, "unauthenticated")
        assert credentials(client, "login", "alice").status_code == 200
        assert snapshot(client, "mit", "deadlines")["items"] == [LEGACY_TASK]


def test_mutations_require_exact_origin(database):
    with browser() as client:
        assert credentials(client, "register", "alice").status_code == 200
        for origin in (None, "null", "https://other.example.test", "http://planner.example.test", f"{ORIGIN}:444"):
            headers = {"Origin": origin} if origin is not None else {}
            for action in ("register", "login"):
                assert_error(credentials(client, action, "alice", headers=headers), 403, "forbidden")
            logout = client.post("/api/account/logout", headers=headers, json={"username": "alice"})
            assert_error(logout, 403, "forbidden")
            assert_error(put_section(client, "alice", "mit", "deadlines", 0, [LEGACY_TASK], headers=headers), 403, "forbidden")
        assert client.get("/api/account").json() == {"username": "alice"}
        assert snapshot(client, "mit", "deadlines")["revision"] == 0


def test_plain_http_is_available_only_to_loopback(database):
    origin = "http://127.0.0.1:8000"
    with browser(base_url=origin) as local:
        response = credentials(local, "register", "alice", headers={"Origin": origin})
        assert response.status_code == 200
        cookie = next(iter(SimpleCookie(response.headers["set-cookie"]).values()))
        assert not cookie["secure"]
        assert local.get("/api/account").json() == {"username": "alice"}
    with browser(base_url=origin, client=("192.0.2.24", 50000)) as remote:
        assert_error(remote.get("/api/account"), 403, "forbidden")
    origin = "http://planner.example.test"
    with browser(base_url=origin) as remote_host:
        headers = {"Origin": origin, "X-Forwarded-Proto": "https"}
        assert_error(credentials(remote_host, "login", "alice", headers=headers), 403, "forbidden")


def test_credential_validation_and_body_limits_keep_input_private(database):
    with browser() as client:
        for username, password in (("alice ", PASSWORD), ("爱丽丝", PASSWORD), ("alice", "short"), ("alice", "🧭" * 129)):
            assert_error(credentials(client, "register", username, password), 400, "invalid_input")
        headers = {**HEADERS, "Content-Type": "application/json"}
        invalid = b'{"username":"alice","password":"private-password\\ud800"}'
        assert_error(client.post("/api/account/register", headers=headers, content=invalid), 400, "invalid_input")
        assert_error(client.post("/api/account/register", headers=headers, content=b'{"password":"secret"'), 400, "invalid_input")
        declared = client.post("/api/account/login", headers={**headers, "Content-Length": "100000"}, content=b"{")
        assert_error(declared, 413, "payload_too_large")
        streamed = client.post("/api/account/login", headers=headers, content=(b"{" * 4096 for _ in range(10)))
        assert "content-length" not in streamed.request.headers
        assert_error(streamed, 413, "payload_too_large")
        assert credentials(client, "register", "alice", "🧭" * 12).status_code == 200


def test_rate_limit_covers_both_auth_endpoints_and_expires(database, monkeypatch):
    now = 1_800_000_000
    monkeypatch.setattr(accounts, "time", lambda: now)
    with browser() as client:
        headers = {**HEADERS, "Content-Type": "application/json"}
        for _ in range(50):
            response = client.post("/api/account/login", headers=headers, content=b"{")
            if response.status_code == 429:
                break
        assert_error(response, 429, "rate_limited")
        assert_error(credentials(client, "register", "alice"), 429, "rate_limited")
        now += int(response.headers["retry-after"])
        assert credentials(client, "register", "alice").status_code == 200


def test_planner_validates_existing_shapes_without_replacing_saved_data(database):
    with browser() as client:
        assert credentials(client, "register", "alice").status_code == 200
        assert put_section(client, "alice", "personal", "timetable", 0, [COURSE]).status_code == 200
        for change in ({"weekday": True}, {"weekday": 8}, {"start": "9:00"}, {"end": "08:00"}, {"id": "课" * 80}):
            item = COURSE | change
            assert_error(put_section(client, "alice", "personal", "timetable", 1, [item]), 400, "invalid_input")
        invalid = put_section(client, "alice", "personal", "timetable", 1, [COURSE, COURSE])
        assert_error(invalid, 400, "invalid_input")
        assert snapshot(client, "personal", "timetable")["items"] == [COURSE]
        assert_error(put_section(client, "alice", "personal", "timetable", True, [COURSE]), 400, "invalid_input")
        for change in ({"dueDate": "2027-02-29"}, {"category": ["作业"]}, {"completed": 1}, {"reminderLeadDays": True}):
            item = LEGACY_TASK | change
            assert_error(put_section(client, "alice", "mit", "deadlines", 0, [item]), 400, "invalid_input")
        for url in ("http://www.mit.edu/", "https://", "https://alice@www.mit.edu/"):
            assert_error(put_section(client, "alice", "mit", "bookmarks", 0, [url]), 400, "invalid_input")
        assert_error(put_section(client, "alice", "unknown", "bookmarks", 0, []), 404, "invalid_input")


def test_timetable_accepts_more_records_than_one_full_import(database):
    def clock(minutes):
        return f"{minutes // 60:02}:{minutes % 60:02}"

    # Put 500 imported classes alongside a previously saved class.
    courses = [
        COURSE | {"id": f"course-{index}", "weekday": index // 80 + 1,
                  "start": clock(index % 80 * 15), "end": clock((index % 80 + 1) * 15)}
        for index in range(501)
    ]
    with browser() as client:
        assert credentials(client, "register", "alice").status_code == 200
        assert put_section(client, "alice", "personal", "timetable", 0, courses).status_code == 200
        assert snapshot(client, "personal", "timetable")["items"] == courses
