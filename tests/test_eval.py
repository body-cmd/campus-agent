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
