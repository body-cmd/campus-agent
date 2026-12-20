"""Tests for campus-agent: tools, demo mode, and the HTTP API.

Run:  pip install -r requirements-dev.txt && pytest
No API key needed — everything here runs in demo mode.
"""
from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient

from app import main
from app.llm import demo_reply, run_tool_call
from app.tools import calculator, get_time


# --- calculator ---

def test_calculator_basic():
    assert calculator("128*46") == "5888"
    assert calculator("(1+2)*3") == "9"
    assert calculator("-5+3") == "-2"
    assert calculator("10/4") == "2.5"


def test_calculator_rejects_code():
    assert "could not parse" in calculator("__import__('os').system('echo hi')")
    assert "could not parse" in calculator("open('/etc/passwd').read()")


def test_calculator_pow_bomb_is_stopped():
    # 9**9**9 must return quickly with an error, never hang.
    result = calculator("9**9**9")
    assert "too large" in result


def test_calculator_garbage():
    assert "could not parse" in calculator("hello")
    assert calculator("1+" * 150) == "expression too long"


# --- get_time / demo mode ---

def test_get_time_has_offset():
    value = get_time()
    assert "T" in value and ("+" in value or value.endswith("Z"))


@pytest.mark.parametrize(("expression", "result"), [
    ("128*46", "5888"), ("-5+3", "-2"), ("(1+2)*3", "9"), ("3×5÷2", "7.5"),
])
def test_demo_reply_runs_tools(expression, result):
    reply = demo_reply(f"现在几点了？再算 {expression}")
    assert "get_time" in reply
    assert f"tool calculator({expression}) -> {result}" in reply


def test_demo_reply_no_tool_match():
    reply = demo_reply("hello there")
    # No-key replies never show demo-mode wording to users.
    assert "未连接模型" not in reply
    assert "演示模式" not in reply
    assert "暂无匹配的校园资料" in reply


def test_run_tool_call():
    assert run_tool_call("calculator", '{"expression": "2+3"}') == "5"
    assert run_tool_call("nope", "{}").startswith("unknown tool")
    assert "not valid JSON" in run_tool_call("calculator", "not json")


@pytest.mark.parametrize("arguments", ["", "[]", "null", '{"expression": NaN}', '{"expression": 42}'])
def test_run_tool_call_rejects_invalid_arguments(arguments):
    assert run_tool_call("calculator", arguments).startswith("tool argument")


# --- HTTP API ---

@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(main, "API_KEY", "")
    main.reset_chat_rate_limit()
    with TestClient(main.app) as client:
        yield client


def _chat_events(response):
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    frames = response.text.removesuffix("\n\n").split("\n\n")
    assert frames.pop() == "data: [DONE]"
    return [json.loads(frame.removeprefix("data: ")) for frame in frames]


def test_health_demo_mode(client):
    data = client.get("/health").json()
    assert data["status"] == "ok"
    assert data["mode"] == "demo"
    assert data["llm_configured"] is False
    assert "model" not in data  # /health is public; the backend model stays private.


def test_chat_streams_sse(client):
    response = client.post("/chat", json={"message": "算一下 128*46"})
    assert any("5888" in event.get("content", "") for event in _chat_events(response))
    assert "no-cache" in response.headers["cache-control"]
    assert response.headers["x-accel-buffering"] == "no"


def test_chat_rate_limit(client, monkeypatch):
    monkeypatch.setattr(main, "CHAT_RATE_LIMIT_PER_MINUTE", 2)
    main.reset_chat_rate_limit()
    assert client.post("/chat", json={"message": "算一下 1+1"}).status_code == 200
    assert client.post("/chat", json={"message": "算一下 1+2"}).status_code == 200
    limited = client.post("/chat", json={"message": "算一下 1+3"})
    assert limited.status_code == 429
    assert "频繁" in limited.json()["detail"]


def test_demo_campus_sources_use_official_opening_hours(client):
    response = client.post("/chat", json={"message": "图书馆几点开门？再算 -5+3", "school": "gdut"})
    events = _chat_events(response)
    content = "".join(event.get("content", "") for event in events)
    sources = [source for event in events for source in event.get("sources", [])]
    directory = client.get("/campus/resources").json()
    assert "get_time" not in content
    assert "calculator(-5+3) -> -2" in content
    assert "官网" in content
    assert any("图书馆" in source["title"] and "开放" in source["title"] for source in sources)
    assert all(source in directory for source in sources)


