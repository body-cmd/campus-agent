from collections import Counter

from app.campus import CampusResource
from eval.run_eval import load_cases, score_case


def test_load_cases_60():
    cases = load_cases()
    assert len(cases) == len({c["id"] for c in cases}) == 60
    assert Counter(c["category"] for c in cases) == {
        "library_hours": 12, "calendar": 8, "official": 15,
        "unlisted": 8, "time_calc": 7, "follow_up": 10,
    }


def test_score_case_url_match():
    case = load_cases()[0]
    resource = CampusResource("广工图书馆开放时间", "https://library.gdut.edu.cn/bggk/kfsj.htm", "")
    result = score_case(case, [resource])
    assert result["url_hit"] is True
    assert result["missing_keywords"] == ["07:30"]
    assert not result["passed"]
    assert not score_case(case, [CampusResource("", "https://www.gdut.edu.cn/", "")])["url_hit"]
    unknown = next(c for c in load_cases() if c["category"] == "unlisted")
    assert score_case(unknown, [])["passed"]
    assert not score_case(unknown, [resource])["passed"]


def test_exact_url_excludes_calendar():
    from app.campus import SCHOOLS

    for case in load_cases():
        if case["id"] in {"D1-23", "D1-26", "D1-28", "D1-30"}:
            calendar = SCHOOLS[case["school"]].resources["calendar"]
            assert not score_case(case, [calendar])["url_hit"]


def test_duration_requires_hours():
    case = load_cases()[49]
    url = case["expected_url_contains"]
    for text, passed in [("11小时", False), ("1小时", True)]:
        resource = CampusResource("", url, "08:30 09:30 " + text)
        assert score_case(case, [resource])["passed"] is passed


def test_follow_up_control_and_output(tmp_path, monkeypatch):
    import json
    import sys
    from eval.run_eval import main

    path = tmp_path / "report.json"
    monkeypatch.setattr(sys, "argv", ["run_eval.py", "--output", str(path)])
    main()
    rows = json.loads(path.read_text(encoding="utf-8"))["cases"]
    controls = {r["id"]: r["url_hit_without_history"] for r in rows
                if "url_hit_without_history" in r}
    assert controls == {"D1-57": False, "D1-59": False, "D1-60": False}
