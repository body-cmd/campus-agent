from fastapi.testclient import TestClient

from app import compare
from app.main import app

client = TestClient(app)


def test_compare_gdut_vs_scut_calls_campus_lookup_twice_and_cites_sources(monkeypatch):
    seen_schools = []
    real_lookup = compare.campus_lookup

    def spy(query, school=None, **kwargs):
        seen_schools.append(school)
        return real_lookup(query, school=school, **kwargs)

    monkeypatch.setattr(compare, "campus_lookup", spy)
    resp = client.get("/campus/compare?a=gdut&b=scut")
    assert resp.status_code == 200
    data = resp.json()
    assert seen_schools == ["gdut", "scut"]
    assert data["a"]["status"] == "both" and data["b"]["status"] == "both"
    for item in data["verdict"]:
        assert item["winner"] in ("gdut", "scut", "tie")
        assert len(item["citations"]) == 2
        assert all(c["url"].startswith("https://") for c in item["citations"])


def test_compare_marks_unverified_schools_honestly():
    resp = client.get("/campus/compare?a=gdut&b=cau")
    assert resp.status_code == 200
    data = resp.json()
    assert data["b"]["status"] == "none"
    assert data["b"]["library"]["verified"] is False
    assert data["b"]["calendar"]["verified"] is False
    assert data["unverified_notice"] is True
    by_topic = {item["topic"]: item for item in data["verdict"]}
    assert by_topic["library_hours"]["winner"] == "unverified"
    assert "未核实" in by_topic["library_hours"]["summary"]
    assert by_topic["calendar"]["winner"] == "unverified"
    assert "未核实" in by_topic["calendar"]["summary"]

    # Day 24 verified CQU & LZU calendars, while leaving their library hours unverified.
    cqu_lzu = client.get("/campus/compare?a=cqu&b=lzu").json()
    assert cqu_lzu["unverified_notice"] is True
    topics = {item["topic"]: item for item in cqu_lzu["verdict"]}
    assert topics["library_hours"]["winner"] == "unverified"
    assert topics["calendar"]["winner"] in ("cqu", "lzu", "tie")


def test_compare_validation_and_overnight_span_math():
    assert client.get("/campus/compare?a=gdut&b=gdut").status_code == 400
    assert client.get("/campus/compare?a=gdut&b=nope").status_code == 404
    assert compare._span_minutes("00:00–24:00") == 1440
    assert compare._span_minutes("08:00–02:00") == 1080
    assert compare._span_minutes("07:30–22:30") == 900


def test_compare_no_scores_or_rankings_and_explicit_unverified_notes():
    from pathlib import Path
    forbidden = {"score", "scores", "rating", "ratings", "stars", "rank", "ranking"}
    data = client.get("/campus/compare?a=gdut&b=cau").json()
    assert not (forbidden & set(data.keys()))
    assert "中国农业大学" in data["unverified_note_zh"]
    assert "未核实" in data["unverified_note_zh"]
    cqu_lzu = client.get("/campus/compare?a=cqu&b=lzu").json()
    assert "重庆大学" in cqu_lzu["unverified_note_zh"]
    assert "兰州大学" in cqu_lzu["unverified_note_zh"]
    assert "图书馆" in cqu_lzu["unverified_note_zh"]

    css = Path("static/bento.css").read_text(encoding="utf-8")
    cmp_block = css[css.index(".compare-card"):css.index("/* Day 39")]
    assert "padding-left:24px" in cmp_block
    assert "prefers-reduced-motion:reduce" in cmp_block
    assert cmp_block.lower().count("#a63224") == 1
