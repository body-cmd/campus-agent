"""Mutual-aid board: pre-moderation, global spam rules, reports, cross-school viewing and one review queue."""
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
    names = ["alice", "bob", "carol", "dave", "erin", "mod", "gmod"]
    people = {n: TestClient(app, base_url=ORIGIN) for n in names}
    for name, client in people.items():
        assert client.post("/api/account/register", headers=HEADERS, json={"username": name, "password": PASSWORD}).is_success
    people["guest"] = TestClient(app, base_url=ORIGIN)
    with accounts._database() as db:  # "mod" reviews every school, "gmod" only GDUT
        for name, scope in (("mod", "*"), ("gmod", "gdut")):
            uid = db.execute("SELECT id FROM accounts WHERE username=?", (name,)).fetchone()["id"]
            db.execute("INSERT INTO campus_moderators(school,account_id) VALUES(?,?)", (scope, uid))
    yield people
    for client in people.values():
        client.close()


def draft(**changes):
    body = {"category": "help", "campus": "university-town", "title": "借一本高数教材", "body": "想借《高等数学》上册，周末在图书馆还。", "valid_days": 30}
    body.update(changes)
    return body


def submit(client, name, school="gdut", **changes):
    if school != "gdut":  # only GDUT has a campus list
        changes.setdefault("campus", "all")
    return client.post(f"/api/aid/{school}/posts", headers=HEADERS, json={"username": name, **draft(**changes)})


def review(client, post_id, action, name="mod", **extra):
    return client.post(f"/api/aid/admin/posts/{post_id}/review", headers=HEADERS, json={"username": name, "action": action, **extra})


def titles(client, school="gdut"):
    return [e["title"] for e in client.get(f"/api/aid/{school}").json()["entries"] if not e["sample"]]


def public_titles(client):
    return titles(client)


def test_new_post_waits_for_review_and_only_shows_after_approval(world):
    alice, mod, guest = world["alice"], world["mod"], world["guest"]
    assert submit(guest, "alice").status_code == 401
    created = submit(alice, "alice")
    assert created.status_code == 201 and created.json()["status"] == "pending"
    post_id = created.json()["id"]
    assert public_titles(guest) == [] and public_titles(alice) == []
    mine = alice.get(BASE).json()["mine"]
    assert [(m["id"], m["status"]) for m in mine] == [(post_id, "pending")]
    assert [p["id"] for p in mod.get("/api/aid/admin/queue").json()["pending"]] == [post_id]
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
    log = mod.get("/api/aid/admin/log").json()["items"]
    assert [(i["post_id"], i["action"], i["moderator"]) for i in log] == [(second, "remove", "mod"), (second, "approve", "mod"), (first, "reject", "mod")]
    assert world["alice"].get("/api/aid/admin/log").status_code == 403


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
    queue = mod.get("/api/aid/admin/queue").json()["pending"]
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
    queue = mod.get("/api/aid/admin/queue").json()
    assert queue["pending"] == [] and queue["reported"][0]["reports"] == 1
    assert send(carol, "carol").status_code == 201 and send(dave, "dave").status_code == 201
    assert public_titles(guest) == [], "three distinct reporters pull the post back into the queue"
    queue = mod.get("/api/aid/admin/queue").json()
    assert [p["id"] for p in queue["pending"]] == [post] and "reported" in queue["pending"][0]["flags"]
    assert review(mod, post, "approve").status_code == 409
    assert review(mod, post, "approve", acknowledge=True, note="已核实").is_success
    assert public_titles(guest) == ["借一本高数教材"]
    assert send(erin, "erin").status_code == 201, "an approved post can be reported again"


