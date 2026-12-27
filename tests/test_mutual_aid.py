"""GDUT mutual-aid pilot: pre-moderation, spam rules, reports and school isolation."""
import pytest
from fastapi.testclient import TestClient

from app import accounts, mutual_aid
from app.main import app

ORIGIN = "https://aid.example.test"
HEADERS = {"Origin": ORIGIN}
PASSWORD = "test-entry-0022"
BASE = "/api/aid/gdut"
START = 1_800_000_000  # 2027-01-15, fixed so expiry dates are stable


@pytest.fixture
def clock(monkeypatch):
    state = {"now": START}
    monkeypatch.setattr(mutual_aid, "_now", lambda: state["now"])
    return state


@pytest.fixture
def world(tmp_path, monkeypatch, clock):
    monkeypatch.setenv("CAMPUS_DB_PATH", str(tmp_path / "aid.db"))
    names = ["alice", "bob", "carol", "dave", "erin", "mod"]
    people = {n: TestClient(app, base_url=ORIGIN) for n in names}
    for name, client in people.items():
        assert client.post("/api/account/register", headers=HEADERS, json={"username": name, "password": PASSWORD}).is_success
    people["guest"] = TestClient(app, base_url=ORIGIN)
    with accounts._database() as db:
        uid = db.execute("SELECT id FROM accounts WHERE username='mod'").fetchone()["id"]
        db.execute("INSERT INTO campus_moderators(school,account_id) VALUES('gdut',?)", (uid,))
    yield people
    for client in people.values():
        client.close()


def draft(**changes):
    body = {"category": "help", "campus": "university-town", "title": "借一本高数教材", "body": "想借《高等数学》上册，周末在图书馆还。", "valid_days": 30}
    body.update(changes)
    return body


def submit(client, name, **changes):
    return client.post(f"{BASE}/posts", headers=HEADERS, json={"username": name, **draft(**changes)})


def review(client, post_id, action, **extra):
    return client.post(f"{BASE}/admin/posts/{post_id}/review", headers=HEADERS, json={"username": "mod", "action": action, **extra})


def public_titles(client):
    return [e["title"] for e in client.get(BASE).json()["entries"] if not e["sample"]]


def test_new_post_waits_for_review_and_only_shows_after_approval(world):
    alice, mod, guest = world["alice"], world["mod"], world["guest"]
    assert submit(guest, "alice").status_code == 401
    created = submit(alice, "alice")
    assert created.status_code == 201 and created.json()["status"] == "pending"
    post_id = created.json()["id"]
    assert public_titles(guest) == [] and public_titles(alice) == []
    mine = alice.get(BASE).json()["mine"]
    assert [(m["id"], m["status"]) for m in mine] == [(post_id, "pending")]
    assert [p["id"] for p in mod.get(f"{BASE}/admin/queue").json()["pending"]] == [post_id]
    assert review(mod, post_id, "approve").is_success
    assert public_titles(guest) == ["借一本高数教材"]
    entry = guest.get(BASE).json()["entries"][0]
    assert entry["author"] == "alice" and entry["expires_on"] == "2027-02-14"
    assert alice.get(BASE).json()["mine"][0]["status"] == "approved"


def test_rejected_and_removed_posts_never_become_public(world):
    alice, bob, mod, guest = world["alice"], world["bob"], world["mod"], world["guest"]
    first = submit(alice, "alice").json()["id"]
    second = submit(bob, "bob", title="转让二手台灯", body="九成新，校内自提。").json()["id"]
    assert review(mod, first, "reject").status_code == 400, "a reason is required"
    assert review(mod, first, "reject", note="信息不完整").is_success
    assert public_titles(guest) == []
    assert alice.get(BASE).json()["mine"][0]["status"] == "rejected"
    assert alice.get(BASE).json()["mine"][0]["note"] == "信息不完整"
    assert review(mod, first, "approve").status_code == 409, "a rejected post cannot be approved afterwards"
    assert review(mod, second, "approve").is_success and public_titles(guest) == ["转让二手台灯"]
    assert review(mod, second, "remove", note="已失效").is_success
    assert public_titles(guest) == []
    log = mod.get(f"{BASE}/admin/log").json()["items"]
    assert [(i["post_id"], i["action"], i["moderator"]) for i in log] == [(second, "remove", "mod"), (second, "approve", "mod"), (first, "reject", "mod")]
    assert world["alice"].get(f"{BASE}/admin/log").status_code == 403


def test_new_accounts_get_two_posts_a_day(world, clock):
    alice = world["alice"]
    for index in range(2):
        assert submit(alice, "alice", title=f"求助 {index}", body=f"内容 {index}").status_code == 201
        clock["now"] += 61
    blocked = submit(alice, "alice", title="求助 2", body="内容 2")
    assert blocked.status_code == 429 and blocked.json()["detail"] == "daily_limit"
    assert submit(world["bob"], "bob", title="别人的求助", body="别人的内容").status_code == 201, "the cap is per account"
    clock["now"] += mutual_aid.DAY_SECONDS
    assert submit(alice, "alice", title="第二天", body="第二天的内容").status_code == 201


