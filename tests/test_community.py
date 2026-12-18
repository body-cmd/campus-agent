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


def test_listing_lifecycle_and_permissions(clients):
    alice, bob, guest = clients
    listing = {"category": "exchange", "title": "普通话", "detail": "English"}
    entry = post(alice, "topic", listing=listing).json()["id"]
    [item] = rows(guest)
    assert all(item[key] == value for key, value in listing.items())
    assert not item["closed"]
    assert not rows(bob, "/api/campus/mit")
    path = f"{PATH}/{entry}/listing"
    data = {"username": "alice", "closed": True}
    assert guest.post(path, headers=HEADERS, json=data).status_code == 401
    assert bob.post(path, headers=HEADERS, json=data).status_code == 409
    assert bob.post(path, headers=HEADERS, json=dict(data, username="bob")).status_code == 404
    assert alice.post(path.replace("pku", "mit"), headers=HEADERS, json=data).status_code == 404
    assert alice.post(path, headers=HEADERS, json=dict(data, closed="false")).status_code == 400
    assert alice.post(path, headers=HEADERS, json=data).is_success
    assert rows(guest)[0]["closed"]
    assert post(bob,"reply","bob",parent=entry).status_code == 404
    assert alice.post(path, headers=HEADERS, json=dict(data, closed=False)).is_success
    assert post(bob,"reply","bob",parent=entry).status_code == 201
    assert flag(bob,entry).is_success
    grant()
    [reported] = bob.get(PATH + "/reviews").json()["items"]
    assert reported["title"] == "普通话" and reported["detail"] == "English"
    assert review(bob,entry,"hidden").is_success
    assert not rows(guest)
    assert alice.post(path, headers=HEADERS, json=data).status_code == 404
    assert review(bob,entry,"restored").is_success
    assert len(rows(guest)) == 2
    assert alice.post(f"{PATH}/{entry}/remove", headers=HEADERS).is_success
    assert not rows(guest)


def test_listing_categories_and_validation(clients):
    alice, _, guest = clients
    listing = {"category": "lost", "title": "Umbrella", "detail": "Library"}
    for invalid in [[], {}, dict(listing, category="journal"), dict(listing, title="   "),
                    dict(listing, detail="x"*81), dict(listing, closed=True)]:
        assert post(alice, "topic", listing=invalid).status_code == 400
    for kind in ["journal", "event", "reply"]:
        assert post(alice, kind, listing=listing).status_code == 400
    categories = ("lost", "found", "sale", "study", "exchange", "question", "course", "housing", "arrival", "club")
    for category in categories:
        assert post(alice, "topic", listing=dict(listing, category=category)).status_code == 201
    assert {row["category"] for row in rows(guest)} == set(categories)


def grant(username="bob"):
    from app.accounts import _database
    with _database() as db:
        db.execute("INSERT INTO campus_moderators SELECT 'pku',id FROM accounts WHERE username=?", (username,))


def flag(client, entry, name="bob", reason="spam", path=PATH):
    return client.post(f"{path}/{entry}/report", headers=HEADERS, json={"username":name,"reason":reason})


def review(client, entry, action, name="bob"):
    return client.post(f"{PATH}/{entry}/review", headers=HEADERS, json={"username":name,"action":action})


def test_school_queue_permissions_and_private_entries(clients):
    alice, bob, guest = clients
    journal = post(alice, "journal").json()["id"]
    topic = post(alice, "topic").json()["id"]
    assert flag(bob, journal).status_code == 404
    assert flag(alice, topic, "alice").status_code == 404
    assert flag(guest, topic).status_code == 401
    assert flag(bob, topic, path="/api/campus/mit").status_code == 404
    assert flag(bob, topic, reason="invalid").status_code == 400
    assert flag(bob, topic, name="alice").status_code == 409
    assert flag(bob, topic).status_code == 201
    assert flag(bob, topic).status_code == 200
    assert rows(bob)[0]["reported"] and not rows(guest)[0]["reported"]
    assert bob.get(PATH + "/reviews").status_code == 403
    assert guest.get(PATH + "/reviews").status_code == 401
    assert review(bob,topic,"hidden").status_code == 403
    grant("alice")
    assert alice.get(PATH + "/reviews").json()["items"] == []
    assert review(alice,topic,"dismissed","alice").status_code == 409
    grant()
    assert bob.get("/api/campus/mit/reviews").status_code == 403
    queue = bob.get(PATH + "/reviews").json()["items"]
    assert len(queue) == 1 and queue[0]["reasons"] == "spam" and "reporter" not in queue[0]
    assert review(bob,journal,"hidden").status_code == 409
    assert review(bob,topic,"dismissed").is_success
    assert review(bob,topic,"hidden").status_code == 409
    assert bob.get(PATH + "/reviews").json()["items"] == []
    assert len(rows(guest)) == 1


@pytest.mark.parametrize("kind", ["topic", "reply", "event"])
def test_moderator_can_hide_and_restore_public_content(clients, kind):
    alice, bob, guest = clients
    grant()
    topic = post(alice,"topic").json()["id"]
    reply = post(alice,"reply",parent=topic).json()["id"]
    event = post(alice,"event").json()["id"]
    target = {"topic":topic,"reply":reply,"event":event}[kind]
    assert flag(bob,target).is_success
    assert review(bob,target,"hidden").is_success
    visible = {item["id"] for item in rows(guest)}
    assert target not in visible
    if kind == "topic":
        assert reply not in visible
        assert post(alice,"reply",parent=topic).status_code == 404
    assert bob.get(PATH + "/reviews?hidden=true").json()["items"][0]["id"] == target
    assert review(bob,target,"restored").is_success
    assert len(rows(guest)) == 3
