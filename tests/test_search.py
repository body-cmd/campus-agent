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


# --- Real GDUT news-list layout -------------------------------------------------------------------
# https://www.gdut.edu.cn/index/ggxw.htm renders every item as <A href><P>title</P><I>date</I></A>: the date is an
# <I> element INSIDE the anchor, not text beside it. A markdown converter that drops <i> (as Tavily's did, dates=0)
# leaves bare links. The fixtures are verbatim excerpts of the live page (see tests/fixtures).
from pathlib import Path  # noqa: E402

from app import search as search_module  # noqa: E402
from app.search import clean_page_url, html_to_markdown  # noqa: E402

FIXTURES = Path(__file__).parent / "fixtures"
GGXW = "https://www.gdut.edu.cn/index/ggxw.htm"
GGXW_23 = "https://www.gdut.edu.cn/index/ggxw/23.htm"


def test_clean_page_url_collapses_double_slash_in_path_only():
    assert clean_page_url("https://www.gdut.edu.cn//index/ggxw/23.htm") == GGXW_23
    assert clean_page_url("https://www.gdut.edu.cn/a//b///c.htm?u=http://x.cn//y#f") == \
        "https://www.gdut.edu.cn/a/b/c.htm?u=http://x.cn//y#f"
    assert clean_page_url(GGXW) == GGXW


def test_real_page_html_becomes_markdown_links_with_the_date_inside_the_label():
    md = html_to_markdown((FIXTURES / "gdut_ggxw.html").read_text(encoding="utf-8"))
    assert "[广东工业大学与香港都会大学签署创新创业人才培养框架合作协议v 2026-12-18](../info/1709/24122.htm)" in md
    assert "<" not in md and "padding-left" not in md


def test_real_current_list_page_dates_and_relative_links_are_parsed():
    md = html_to_markdown((FIXTURES / "gdut_ggxw.html").read_text(encoding="utf-8"))
    found = extract_article_links(md, GGXW, today=date(2026, 12, 19))
    assert [(a.date, a.url) for a in found] == [
        ("2026-12-18", "https://www.gdut.edu.cn/info/1709/24122.htm"),
        ("2026-12-18", "https://www.gdut.edu.cn/info/1709/24120.htm"),
        ("2026-12-16", "https://www.gdut.edu.cn/info/1709/24117.htm"),
        ("2026-12-16", "https://www.gdut.edu.cn/info/1709/24116.htm"),
        ("2026-12-15", "https://www.gdut.edu.cn/info/1709/24114.htm"),
    ]
    assert found[0].title == "广东工业大学与香港都会大学签署创新创业人才培养框架合作协议v"  # trailing date cut off
    assert not any(a.url.rstrip("/").endswith("gdut.edu.cn") for a in found)  # no homepage / nav links


def test_real_page_23_with_double_slash_url_and_http_news_host():
    md = html_to_markdown((FIXTURES / "gdut_ggxw_23.html").read_text(encoding="utf-8"))
    found = extract_article_links(md, "https://www.gdut.edu.cn//index/ggxw/23.htm", today=date(2026, 12, 19))
    assert [(a.date, a.url) for a in found] == [
        ("2016-01-27", "https://www.gdut.edu.cn/info/1709/22954.htm"),
        ("2016-01-14", "https://www.gdut.edu.cn/info/1709/16336.htm"),
        ("2015-11-10", "https://www.gdut.edu.cn/info/1709/7428.htm"),
        ("2015-10-31", "http://gdutnews.gdut.edu.cn/neirongye.jsp?urltype=news.NewsContentUrl&wbtreeid=1013&wbnewsid=4378"),
        ("2015-10-28", "http://gdutnews.gdut.edu.cn/content.aspx?id=1350"),
    ]


@pytest.mark.parametrize("markdown", [
    "[学校召开卓越工程师培养工作会 2026-12-14](/info/1709/1.htm)",                     # date at the end of the label
    "[2026-12-14 学校召开卓越工程师培养工作会](/info/1709/1.htm)",                     # date at the start of the label
    "[学校召开卓越工程师培养工作会\n\n2026-12-14](/info/1709/1.htm)",                   # label spanning lines
    "[学校召开卓越工程师培养工作会](/info/1709/1.htm)\n\n2026-12-14",                  # date line below
    "2026-12-14\n\n[学校召开卓越工程师培养工作会](/info/1709/1.htm)",                  # date line above
    "| [学校召开卓越工程师培养工作会](/info/1709/1.htm) | 2026-12-14 |",               # table column
    "2026年12月14日 · [学校召开卓越工程师培养工作会](/info/1709/1.htm)",               # date before, same line
])
def test_date_arrangements_all_pair_with_their_link(markdown):
    found = extract_article_links(markdown, GGXW, today=date(2026, 12, 19))
    assert [(a.date, a.url) for a in found] == [("2026-12-14", "https://www.gdut.edu.cn/info/1709/1.htm")]