def test_every_school_has_its_own_board_and_only_gdut_has_example_posts(world):
    guest = world["guest"]
    from app.campus import SCHOOLS
    for school in SCHOOLS:
        board = guest.get(f"/api/aid/{school}")
        assert board.status_code == 200, school
        data = board.json()
        assert data["open"] is True and data["school"] == school and data["school_name"] == SCHOOLS[school].name
        if school != "gdut":
            assert data["entries"] == [], f"{school} must start empty, with no invented posts"
            assert data["campuses"] == {"all": "不限校区"}
    assert guest.get("/api/aid/atlantis").status_code == 404
    assert len([e for e in guest.get(BASE).json()["entries"] if e["sample"]]) == 3
    assert guest.get("/api/aid/tsinghua").json()["entries"] == []
    assert guest.get("/api/campus/gdut", params={"month": "2027-01"}).json()["entries"] == [], "the older community feed is untouched"


def test_approved_posts_are_readable_from_any_school_and_in_one_stream(world, clock):
    alice, bob, mod, guest = world["alice"], world["bob"], world["mod"], world["guest"]
    tsinghua = submit(alice, "alice", "tsinghua", title="清华求助", body="清华园里哪里能借到羽毛球拍？").json()["id"]
    pku = submit(bob, "bob", "pku", title="北大交流", body="想找人一起练英语口语。").json()["id"]
    waiting = submit(world["carol"], "carol", "fudan", title="还在审核", body="这条还没有通过审核。").json()["id"]
    assert titles(guest, "tsinghua") == titles(guest, "pku") == titles(guest, "fudan") == []
    assert titles(guest, "all") == [], "pending posts are in no public view"
    assert review(mod, tsinghua, "approve").is_success
    clock["now"] += 10
    assert review(mod, pku, "approve").is_success
    assert titles(guest, "tsinghua") == ["清华求助"] and titles(guest, "pku") == ["北大交流"]
    assert titles(guest, "fudan") == [], "each school keeps its own section"
    stream = guest.get("/api/aid/all").json()
    assert [(e["title"], e["school"], e["school_name"]) for e in stream["entries"] if not e["sample"]] == [("北大交流", "pku", "北京大学"), ("清华求助", "tsinghua", "清华大学")]
    assert [e for e in stream["entries"] if e["sample"]] == guest.get(BASE).json()["entries"]
    titles_study = [e["title"] for e in stream["entries"] if e["category"] == "study"]
    assert [e["title"] for e in guest.get("/api/aid/all", params={"category": "study"}).json()["entries"]] == titles_study
    assert waiting not in [e["id"] for e in stream["entries"]]
    assert review(mod, waiting, "reject", note="不合适").is_success
    assert [e["school"] for e in guest.get("/api/aid/all").json()["entries"] if not e["sample"]] == ["pku", "tsinghua"]
    assert review(mod, tsinghua, "remove", note="已失效").is_success
    assert [e["school"] for e in guest.get("/api/aid/all").json()["entries"] if not e["sample"]] == ["pku"]


def test_posting_to_another_school_lands_in_that_schools_queue(world):
    alice, mod, gmod, guest = world["alice"], world["mod"], world["gmod"], world["guest"]
    post = submit(alice, "alice", "pku", title="想了解北大图书馆", body="外校同学能进馆自习吗？").json()
    assert post["school"] == "pku" and post["school_name"] == "北京大学"
    assert titles(guest, "pku") == [] and titles(alice, "pku") == []
    queue = mod.get("/api/aid/admin/queue").json()
    assert [(p["id"], p["school"], p["author"]) for p in queue["pending"]] == [(post["id"], "pku", "alice")]
    assert mod.get("/api/aid/admin/queue", params={"school": "pku"}).json()["pending"][0]["school_name"] == "北京大学"
    assert mod.get("/api/aid/admin/queue", params={"school": "gdut"}).json()["pending"] == []
    assert gmod.get("/api/aid/admin/queue").json()["pending"] == [], "a GDUT-only moderator does not see other schools"
    assert gmod.get("/api/aid/admin/queue", params={"school": "pku"}).status_code == 403
    assert review(gmod, post["id"], "approve", name="gmod").status_code == 404
    assert review(mod, post["id"], "approve").is_success
    entry = guest.get("/api/aid/pku").json()["entries"][0]
    assert (entry["author"], entry["school_name"], entry["title"]) == ("alice", "北京大学", "想了解北大图书馆")
    assert alice.get("/api/aid/gdut").json()["mine"][0]["school_name"] == "北京大学"