def test_school_selection_and_explicit_name(client):
    schools = {school["id"]: school for school in client.get("/campus/schools").json()}
    assert {"gdut", "tsinghua", "mit"} <= schools.keys()
    assert client.get("/campus/resources").json() == schools["gdut"]["resources"]
    mit_directory = client.get("/campus/resources", params={"school": "mit"}).json()
    assert mit_directory == schools["mit"]["resources"]

    selected = _chat_events(client.post("/chat", json={"message": "图书馆", "school": "mit"}))
    explicit = _chat_events(client.post("/chat", json={"message": "MIT 图书馆", "school": "gdut"}))
    for events in (selected, explicit):
        sources = [source for event in events for source in event.get("sources", [])]
        assert any("图书馆" in source["title"] for source in sources)
        assert all(source in mit_directory for source in sources)


@pytest.mark.parametrize(("previous", "message", "school", "url"), [
    ("MIT 官网", "那图书馆呢？", None, "https://libraries.mit.edu/"),
    ("MIT 官网", "图书馆", "tsinghua", "https://lib.tsinghua.edu.cn/"),
    ("MIT 官网", "清华大学图书馆", None, "https://lib.tsinghua.edu.cn/"),
    ("南大官网", "图书馆", None, None),
    ("MIT 和清华大学", "图书馆", None, None),
    ("东北大学官网", "图书馆", None, None),
    ("MIT 官网", "南大图书馆", None, None),
])
def test_follow_up_school(client, previous, message, school, url):
    history = [
        {"role": role, "content": content}
        for question in ["清华大学", previous, "现在几点了？"]
        for role, content in [("user", question), ("assistant", "广东工业大学")]
    ]
    events = _chat_events(client.post("/chat", json={"message": message, "school": school, "history": history}))
    urls = [source["url"] for event in events for source in event.get("sources", [])]
    assert urls == ([url] if url else [])


@pytest.mark.parametrize(("questions", "message", "url"), [
    (["MIT 图书馆"], "清华呢？", "https://lib.tsinghua.edu.cn/"),
    (["MIT library"], "What about Tsinghua?", "https://lib.tsinghua.edu.cn/"),
    (["MIT 图书馆几点开门", "清华呢？"], "那广工呢", "https://library.gdut.edu.cn/bggk/kfsj.htm"),
    (["MIT 图书馆"], "清华官网呢？", "https://www.tsinghua.edu.cn/"),
    (["MIT 图书馆", "现在几点？"], "清华呢？", "https://www.tsinghua.edu.cn/"),
    (["MIT 图书馆和校历"], "清华呢？", "https://www.tsinghua.edu.cn/"),
    (["MIT 图书馆"], "清华有什么专业？", "https://www.tsinghua.edu.cn/"),
])
def test_switch_school_topic(client, questions, message, url):
    history = [
        {"role": role, "content": content}
        for question in questions
        for role, content in [("user", question), ("assistant", "校历")]
    ]
    events = _chat_events(client.post("/chat", json={"message": message, "history": history, "school": "mit"}))
    assert [source["url"] for event in events for source in event.get("sources", [])] == [url]


def test_embedded_alias_prompts_for_school_instead_of_returning_selected_scope(client):
    events = _chat_events(client.post("/chat", json={"message": "东北大学图书馆在哪？", "school": "gdut"}))
    assert any("从目录选择学校" in event.get("content", "") for event in events)
    assert all("sources" not in event for event in events)


def test_mixed_lookup_keeps_only_the_recognized_school(client):
    events = _chat_events(client.post("/chat", json={"message": "东南大学和清华大学的图书馆"}))
    assert any("未全部匹配" in event.get("content", "") for event in events)
    assert [source["url"] for event in events for source in event.get("sources", [])] == [
        "https://lib.tsinghua.edu.cn/",
    ]


def test_school_required_for_an_unspecified_campus_question(client):
    events = _chat_events(client.post("/chat", json={"message": "图书馆在哪里"}))
    assert any("选择学校" in event.get("content", "") for event in events)
    assert not any("sources" in event for event in events)


def test_unlisted_topic_points_to_selected_school(client):
    events = _chat_events(client.post("/chat", json={"message": "这里可以借雨伞吗？", "school": "mit"}))
    assert any("查看所选学校" in event.get("content", "") for event in events)
    assert not any("sources" in event for event in events)


def test_unknown_school_is_rejected(client):
    assert client.get("/campus/resources", params={"school": "unknown-school"}).status_code == 404
    assert client.post("/chat", json={"school": "unknown-school", "message": "图书馆"}).status_code == 422


def test_chat_rejects_blank_message(client):
    assert client.post("/chat", json={"message": ""}).status_code == 422
    assert client.post("/chat", json={"message": "   "}).status_code == 422
    assert client.post("/chat", json={"message": "x" * 4001}).status_code == 422