def test_repeated_date_below_and_date_above_layouts_pair_every_item():
    below = "\n".join(f"[第{n}条校园新闻标题](/info/1709/{n}.htm)\n2026-12-{10 + n}\n" for n in range(1, 4))
    above = "\n".join(f"2026-12-{10 + n}\n[第{n}条校园新闻标题](/info/1709/{n}.htm)\n" for n in range(1, 4))
    for markdown in (below, above):
        found = extract_article_links(markdown, GGXW, today=date(2026, 12, 19))
        assert [(a.url.rsplit("/", 1)[1], a.date) for a in found] == [
            ("1.htm", "2026-12-11"), ("2.htm", "2026-12-12"), ("3.htm", "2026-12-13")]


def test_year_less_label_date_needs_a_space_and_versions_are_not_dates():
    assert extract_article_links("[1.2版本发布说明](/info/1/1.htm)", GGXW, today=TODAY) == ()
    found = extract_article_links("[元旦放假通知 12-18](/info/1/2.htm)", GGXW, today=TODAY)
    assert [(a.title, a.date) for a in found] == [("元旦放假通知", "2026-12-18")]


def _no_date_markdown(n=12):
    """What the live log reported: links present, dates=0."""
    return "\n".join(f"[第{i}条校园新闻标题](../../info/1709/{100 + i}.htm)" for i in range(n))


def _html_fallback_client(html, seen):
    async def handler(request):
        seen.append(request.method)
        if request.method == "POST":
            return httpx.Response(200, json={"results": [{"url": GGXW_23, "raw_content": _no_date_markdown()}]})
        return httpx.Response(200, headers={"content-type": "text/html; charset=utf-8"}, content=html.encode("utf-8"))
    return _mock_client(handler)


def test_dateless_markdown_falls_back_to_the_pages_own_html(monkeypatch, caplog):
    async def public(host):
        return True
    monkeypatch.setattr(search_module, "_host_is_public", public)
    html = (FIXTURES / "gdut_ggxw_23.html").read_text(encoding="utf-8")
    seen = []
    with caplog.at_level(logging.INFO, logger="app.search"):
        page = asyncio.run(TavilySearchProvider("tvly-test-key", _html_fallback_client(html, seen))
                           .extract_page("https://www.gdut.edu.cn//index/ggxw/23.htm"))
    assert seen == ["POST", "GET"]
    assert [a.date for a in page.articles][:2] == ["2016-01-27", "2016-01-14"]
    assert page.articles[0].url == "https://www.gdut.edu.cn/info/1709/22954.htm"
    messages = " ".join(r.getMessage() for r in caplog.records)
    assert "links found but no dates beside them" in messages and "html fallback: page=www.gdut.edu.cn/index/ggxw/23.htm count=5" in messages
    assert "tvly" not in messages


def test_html_fallback_never_fetches_a_non_public_host_or_a_page_with_few_links(monkeypatch):
    async def private(host):
        return False
    monkeypatch.setattr(search_module, "_host_is_public", private)
    html = (FIXTURES / "gdut_ggxw_23.html").read_text(encoding="utf-8")
    seen = []
    page = asyncio.run(TavilySearchProvider("tvly-test-key", _html_fallback_client(html, seen)).extract_page(GGXW_23))
    assert seen == ["POST"] and page.articles == () and page.text

    async def public(host):
        return True
    monkeypatch.setattr(search_module, "_host_is_public", public)
    seen.clear()
    few = _mock_client(lambda r: (seen.append(r.method), httpx.Response(
        200, json={"results": [{"url": GGXW_23, "raw_content": "[一篇普通文章](/info/1/1.htm) 正文"}]}))[1])
    asyncio.run(TavilySearchProvider("tvly-test-key", few).extract_page(GGXW_23))
    assert seen == ["POST"]


