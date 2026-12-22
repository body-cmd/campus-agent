import pytest

from eval.run_eval import load_cases, score_case
from app.library_time import interval

CASES = [c for c in load_cases() if c["category"] == "time_calc"]


def test_ambiguous_schedule():
    assert interval("番禺校区图书馆每天开放多少小时？") is None


def test_agent_calculations():
    pytest.importorskip("langchain_classic")
    from app.local_agent import build_agent

    agent = build_agent()
    for case in CASES:
        result = agent.invoke({"input": case["question"], "school": case["school"]})
        steps = result["intermediate_steps"]
        assert [a.tool for a, _ in steps] == ["school_info", "time_difference"]
        assert case["expected_url_contains"] in result["urls"]
        assert not score_case(case, [], reply=result["output"])["missing_keywords"]
    result = agent.invoke({"input": "嘉应学院的官网在哪里？"})
    assert not result["urls"]
    assert len(result["intermediate_steps"]) == 1


def test_local_time_cases():
    from eval.run_eval import _local_turn

    assert len(CASES) == 7
    for case in CASES:
        sources, reply = _local_turn(case["question"], case["school"], [])
        assert score_case(case, sources, reply=reply)["passed"], case["id"]
