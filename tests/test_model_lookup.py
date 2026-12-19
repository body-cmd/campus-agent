"""Exercise model tool rounds without a running server or API key."""
import asyncio
import json

import httpx
import pytest

from app import llm


@pytest.fixture(autouse=True)
def no_live_extract(monkeypatch):
    """Keep every test off the network even if a developer has TAVILY_API_KEY set."""
    from unittest.mock import AsyncMock
    monkeypatch.setattr(llm._search, "extract", AsyncMock(return_value=""))


def stream(delta, reason):
    frame = {"choices": [{"delta": delta, "finish_reason": reason}]}
    return httpx.Response(200, content=f"data: {json.dumps(frame)}\n\ndata: [DONE]\n\n".encode())


@pytest.mark.parametrize(("previous", "question", "school", "expected"), [
    ("南大图书馆", "南京大学", "gdut", "https://lib.nju.edu.cn/"),
    ("图书馆在哪？", "南京大学", None, "https://lib.nju.edu.cn/"),
    (["MIT 图书馆", "南大呢？"], "南京大学", "gdut", "https://lib.nju.edu.cn/"),
    ("MIT library", "What about Tsinghua?", "mit", "https://lib.tsinghua.edu.cn/"),
    ("MIT 图书馆", "几点开门？", "mit", "https://libraries.mit.edu/hours/"),
])
def test_follow_up_tool_result_matches_published_sources(monkeypatch, previous, question, school, expected):
    monkeypatch.setattr(llm, "BASE_URL", "https://provider.example")
    monkeypatch.setattr(llm, "API_KEY", "test")
    questions = [previous] if isinstance(previous, str) else previous
    history = [
        {"role": role, "content": content}
        for text in questions
        for role, content in [("user", text), ("assistant", "广工校历")]
    ]
    results = []

    async def handler(request):
        messages = json.loads(request.content)["messages"]
        if messages[-1]["role"] == "user":
            function = {"name": "campus_lookup", "arguments": json.dumps({"query": question})}
            call = {"index": 0, "id": "lookup", "type": "function", "function": function}
            return stream({"tool_calls": [call]}, "tool_calls")
        results.extend(json.loads(messages[-1]["content"]))
        return stream({"content": "请参考链接。"}, "stop")

    async def collect():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return [event async for event in llm.chat_with_model(question, client, history, school=school)]

    events = asyncio.run(collect())
    assert [entry["url"] for entry in results] == [expected]
    assert events[-1] == {"sources": results}


def test_model_cannot_supply_its_own_lookup_history():
    arguments = json.dumps({"query": "清华呢？", "recent_questions": ["MIT 图书馆"]})
    assert "tool argument error" in llm.run_tool_call("campus_lookup", arguments)


def test_tool_call_localises_lookup_with_request_language():
    [result] = json.loads(llm.run_tool_call(
        "campus_lookup", json.dumps({"query": "牛津大学图书馆"}), language="en",
    ))
    assert result["title"] == "University of Oxford — Library"
    # The model cannot override the request language: it is not in the schema.
    arguments = json.dumps({"query": "牛津大学图书馆", "language": "en"})
    assert "tool argument error" in llm.run_tool_call("campus_lookup", arguments)


def test_live_sources_are_localised_for_english_interface(monkeypatch):
    monkeypatch.setattr(llm, "BASE_URL", "https://provider.example")
    monkeypatch.setattr(llm, "API_KEY", "test")
    results = []

    async def handler(request):
        messages = json.loads(request.content)["messages"]
        if messages[-1]["role"] == "user":
            function = {"name": "campus_lookup", "arguments": json.dumps({"query": "Where is the Oxford library?"})}
            call = {"index": 0, "id": "lookup", "type": "function", "function": function}
            return stream({"tool_calls": [call]}, "tool_calls")
        results.extend(json.loads(messages[-1]["content"]))
        return stream({"content": "See the link."}, "stop")

    async def collect():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return [event async for event in llm.chat_with_model(
                "Where is the Oxford library?", client, language="en",
            )]

    events = asyncio.run(collect())
    assert [entry["title"] for entry in results] == ["University of Oxford — Library"]
    assert events[-1] == {"sources": results}


