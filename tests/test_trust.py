import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.dashboard import dashboard
from app.main import app

client = TestClient(app)
ROOT = Path(__file__).resolve().parent.parent


def report():
    response = client.get("/campus/trust")
    assert response.status_code == 200
    return response.json()


def test_trust_page_and_navigation():
    page = client.get("/trust")
    assert page.status_code == 200 and "text/html" in page.headers["content-type"]
    for name in ("index.html", "schools.html", "campus-hub.html"):
        assert 'href="/trust"' in (ROOT / "static" / name).read_text(encoding="utf-8"), name
    copy = (ROOT / "static" / "chat-copy.js").read_text(encoding="utf-8")
    assert copy.count(" trust: '") == 7


def test_totals_are_consistent_with_per_school_rows():
    data = report()
    totals, rows = data["totals"], data["schools"]
    assert totals["schools"] == len(rows) == 100
    by_status = {s: sum(r["status"] == s for r in rows) for s in ("both", "library", "calendar", "none")}
    assert totals["verified_both"] == by_status["both"]
    assert totals["library_only"] == by_status["library"]
    assert totals["calendar_only"] == by_status["calendar"]
    assert totals["unverified"] == by_status["none"]
    assert totals["verified_any"] == totals["schools"] - by_status["none"]
    assert totals["photos"] == sum(bool(r["photo"]) for r in rows)
    assert totals["four_languages"] == sum(r["four_languages"] for r in rows)


def test_every_verified_item_links_to_an_https_source():
    for row in report()["schools"]:
        urls = [lib["url"] for lib in row["libraries"]] + [c["url"] for c in row["closures"]]
        if row["calendar"]:
            urls.append(row["calendar"]["url"])
        assert (row["status"] == "none") == (not urls), row["id"]
        assert all(url.startswith("https://") for url in urls), row["id"]
        if row["status"] in ("both", "calendar"):
            assert row["calendar"]["events"], row["id"]


def test_unverified_schools_are_documented_and_show_no_countdown():
    data = report()
    assert data["undocumented_unverified"] == [], "every unverified school needs a recorded reason"
    assert data["unverified"], "list of unverified schools must not be hidden"
    for school in data["unverified"]:
        assert school["reason"]["zh-CN"] and school["reason"]["en"] and school["attempts"]
        board = dashboard(school["id"])
        assert board["remaining"] is None and board["libraries"] == [], school["id"]


def test_evaluation_numbers_come_from_the_recorded_run():
    evaluation = report()["evaluation"]
    run = json.loads((ROOT / "eval/results/day17_multischool.json").read_text(encoding="utf-8"))
    for backend, row in evaluation["backends"].items():
        summary = run[backend]["summary"]["original"]
        assert (row["passed"], row["total"]) == (summary["passed"], summary["total"]) == (60, 60)
    assert evaluation["recall3_targets"] == 52 and evaluation["recall3_hits"] == 49
