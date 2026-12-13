import pytest
from fastapi.testclient import TestClient
from app.main import app

ORIGIN = "https://example.test"
HEADERS = {"Origin": ORIGIN}
PATH = "/api/campus/pku"


@pytest.fixture
def clients(tmp_path, monkeypatch):
    monkeypatch.setenv("CAMPUS_DB_PATH", str(tmp_path / "test.db"))
    visitors = [TestClient(app, base_url=ORIGIN) for _ in range(3)]
    for client, name in zip(visitors, ["alice", "bob"]):
        assert client.post("/api/account/register", headers=HEADERS,
                           json={"username": name, "password": "test-entry-0022"}).is_success
    yield visitors
    for client in visitors:
        client.close()


def rows(client, path=PATH, month="2026-12"):
    return client.get(path, params={"month": month}).json()["entries"]


def post(client, kind, name="alice", path=PATH, **kwargs):
    return client.post(path, headers=HEADERS, json={
        "username": name, "kind": kind, "body": "校园活动", "day": "2026-12-13", **kwargs,
    })


def test_directory_and_private_journals(clients):
    alice, bob, guest = clients
    schools = guest.get("/campus/schools").json()
    assert [s["id"] for s in schools[:5]] == ["tsinghua","pku","fudan","sjtu","zju"]
    assert all(s["services"]["library"].startswith("https://") for s in schools)
    assert guest.get("/campus").status_code == 200
    assert post(alice,"journal").status_code == 201
    assert len(rows(alice)) == 1
    assert rows(bob) == rows(guest) == rows(alice,month="2027-01") == []
    assert post(bob,"event","bob").status_code == 201
    assert rows(guest)[0]["kind"] == "event"
    assert rows(alice,"/api/campus/mit") == []


def test_replies_and_ownership(clients):
    alice, bob, guest = clients
    topic = post(alice,"topic").json()["id"]
    assert post(guest,"topic").status_code == 401
    assert post(bob,"topic").status_code == 409
    assert post(bob,"reply","bob",parent=topic,path="/api/campus/mit").status_code == 404
    assert post(bob,"reply","bob",parent=topic).status_code == 201
    assert len(rows(guest)) == 2
    remove = f"{PATH}/{topic}/remove"
    assert bob.post(remove,headers=HEADERS).status_code == 404
    assert alice.post(remove).status_code == 403
    assert alice.post(remove,headers=HEADERS).is_success
    assert rows(guest) == []
    assert post(alice,"event",day="2026-02-29").status_code == 400
    assert post(alice,"topic",body=" ").status_code == 400
    assert post(alice,"topic",path="/api/campus/unknown").status_code == 404