@pytest.mark.parametrize(("question", "expected_calls"), [
    ("广工图书馆今天几点开门", 1),
    ("广工图书馆开放时间链接", 0),
    ("广工官网", 0),
    ("你好", 0),
])
def test_directory_before_search(monkeypatch, question, expected_calls):
    from unittest.mock import AsyncMock
    from app.search import SearchOutcome, SearchResult

    result = SearchResult("hours", "https://library.gdut.edu.cn/", "mock hours 08:30")
    search = AsyncMock(return_value=SearchOutcome(results=(result,)))
    monkeypatch.setattr(llm._search, "search", search)

    async def handler(request):
        messages = json.loads(request.content)["messages"]
        assert ("mock hours 08:30" in str(messages)) == bool(expected_calls)
        return stream({"content": "答复"}, "stop")

    async def collect():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return [event async for event in llm.chat_with_model(question, client, school="mit")]

    events = asyncio.run(collect())
    assert search.await_count == expected_calls
    if expected_calls:
        assert "广东工业大学" in search.await_args.args[0]
        assert "gdut.edu.cn" in events[-1]["sources"][0]["url"]


@pytest.mark.parametrize("question", [
    "广东工业大学最近有什么新闻",
    "广东工业大学近日有什么新闻",
    "广东工业大学近期有什么动态",
    "广东工业大学有什么新闻",
])
def test_recency_words_pass_search_gate(monkeypatch, question):
    from unittest.mock import AsyncMock
    from app.search import SearchOutcome, SearchResult

    result = SearchResult("news", "https://www.gdut.edu.cn/news", "mock news 12-01")
    search = AsyncMock(return_value=SearchOutcome(results=(result,)))
    monkeypatch.setattr(llm._search, "search", search)

    async def handler(request):
        assert "mock news 12-01" in str(json.loads(request.content)["messages"])
        return stream({"content": "答复"}, "stop")

    async def collect():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return [event async for event in llm.chat_with_model(question, client)]

    asyncio.run(collect())
    assert search.await_count == 1
    assert "广东工业大学" in search.await_args.args[0]


def _run_news_question(monkeypatch, extract):
    from unittest.mock import AsyncMock
    from app.search import SearchOutcome, SearchResult

    top = SearchResult("news", "https://www.gdut.edu.cn/news/1", "snippet-one", 0.9)
    other = SearchResult("other", "https://www.gdut.edu.cn/news/2", "snippet-two", 0.5)
    monkeypatch.setattr(llm._search, "search", AsyncMock(return_value=SearchOutcome(results=(top, other))))
    monkeypatch.setattr(llm._search, "extract", extract)
    seen = []

    async def handler(request):
        seen.append(str(json.loads(request.content)["messages"]))
        return stream({"content": "答复"}, "stop")

    async def collect():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return [e async for e in llm.chat_with_model("广东工业大学最近有什么新闻", client)]

    asyncio.run(collect())
    return seen[0]


def test_extract_attempted_for_top_result_and_text_reaches_model(monkeypatch):
    from unittest.mock import AsyncMock

    extract = AsyncMock(return_value="FULLTEXT 2026-12-01 " + "x" * 5000)
    prompt = _run_news_question(monkeypatch, extract)
    extract.assert_awaited_once_with("https://www.gdut.edu.cn/news/1")
    assert "FULLTEXT 2026-12-01" in prompt and "snippet-one" in prompt and "snippet-two" in prompt
    assert "x" * (llm._EXTRACT_EXCERPT_CHARS + 1) not in prompt  # excerpt is bounded


@pytest.mark.parametrize("extract_result", ["", RuntimeError("boom")])
def test_extract_failure_falls_back_to_snippets(monkeypatch, extract_result):
    from unittest.mock import AsyncMock

    extract = AsyncMock(return_value=extract_result) if isinstance(extract_result, str) \
        else AsyncMock(side_effect=extract_result)
    if not isinstance(extract_result, str):
        # SearchService.extract swallows provider errors; emulate through a real service call.
        from app.search import SearchService, TavilySearchProvider
        client = httpx.AsyncClient(transport=httpx.MockTransport(lambda r: httpx.Response(500)))
        service = SearchService([TavilySearchProvider("tvly-test", client)])
        extract = service.extract
    prompt = _run_news_question(monkeypatch, extract)
    assert "snippet-one" in prompt and "snippet-two" in prompt
    assert '"text"' not in prompt