def test_trusted_account_limit_is_five(world, clock):
    alice, mod = world["alice"], world["mod"]
    for index in range(3):  # three approved posts on three different days make the account trusted
        post = submit(alice, "alice", title=f"早期 {index}", body=f"早期内容 {index}").json()["id"]
        assert review(mod, post, "approve").is_success
        clock["now"] += mutual_aid.DAY_SECONDS + 1
    results = []
    for index in range(6):
        results.append(submit(alice, "alice", title=f"今日 {index}", body=f"今日内容 {index}").status_code)
        clock["now"] += 61
    assert results == [201, 201, 201, 201, 201, 429]


def test_contact_details_and_risk_words_are_flagged_and_need_acknowledgement(world, clock):
    alice, bob, carol, mod = world["alice"], world["bob"], world["carol"], world["mod"]
    phone = submit(alice, "alice", body="有书出让，联系 13812345678").json()
    wechat = submit(bob, "bob", title="求组队", body="想找人一起做课设，加我微信 abc_123").json()
    clean = submit(carol, "carol", title="问路", body="龙洞校区图书馆几点关门？").json()
    risky = submit(world["dave"], "dave", title="兼职", body="校园贷返利，扫码加入").json()
    assert phone["flags"] == ["contact"] and wechat["flags"] == ["contact"] and clean["flags"] == []
    assert set(risky["flags"]) == {"risk_word"}
    queue = mod.get(f"{BASE}/admin/queue").json()["pending"]
    assert [p["id"] for p in queue][:3].count(clean["id"]) == 0, "flagged posts are listed before clean ones"
    assert queue[-1]["id"] == clean["id"] and queue[-1]["flags"] == []
    for post in (phone, wechat, risky):
        assert review(mod, post["id"], "approve").status_code == 409
    assert review(mod, phone["id"], "approve", acknowledge=True).is_success
    assert review(mod, clean["id"], "approve").is_success


def test_repeat_posts_are_cooled_down_and_duplicates_refused(world, clock):
    alice = world["alice"]
    assert submit(alice, "alice").status_code == 201
    clock["now"] += 10
    quick = submit(alice, "alice", title="另一条", body="另一条内容")
    assert quick.status_code == 429 and quick.json()["detail"] == "post_cooldown"
    assert quick.headers["retry-after"] == "50"
    clock["now"] += 60
    again = submit(alice, "alice")
    assert again.status_code == 409 and again.json()["detail"] == "duplicate_post"
    spaced = submit(alice, "alice", title=" 借一本 高数教材 ", body="想借《高等数学》上册，周末在图书馆还。")
    assert spaced.status_code == 409, "whitespace changes do not make a new post"


def test_links_are_limited_to_official_hosts_and_no_images_or_markup(world, clock):
    alice = world["alice"]
    ok = submit(alice, "alice", body="课表规则见 https://jwc.gdut.edu.cn/info/1.htm 请自行核对")
    assert ok.status_code == 201
    for index, text in enumerate([
        "看这里 https://example.com/a", "看这里 http://jwc.gdut.edu.cn/x", "www.taobao.com 有卖",
        "![图](https://jwc.gdut.edu.cn/a.png)", "<img src=x>", "加群 pan.baidu.com/s/abc",
        "https://evilgdut.edu.cn.example.org/", "https://user:pw@jwc.gdut.edu.cn/",
    ]):
        clock["now"] += mutual_aid.DAY_SECONDS
        response = submit(alice, "alice", title=f"链接 {index}", body=text)
        assert response.status_code == 400, text
        assert response.json()["detail"] in ("link_not_allowed", "markup_not_allowed"), text


def test_reports_are_deduplicated_and_three_reporters_send_a_post_back_to_review(world):
    alice, bob, carol, dave, erin, mod, guest = (world[n] for n in ("alice", "bob", "carol", "dave", "erin", "mod", "guest"))
    post = submit(alice, "alice").json()["id"]
    assert bob.post(f"{BASE}/posts/{post}/report", headers=HEADERS, json={"username": "bob", "reason": "spam"}).status_code == 404, "pending posts are not reportable"
    assert review(mod, post, "approve").is_success
    path = f"{BASE}/posts/{post}/report"

    def send(client, name, reason="spam"):
        return client.post(path, headers=HEADERS, json={"username": name, "reason": reason})

    assert send(guest, "guest").status_code == 401
    assert send(alice, "alice").status_code == 404, "authors cannot report their own post"
    assert send(bob, "bob").status_code == 201
    again = send(bob, "bob", "abuse")
    assert again.status_code == 200 and again.json()["duplicate"] is True
    assert send(bob, "bob", "bogus").status_code == 400
    with accounts._database() as db:
        assert db.execute("SELECT count(*) FROM aid_reports WHERE post_id=?", (post,)).fetchone()[0] == 1
    assert public_titles(guest) == ["借一本高数教材"]
    queue = mod.get(f"{BASE}/admin/queue").json()
    assert queue["pending"] == [] and queue["reported"][0]["reports"] == 1
    assert send(carol, "carol").status_code == 201 and send(dave, "dave").status_code == 201
    assert public_titles(guest) == [], "three distinct reporters pull the post back into the queue"
    queue = mod.get(f"{BASE}/admin/queue").json()
    assert [p["id"] for p in queue["pending"]] == [post] and "reported" in queue["pending"][0]["flags"]
    assert review(mod, post, "approve").status_code == 409
    assert review(mod, post, "approve", acknowledge=True, note="已核实").is_success
    assert public_titles(guest) == ["借一本高数教材"]
    assert send(erin, "erin").status_code == 201, "an approved post can be reported again"