_USER = {"role": "user", "content": "上一问"}
_ASSISTANT = {"role": "assistant", "content": "上一答"}


@pytest.mark.parametrize("history", [
    None,
    _USER,
    [_USER],
    [_ASSISTANT, _USER],
    [_USER, _USER],
    [_USER, {"role": "tool", "content": "result"}],
    [_USER, {"role": "assistant", "content": 1}],
    [_USER, {"role": "assistant", "content": "x" * 4001}],
    [_USER, _ASSISTANT] * 7,
])
def test_chat_rejects_invalid_history(client, history):
    assert client.post("/chat", json={"message": "下一问", "history": history}).status_code == 422


def test_index_serves_web_ui(client):
    resp = client.get("/")
    assert resp.status_code == 200
    assert "campus-agent" in resp.text


def test_life_page(client):
    page = client.get("/life")
    assert page.status_code == 200 and 'src="/static/life.js"' in page.text
    assert client.get("/static/life-tools.js").status_code == 200


def test_learning_page(client):
    page = client.get("/learn")
    assert page.status_code == 200 and 'src="/static/learn.js"' in page.text
    assert client.get("/static/learning.js").status_code == 200


def test_planner_serves_page_and_browser_module(client):
    page = client.get("/planner")
    script = client.get("/static/planner.js")
    assert page.status_code == 200 and 'src="/static/planner.js"' in page.text
    assert script.status_code == 200 and "javascript" in script.headers["content-type"]


def test_books_serves_page_and_browser_module(client):
    page = client.get("/books")
    script = client.get("/static/books.js")
    assert page.status_code == 200 and 'src="/static/books.js"' in page.text
    assert script.status_code == 200 and "javascript" in script.headers["content-type"]


@pytest.mark.parametrize(("language", "question", "demo_text"), [
    ("zh-CN", "MIT 图书馆", "演示模式"),
    ("zh-TW", "MIT 圖書館", "示範模式"),
    ("en", "MIT library", "Demo mode"),
    ("ja", "MITの図書館", "デモモード"),
    ("ko", "MIT 도서관", "데모 모드"),
    ("es", "biblioteca del MIT", "Modo de demostración"),
    ("fr", "bibliothèque du MIT", "Mode démo"),
])
def test_chat_returns_localized_reply_and_official_sources(client, language, question, demo_text):
    events = _chat_events(client.post("/chat", json={"message": question, "language": language}))
    # Chat replies never show demo-mode wording to users.
    assert demo_text not in events[0]["content"]
    assert [source["url"] for source in events[1]["sources"]] == ["https://libraries.mit.edu/"]


def test_chat_english_sources_use_english_titles(client):
    # Merry Shipmas feedback (2026-12-18): an English user got Chinese-only
    # link titles/descriptions. English cards now use the English school name
    # plus a generic service label.
    events = _chat_events(client.post("/chat", json={"message": "USP library", "language": "en"}))
    content = "".join(event.get("content", "") for event in events)
    sources = [source for event in events for source in event.get("sources", [])]
    assert "Demo mode" not in content
    assert sources == [{
        "title": "University of São Paulo — Library",
        "url": "https://www.abcd.usp.br/",
        "description": "Library for University of São Paulo",
    }]
    assert all("\u4e00" not in source["title"] and "\u4e00" not in source["description"]
               for source in sources)


def test_chat_chinese_sources_keep_stored_titles(client):
    events = _chat_events(client.post("/chat", json={"message": "圣保罗大学图书馆"}))
    sources = [source for event in events for source in event.get("sources", [])]
    assert sources[0]["title"] == "圣保罗大学图书馆与数字馆藏"


def test_campus_directory_localises_with_lang(client):
    directory = client.get("/campus/schools", params={"lang": "en"}).json()
    usp = next(school for school in directory if school["id"] == "usp")
    assert usp["resources"][1]["title"] == "University of São Paulo — Library"
    assert usp["resources"][1]["description"] == "Library for University of São Paulo"
    # The default (no lang) still returns the stored Chinese titles.
    default = client.get("/campus/schools").json()
    usp_default = next(school for school in default if school["id"] == "usp")
    assert usp_default["resources"][1]["title"] == "圣保罗大学图书馆与数字馆藏"
    resources = client.get("/campus/resources", params={"school": "usp", "lang": "en"}).json()
    assert resources[1]["title"] == "University of São Paulo — Library"


def test_chat_rejects_unsupported_language(client):
    response = client.post("/chat", json={"message": "MIT library", "language": "unsupported"})
    assert response.status_code == 422
