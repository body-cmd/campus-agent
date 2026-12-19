"""Tests for the Week 2 search layer (app/search.py).

All HTTP is mocked with httpx.MockTransport; no test touches the real
network, and no real API key is used anywhere.
"""
from __future__ import annotations

import asyncio
import json
import logging
from datetime import date

import httpx
import pytest

from app.search import (
    ExaSearchProvider,
    InMemorySearchCache,
    SearchService,
    TavilySearchProvider,
    build_search_service,
    extract_article_links,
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


# Mock of Tavily /extract with format "markdown": same envelope as "text", raw_content is markdown.
NEWS_LIST = "https://www.gdut.edu.cn/xwzx/xyxw.htm"
NEWS_MARKDOWN = """# 学校要闻

![banner](/images/banner.png)

* [我校举办2026年冬季运动会](/info/1001/20001.htm) 2026-12-01
* [2026.11.28 学校召开教学工作会议](https://www.gdut.edu.cn/info/1001/19990.htm)
* [我校与企业签署合作协议](https://news.gdut.edu.cn/a/777.html)

2026年11月20日
[研究生院召开招生宣讲会](info/1002/19950.htm)

[更多](/xwzx.htm) 2026-12-02
[无日期的新闻标题](/info/1001/19000.htm)
[外站新闻标题日期](https://evil.example.com/x.html) 2026-12-03
[首页入口](/) 2026-12-04
[中文链接新闻标题](/info/中文.htm) 2026-12-05
"""


def _markdown_client(seen=None):
    async def handler(request):
        if seen is not None:
            seen["body"] = json.loads(request.content)
        return httpx.Response(200, json={"results": [{"url": NEWS_LIST, "raw_content": NEWS_MARKDOWN}],
                                         "failed_results": []})
    return _mock_client(handler)


def test_extract_requests_markdown_and_parses_dated_article_links():
    seen = {}
    page = asyncio.run(TavilySearchProvider("tvly-test-key", _markdown_client(seen)).extract_page(NEWS_LIST))
    assert seen["body"]["format"] == "markdown"
    assert [(a.date, a.title, a.url) for a in page.articles] == [
        ("2026-12-01", "我校举办2026年冬季运动会", "https://www.gdut.edu.cn/info/1001/20001.htm"),
        ("2026-11-28", "2026.11.28 学校召开教学工作会议", "https://www.gdut.edu.cn/info/1001/19990.htm"),
        ("2026-11-20", "研究生院召开招生宣讲会", "https://www.gdut.edu.cn/xwzx/info/1002/19950.htm"),
    ]
    urls = {a.url for a in page.articles}
    assert "https://news.gdut.edu.cn/a/777.html" not in urls  # no date beside it: never guessed
    assert not any("evil.example.com" in u or "19000" in u or "xwzx.htm" in u for u in urls)
    assert not any(not u.isascii() for u in urls) and "https://www.gdut.edu.cn/" not in urls
    # The flattened text keeps labels but no link targets or image markup.
    assert "我校举办2026年冬季运动会" in page.text and "](" not in page.text and "banner" not in page.text


def test_extract_text_still_works_for_plain_content_without_links():
    page = asyncio.run(TavilySearchProvider("tvly-test-key", _mock_client(
        lambda r: httpx.Response(200, json=EXTRACT_BODY))).extract_page("https://www.gdut.edu.cn/news/1"))
    assert page.text.startswith("正文 第一段 第二段") and page.articles == ()


def test_article_links_never_invented_from_plain_text_dates():
    assert extract_article_links("2026-12-01 我校举办冬季运动会\n无链接", NEWS_LIST) == ()


def test_service_extract_page_caches_articles():
    calls = []

    async def handler(request):
        calls.append(1)
        return httpx.Response(200, json={"results": [{"url": NEWS_LIST, "raw_content": NEWS_MARKDOWN}]})

    service = SearchService([TavilySearchProvider("tvly-test-key", _mock_client(handler))])
    first = asyncio.run(service.extract_page(NEWS_LIST))
    second = asyncio.run(service.extract_page(NEWS_LIST))
    assert len(calls) == 1 and first.articles and second == first


# GDUT-style list pages print dates as MM-DD, no year.
TODAY = date(2026, 12, 19)
SHORT_DATE_MARKDOWN = """* [我校举办冬季运动会](/info/1001/20001.htm) 12-18
* [学校召开教学工作会议](/info/1001/19990.htm)  11/28
[研究生院召开招生宣讲会](/info/1002/19950.htm)
12月05日

2026-12-01
[校园文化节开幕](/info/1002/19900.htm)

[1.2版本发布说明](/info/1003/1.htm) 1.2.3
[年初的新闻通知标题](/info/1003/2.htm) 01-05
[无日期的新闻标题](/info/1001/19000.htm)
"""


def test_year_less_dates_are_parsed_with_the_current_year():
    found = {a.url.rsplit("/", 1)[1]: a.date for a in extract_article_links(SHORT_DATE_MARKDOWN, NEWS_LIST, today=TODAY)}
    assert found["20001.htm"] == "2026-12-18"
    assert found["19990.htm"] == "2026-11-28"
    assert found["19950.htm"] == "2026-12-05"  # date alone on the next line
    assert found["2.htm"] == "2026-01-05"
    assert "19000.htm" not in found and "1.htm" not in found  # undated / version number: never guessed
    assert found["19900.htm"] == "2026-12-01"


def test_year_less_date_in_the_future_belongs_to_the_previous_year():
    links = extract_article_links("[新年联欢会通知](/info/1/1.htm) 12-30", NEWS_LIST, today=date(2027, 1, 3))
    assert [a.date for a in links] == ["2026-12-30"]
    assert extract_article_links("[不存在的日期标题](/info/1/1.htm) 02-30", NEWS_LIST, today=TODAY) == ()


def test_extract_page_logs_why_no_articles_were_parsed(caplog):
    def page_client(markdown):
        return _mock_client(lambda r: httpx.Response(200, json={"results": [{"url": NEWS_LIST, "raw_content": markdown}]}))

    with caplog.at_level(logging.INFO, logger="app.search"):
        asyncio.run(TavilySearchProvider("tvly-test-key", page_client("[一条没有日期的新闻](/info/1/1.htm)")).extract_page(NEWS_LIST))
        asyncio.run(TavilySearchProvider("tvly-test-key", page_client("只有文字 没有链接")).extract_page(NEWS_LIST))
        asyncio.run(TavilySearchProvider("tvly-test-key", page_client("[一条有日期的新闻](/info/1/1.htm) 12-18")).extract_page(NEWS_LIST))
    lines = [r.getMessage() for r in caplog.records if "articles parsed" in r.getMessage()]
    assert "count=0 reason=links found but no dates beside them" in lines[0] and "links=1 dates=0" in lines[0]
    assert "count=0 reason=no markdown links" in lines[1]
    assert "count=1" in lines[2] and "www.gdut.edu.cn/xwzx/xyxw.htm" in lines[2]
    assert "tvly" not in "".join(lines)