def test_the_daily_limit_cooldown_and_duplicates_count_across_all_sections(world, clock):
    alice, bob = world["alice"], world["bob"]
    assert submit(alice, "alice", "gdut", title="第一条", body="发给广工的内容").status_code == 201
    quick = submit(alice, "alice", "pku", title="第二条", body="发给北大的内容")
    assert quick.status_code == 429 and quick.json()["detail"] == "post_cooldown", "the cooldown is shared by every school"
    clock["now"] += 61
    assert submit(alice, "alice", "pku", title="第二条", body="发给北大的内容").status_code == 201
    clock["now"] += 61
    third = submit(alice, "alice", "tsinghua", title="第三条", body="发给清华的内容")
    assert third.status_code == 429 and third.json()["detail"] == "daily_limit", "two posts in two sections already used the new-account cap"
    assert submit(bob, "bob", "tsinghua", title="别人的", body="别人发给清华的内容").status_code == 201, "the cap belongs to the account"
    clock["now"] += mutual_aid.DAY_SECONDS
    assert submit(alice, "alice", "fudan", title="复旦", body="一条只发复旦的内容").status_code == 201
    clock["now"] += 61
    copy = submit(alice, "alice", "sjtu", title="复旦", body="一条只发复旦的内容")
    assert copy.status_code == 409 and copy.json()["detail"] == "duplicate_post", "the same text is not accepted again for another school"


def test_links_follow_the_target_schools_registry_hosts(world, clock):
    alice = world["alice"]
    from app.campus import SCHOOLS
    from urllib.parse import urlsplit
    assert "tsinghua.edu.cn" in mutual_aid.official_hosts("tsinghua")
    assert "gdut.edu.cn" in mutual_aid.official_hosts("gdut") and "gov.cn" in mutual_aid.official_hosts("gdut")
    assert "tsinghua.edu.cn" not in mutual_aid.official_hosts("gdut")
    for school, record in SCHOOLS.items():
        registry = {(urlsplit(r.url).hostname or "").removeprefix("www.") for r in record.resources.values()}
        assert registry <= set(mutual_aid.official_hosts(school)), f"{school}: every registry host is allowed"
        assert set(mutual_aid.official_hosts(school)) <= registry | {"gov.cn"}, f"{school}: nothing else is invented"
    ok = submit(alice, "alice", "tsinghua", body="招生信息见 https://www.tsinghua.edu.cn/ 以官方为准")
    assert ok.status_code == 201
    clock["now"] += mutual_aid.DAY_SECONDS
    wrong = submit(alice, "alice", "gdut", title="换个学校", body="招生信息见 https://www.tsinghua.edu.cn/ 以官方为准")
    assert wrong.status_code == 400 and wrong.json()["detail"] == "link_not_allowed"
    clock["now"] += mutual_aid.DAY_SECONDS
    assert submit(alice, "alice", "gdut", title="政府链接", body="政策见 https://www.gov.cn/zhengce/ 可核对").status_code == 201


def test_campus_choices_exist_only_for_gdut(world):
    alice = world["alice"]
    assert submit(alice, "alice", "pku", campus="university-town").status_code == 400
    assert submit(alice, "alice", "pku", campus="all").status_code == 201