def test_only_gdut_has_a_board_and_other_schools_see_nothing_of_it(world):
    alice, mod, guest = world["alice"], world["mod"], world["guest"]
    post = submit(alice, "alice").json()["id"]
    assert review(mod, post, "approve").is_success
    other = guest.get("/api/aid/pku").json()
    assert other["open"] is False and other["entries"] == [] and "仅对广东工业大学开放" in other["message"]
    assert guest.get("/api/aid/scut").json()["entries"] == []
    denied = alice.post("/api/aid/pku/posts", headers=HEADERS, json={"username": "alice", **draft()})
    assert denied.status_code == 403 and denied.json()["detail"] == "pilot_not_open"
    assert mod.get("/api/aid/pku/admin/queue").status_code == 403
    assert guest.get("/api/campus/pku", params={"month": "2027-01"}).json()["entries"] == []
    assert guest.get("/api/campus/gdut", params={"month": "2027-01"}).json()["entries"] == [], "the older community feed is untouched"
    assert [e["title"] for e in guest.get(BASE).json()["entries"] if not e["sample"]] == ["借一本高数教材"]


def test_only_moderators_review_and_nobody_reviews_their_own_post(world):
    alice, mod, guest = world["alice"], world["mod"], world["guest"]
    post = submit(alice, "alice").json()["id"]
    assert guest.get(f"{BASE}/admin/queue").status_code == 401
    assert alice.get(f"{BASE}/admin/queue").status_code == 403
    assert alice.post(f"{BASE}/admin/posts/{post}/review", headers=HEADERS, json={"username": "alice", "action": "approve"}).status_code == 403
    assert mod.post(f"{BASE}/admin/posts/{post}/review", headers=HEADERS, json={"username": "mod", "action": "bogus"}).status_code == 400
    mine = submit(mod, "mod", title="版主自己的帖子", body="版主也不能自己审自己").json()["id"]
    assert review(mod, mine, "approve").status_code == 409
    assert public_titles(guest) == []


def test_samples_are_visible_labelled_and_not_reportable(world):
    alice, guest = world["alice"], world["guest"]
    data = guest.get(BASE).json()
    samples = [e for e in data["entries"] if e["sample"]]
    assert len(samples) == 3 and all(e["title"].startswith("【示例】") for e in samples)
    assert all(e["author"] == "示例（非真实发言）" for e in samples)
    assert "不是真实学生发言" in samples[0]["body"] or "示例" in samples[0]["body"]
    assert guest.get(BASE).json()["entries"] == data["entries"], "seeding happens once"
    report = alice.post(f"{BASE}/posts/{samples[0]['id']}/report", headers=HEADERS, json={"username": "alice", "reason": "spam"})
    assert report.status_code == 404
    assert alice.get(BASE, params={"category": "tips"}).json()["entries"][0]["title"].startswith("【示例】")
    assert guest.get(BASE, params={"category": "nope"}).status_code == 400


def test_validation_of_fields_and_expiry(world, clock):
    alice = world["alice"]
    for bad in (dict(category="sale"), dict(campus="mars"), dict(valid_days=5), dict(title=""), dict(body="x" * 801), dict(title="x" * 41),
                dict(title="a\x00b")):
        assert submit(alice, "alice", **bad).status_code == 400, bad
    assert alice.post(f"{BASE}/posts", headers=HEADERS, json={"username": "bob", **draft()}).status_code == 409
    post = submit(alice, "alice", valid_days=7).json()["id"]
    assert review(world["mod"], post, "approve").is_success
    assert public_titles(world["guest"]) == ["借一本高数教材"]
    clock["now"] += 8 * mutual_aid.DAY_SECONDS
    assert public_titles(world["guest"]) == [], "expired posts drop out of the public list"
    solved = alice.post(f"{BASE}/posts/{post}/solved", headers=HEADERS, json={"username": "alice", "solved": True})
    assert solved.is_success
    assert world["bob"].post(f"{BASE}/posts/{post}/solved", headers=HEADERS, json={"username": "bob", "solved": True}).status_code == 404
