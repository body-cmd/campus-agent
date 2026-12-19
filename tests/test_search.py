"""Tests for the Week 2 search layer (app/search.py).

All HTTP is mocked with httpx.MockTransport; no test touches the real
network, and no real API key is used anywhere.
"""
from __future__ import annotations

import asyncio
import json

import httpx
import pytest

from app.search import (
    ExaSearchProvider,
    InMemorySearchCache,
    SearchService,
    TavilySearchProvider,
    build_search_service,
    dedupe_results,
    SearchResult,
)

TAVILY_BODY = {
    "query": "广东工业大学 图书馆 开放时间",
    "results": [
        {"title": "图书馆开放时间", "url": "https://library.gdut.edu.cn/bggk/kfsj.htm",
         "content": "周一至周日 8:00-22:00", "score": 0.95},
        {"title": "图书馆开放时间（副本）", "url": "https://library.gdut.edu.cn/bggk/kfsj.htm?utm_source=x",
         "content": "重复链接", "score": 0.5},
        {"title": "不安全链接", "url": "http://example.com/plain",
         "content": "应被过滤", "score": 0.99},
    ],
    "response_time": 1.2,
}
EXA_BODY = {
    "requestId": "req-1",
    "results": [
        {"title": "GDUT Library Hours", "url": "https://library.gdut.edu.cn/bggk/kfsj.htm",
         "highlights": ["Open 8:00-22:00", "on weekdays"], "score": 0.9,
         "publishedDate": "2026-01-01T00:00:00.000Z"},
        {"title": "Other", "url": "https://example.edu/other",
         "highlights": [], "text": "some text here", "score": 0.4},
    ],
}


def _mock_client(handler):
    return httpx.AsyncClient(transport=httpx.MockTransport(handler), base_url="https://example.test")


def test_tavily_parses_results_and_sends_bearer_auth():
    seen = {}

    async def handler(request):
        seen["url"] = str(request.url)
        seen["auth"] = request.headers.get("authorization")
        body = json.loads(request.content)
        seen["body"] = body
        assert body["search_depth"] == "basic"  # 1 credit, never advanced by default
        assert body["include_answer"] is False
        assert body["include_raw_content"] is False
        return httpx.Response(200, json=TAVILY_BODY)

    provider = TavilySearchProvider("tvly-test-key", _mock_client(handler))
    results = asyncio.run(provider.search("广东工业大学 图书馆 开放时间"))
    assert seen["url"] == "https://api.tavily.com/search"
    assert seen["auth"] == "Bearer tvly-test-key"
    # Duplicate URL (utm variant) deduped, http URL dropped, highest score kept.
    assert [(r.title, r.url, r.score) for r in results] == [
        ("图书馆开放时间", "https://library.gdut.edu.cn/bggk/kfsj.htm", 0.95),
    ]
    assert "8:00-22:00" in results[0].snippet
    assert results[0].provider == "tavily"


def test_exa_parses_highlights_and_sends_x_api_key():
    seen = {}

    async def handler(request):
        seen["url"] = str(request.url)
        seen["key"] = request.headers.get("x-api-key")
        body = json.loads(request.content)
        seen["body"] = body
        assert body["type"] == "fast"
        assert body["contents"] == {"highlights": True}
        return httpx.Response(200, json=EXA_BODY)

    provider = ExaSearchProvider("exa-test-key", _mock_client(handler))
    results = asyncio.run(provider.search("GDUT library hours"))
    assert seen["url"] == "https://api.exa.ai/search"
    assert seen["key"] == "exa-test-key"
    assert results[0].title == "GDUT Library Hours"
    assert "Open 8:00-22:00" in results[0].snippet
    assert results[0].published_date == "2026-01-01T00:00:00.000Z"
    assert results[1].snippet == "some text here"  # falls back to text when no highlights


def test_providers_reject_empty_key_and_blank_query():
    with pytest.raises(ValueError):
        TavilySearchProvider("")
    with pytest.raises(ValueError):
        ExaSearchProvider("")
    provider = TavilySearchProvider("tvly-test-key", _mock_client(lambda r: pytest.fail("must not call")))
    with pytest.raises(ValueError):
        asyncio.run(provider.search("   "))


def test_dedupe_normalises_tracking_params_and_trailing_slash():
    results = dedupe_results([
        SearchResult("A", "https://Example.edu/path/?utm_source=x", "a", 0.4, "tavily"),
        SearchResult("B", "https://example.edu/path", "b", 0.9, "exa"),
        SearchResult("C", "https://example.edu/other", "c", 0.5, "exa"),
    ])
    assert [(r.title, r.score) for r in results] == [("B", 0.9), ("C", 0.5)]


def test_service_without_keys_degrades_without_any_http_call():
    async def handler(request):
        pytest.fail("no provider configured, must not call the network")

    service = build_search_service(env={}, client=_mock_client(handler))
    outcome = asyncio.run(service.search("广东工业大学 图书馆"))
    assert outcome.results == () and outcome.provider == ""
    assert outcome.degraded == "no_search_provider_configured"
    assert not outcome.ok