def test_html_fallback_failure_or_non_html_degrades_quietly(monkeypatch):
    async def public(host):
        return True
    monkeypatch.setattr(search_module, "_host_is_public", public)

    def client(get_response):
        async def handler(request):
            if request.method == "POST":
                return httpx.Response(200, json={"results": [{"url": GGXW_23, "raw_content": _no_date_markdown()}]})
            return get_response
        return _mock_client(handler)

    for response in (httpx.Response(500), httpx.Response(200, headers={"content-type": "application/pdf"}, content=b"%PDF")):
        page = asyncio.run(TavilySearchProvider("tvly-test-key", client(response)).extract_page(GGXW_23))
        assert page.articles == () and page.text


def test_search_result_urls_lose_double_slashes():
    body = {"results": [{"title": "广工新闻", "url": "https://www.gdut.edu.cn//index/ggxw/23.htm", "content": "x", "score": 1}]}
    client = _mock_client(lambda r: httpx.Response(200, json=body))
    results = asyncio.run(TavilySearchProvider("tvly-test-key", client).search("广工 新闻"))
    assert [r.url for r in results] == [GGXW_23]


def test_current_list_url_stale_check_and_title_matching():
    from app.search import ArticleLink, current_list_url, is_stale, match_articles

    assert current_list_url("https://www.gdut.edu.cn//index/ggxw/23.htm?x=1#a") == GGXW
    assert current_list_url("https://www.gdut.edu.cn/index/ggxw.htm") is None
    assert current_list_url("https://www.gdut.edu.cn/") is None
    old = (ArticleLink("某条旧新闻标题", "https://www.gdut.edu.cn/info/1/1.htm", "2016-01-27"),)
    new = (ArticleLink("某条新新闻标题", "https://www.gdut.edu.cn/info/1/2.htm", "2026-12-18"),)
    assert is_stale(old, TODAY) and not is_stale(new, TODAY) and not is_stale((), TODAY)
    both = old + new
    assert match_articles("近日，某条新新闻标题 在校内举行", both) == new
    assert match_articles("某条新新…", both) == ()  # cut-off titles under 12 chars never guess
    assert match_articles("", both) == ()
    long = (ArticleLink("学校举办擎旗班第一期党员骨干先锋赋能研修班", "https://www.gdut.edu.cn/info/1/3.htm", "2026-12-16"),)
    assert match_articles("学校举办“擎旗班”第一期党员骨干…", long) == long


def test_full_news_list_keeps_links_after_fifteenth_row():
    from app.search import extract_article_links, html_to_markdown

    html = "".join(f'<li><a href="/item/{i}"><p>校园新闻第{i}条</p><i>2026-12-04</i></a></li>'
                   for i in range(1, 20))
    articles = extract_article_links(html_to_markdown(html), "https://example.edu/news")
    assert [a.url for a in articles[15:]] == [f"https://example.edu/item/{i}" for i in range(16, 20)]

@pytest.mark.parametrize("status", [401, 429, 500])
def test_tavily_http_failures_degrade_as_search_errors(status):
    async def handler(request):
        return httpx.Response(status, text="provider detail")
    provider = TavilySearchProvider("test-key", _mock_client(handler))
    with pytest.raises(Exception, match=str(status)):
        asyncio.run(provider.search("campus"))

@pytest.mark.parametrize("response", [httpx.Response(200, content=b""), httpx.Response(200, content=b"{bad")])
def test_tavily_empty_or_malformed_json_degrades(response):
    async def handler(request):
        return response
    provider = TavilySearchProvider("test-key", _mock_client(handler))
    with pytest.raises(Exception, match="invalid JSON"):
        asyncio.run(provider.search("campus"))

def test_tavily_timeout_retries_then_degrades():
    calls = 0
    async def handler(request):
        nonlocal calls
        calls += 1
        raise httpx.ReadTimeout("timed out", request=request)
    provider = TavilySearchProvider("test-key", _mock_client(handler))
    with pytest.raises(Exception, match="unavailable"):
        asyncio.run(provider.search("campus"))
    assert calls == 2

def test_search_service_malformed_records_and_honest_fallback():
    class Broken:
        name = "broken"
        async def search(self, query, **kwargs):
            return [{"url": None}, "bad"]
    service = SearchService([Broken()])
    outcome = asyncio.run(service.search("campus"))
    assert outcome.results == ()
    assert outcome.degraded
    assert "usable" in outcome.degraded