def test_moderator_scopes_and_the_review_log_across_schools(world, clock):
    alice, bob, mod, gmod = world["alice"], world["bob"], world["mod"], world["gmod"]
    first = submit(alice, "alice", "pku", title="北大一", body="北大的内容一").json()["id"]
    second = submit(bob, "bob", "gdut", title="广工一", body="广工的内容一").json()["id"]
    queue = mod.get("/api/aid/admin/queue").json()
    assert queue["counts"] == {"pku": 1, "gdut": 1} and queue["all_schools"] is True
    scoped = gmod.get("/api/aid/admin/queue").json()
    assert [p["id"] for p in scoped["pending"]] == [second] and scoped["all_schools"] is False and scoped["schools"] == ["gdut"]
    assert review(gmod, second, "approve", name="gmod").is_success
    assert review(mod, first, "reject", note="重复话题").is_success
    log = mod.get("/api/aid/admin/log").json()["items"]
    assert [(i["school"], i["action"], i["moderator"]) for i in log] == [("pku", "reject", "mod"), ("gdut", "approve", "gmod")]
    assert [i["school"] for i in mod.get("/api/aid/admin/log", params={"school": "gdut"}).json()["items"]] == ["gdut"]
    assert gmod.get("/api/aid/admin/log").json()["items"][0]["school"] == "gdut" and len(gmod.get("/api/aid/admin/log").json()["items"]) == 1
    assert mod.get("/api/aid/admin/queue", params={"school": "atlantis"}).status_code == 404


def test_only_moderators_review_and_nobody_reviews_their_own_post(world):
    alice, mod, guest = world["alice"], world["mod"], world["guest"]
    post = submit(alice, "alice").json()["id"]
    assert guest.get("/api/aid/admin/queue").status_code == 401
    assert alice.get("/api/aid/admin/queue").status_code == 403
    assert alice.post(f"/api/aid/admin/posts/{post}/review", headers=HEADERS, json={"username": "alice", "action": "approve"}).status_code == 403
    assert mod.post(f"/api/aid/admin/posts/{post}/review", headers=HEADERS, json={"username": "mod", "action": "bogus"}).status_code == 400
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


def test_stream_includes_every_visible_gdut_post_even_without_an_author(world):
    guest = world["guest"]
    first = guest.get("/api/aid/all").json()["entries"]
    samples = guest.get(BASE).json()["entries"]
    assert len(samples) == 3
    assert first == samples
    post_id = submit(world["alice"], "alice").json()["id"]
    assert review(world["mod"], post_id, "approve").is_success
    board = guest.get(BASE).json()["entries"]
    feed = guest.get("/api/aid/all").json()["entries"]
    assert post_id in {p["id"] for p in feed}
    assert feed == board
    assert all(p["school"] == "gdut" and p["school_name"] == "广东工业大学" for p in feed)


def test_concurrent_first_visit_seeds_once(world):
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(6) as pool:
        counts = list(pool.map(lambda _: len(world["guest"].get(BASE).json()["entries"]), range(6)))
    assert counts == [3] * 6


def test_rejected_reported_post_closes_reports(world):
    post = submit(world["alice"], "alice").json()["id"]
    assert review(world["mod"], post, "approve").is_success
    for name in ("bob", "carol", "dave"):
        assert world[name].post(f"{BASE}/posts/{post}/report", headers=HEADERS,
                                json={"username": name, "reason": "spam"}).is_success
    assert review(world["mod"], post, "reject", note="重复广告").is_success
    with accounts._database() as db:
        assert db.execute("SELECT count(*) FROM aid_reports WHERE post_id=? AND state='upheld' AND reviewer IS NOT NULL AND reviewed IS NOT NULL", (post,)).fetchone()[0] == 3


def test_aid_bad_fields_domains_and_queue_pages(world):
    for fields in ({"category": []}, {"campus": {}}, {"body": "请看example.dev链接"}, {"body": "bad.site/path"}):
        assert submit(world["alice"], "alice", **fields).status_code == 400
    for name in ("alice", "bob"):
        assert submit(world[name], name).is_success
    url = "/api/aid/admin/queue?limit=1&offset="
    pages = [world["mod"].get(url + str(i)).json()["pending"] for i in (0, 1)]
    assert len(pages[0]) == len(pages[1]) == 1 and pages[0] != pages[1]
    assert world["mod"].get(url + "-1").status_code == 422