def test_service_falls_back_to_exa_when_tavily_is_rate_limited():
    calls = []

    async def handler(request):
        calls.append(str(request.url))
        if "tavily" in str(request.url):
            return httpx.Response(429, json={"detail": "rate limited"})
        return httpx.Response(200, json=EXA_BODY)

    client = _mock_client(handler)
    service = build_search_service(
        env={"TAVILY_API_KEY": "tvly-test", "EXA_API_KEY": "exa-test"}, client=client)
    outcome = asyncio.run(service.search("GDUT library hours"))
    assert outcome.provider == "exa"
    assert outcome.ok
    assert [r.url for r in outcome.results] == [
        "https://library.gdut.edu.cn/bggk/kfsj.htm", "https://example.edu/other"]
    assert calls == ["https://api.tavily.com/search", "https://api.exa.ai/search"]


def test_service_degrades_when_all_providers_fail_and_leaks_no_key():
    async def handler(request):
        return httpx.Response(500, json={"error": "tvly-test-key must not appear"})

    client = _mock_client(handler)
    service = build_search_service(env={"TAVILY_API_KEY": "tvly-test"}, client=client)
    outcome = asyncio.run(service.search("广东工业大学 图书馆"))
    assert outcome.results == () and not outcome.ok
    assert outcome.degraded is not None
    assert "tvly-test-key" not in (outcome.degraded or "")


def test_service_caches_successful_searches_and_not_failures():
    calls = {"n": 0}

    async def handler(request):
        calls["n"] += 1
        return httpx.Response(200, json=TAVILY_BODY)

    service = SearchService(
        [TavilySearchProvider("tvly-test", _mock_client(handler))],
        cache=InMemorySearchCache(ttl_seconds=3600),
    )
    first = asyncio.run(service.search("广东工业大学 图书馆 开放时间"))
    second = asyncio.run(service.search("广东工业大学 图书馆 开放时间"))
    assert first.results == second.results and first.provider == "tavily"
    assert calls["n"] == 1  # second call served from cache, no second HTTP request


def test_service_returns_empty_for_blank_query_without_calling():
    async def handler(request):
        pytest.fail("blank query must not call the network")

    service = SearchService([TavilySearchProvider("tvly-test", _mock_client(handler))])
    outcome = asyncio.run(service.search("   "))
    assert outcome.results == () and outcome.degraded == "empty_query"


def test_malformed_provider_response_degrades():
    async def handler(request):
        return httpx.Response(200, json={"unexpected": True})

    service = SearchService([TavilySearchProvider("tvly-test", _mock_client(handler))])
    outcome = asyncio.run(service.search("广东工业大学 图书馆"))
    assert outcome.results == () and not outcome.ok


EXTRACT_BODY = {"results": [{"url": "https://www.gdut.edu.cn/news/1", "raw_content": "  正文  第一段\n第二段  " + "长" * 5000}],
                "failed_results": []}


def test_tavily_extract_posts_one_url_and_bounds_text():
    seen = {}

    async def handler(request):
        seen["url"] = str(request.url)
        seen["auth"] = request.headers.get("authorization")
        seen["body"] = json.loads(request.content)
        return httpx.Response(200, json=EXTRACT_BODY)

    provider = TavilySearchProvider("tvly-test-key", _mock_client(handler))
    text = asyncio.run(provider.extract("https://www.gdut.edu.cn/news/1"))
    assert seen["url"] == "https://api.tavily.com/extract"
    assert seen["auth"] == "Bearer tvly-test-key"
    assert seen["body"]["urls"] == ["https://www.gdut.edu.cn/news/1"]
    assert text.startswith("正文 第一段 第二段") and len(text) == 3000


def test_service_extract_caches_and_degrades_to_empty():
    calls = {"n": 0, "status": 200}

    async def handler(request):
        calls["n"] += 1
        if calls["status"] != 200:
            return httpx.Response(calls["status"], json={"error": "tvly-test-key leak"})
        return httpx.Response(200, json=EXTRACT_BODY)

    service = SearchService([TavilySearchProvider("tvly-test", _mock_client(handler))])
    url = "https://www.gdut.edu.cn/news/1"
    assert asyncio.run(service.extract(url))
    assert asyncio.run(service.extract(url + "?utm_source=x"))  # same normalised URL, from cache
    assert calls["n"] == 1
    calls["status"] = 500
    assert asyncio.run(service.extract("https://www.gdut.edu.cn/news/2")) == ""  # failure -> ""
    assert asyncio.run(service.extract("http://insecure.example/")) == ""  # non-https never fetched
    assert calls["n"] == 2


def test_service_extract_without_provider_makes_no_call():
    assert asyncio.run(SearchService([]).extract("https://www.gdut.edu.cn/")) == ""
    exa = ExaSearchProvider("exa-test", _mock_client(lambda r: pytest.fail("exa has no extract")))
    assert asyncio.run(SearchService([exa]).extract("https://www.gdut.edu.cn/")) == ""
