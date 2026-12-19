"""Exercise model tool rounds without a running server or API key."""
import asyncio
import json

import httpx
import pytest

from app import llm


def _patch_extract(monkeypatch, extract):
    """Mock the plain-text extract; llm reads pages through extract_page, which wraps it."""
    from app.search import ExtractedPage
    monkeypatch.setattr(llm._search, "extract", extract)

    async def extract_page(url):
        return ExtractedPage(await extract(url))

    monkeypatch.setattr(llm._search, "extract_page", extract_page)


@pytest.fixture(autouse=True)
def no_live_extract(monkeypatch):
    """Keep every test off the network even if a developer has TAVILY_API_KEY set."""
    from unittest.mock import AsyncMock
    _patch_extract(monkeypatch, AsyncMock(return_value=""))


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

    _patch_extract(monkeypatch, AsyncMock(return_value="开放时间（图片）"))

    async def handler(request):
        messages = json.loads(request.content)["messages"]
        system = messages[0]["content"]
        assert ("07:30–22:30" in system) == bool(expected_calls)
        if expected_calls:
            assert "番禺校区周一至周五 08:30–22:30，周六、周日 09:30–21:00" in system
            assert "https://library.gdut.edu.cn/bggk/kfsj.htm" in system
            assert "2026-12-19" in system
            assert "开放时间（图片）" in messages[-1]["content"]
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


def _run_news_question(monkeypatch, extract, extra=0, page=None):
    from unittest.mock import AsyncMock
    from app.search import SearchOutcome, SearchResult

    top = SearchResult("news", "https://www.gdut.edu.cn/news/1", "snippet-one", 0.9)
    other = SearchResult("other", "https://www.gdut.edu.cn/news/2", "snippet-two", 0.5)
    more = tuple(SearchResult(f"n{i}", f"https://www.gdut.edu.cn/news/{i + 3}", f"snippet-{i + 3}", 0.1)
                 for i in range(extra))
    monkeypatch.setattr(llm._search, "search",
                        AsyncMock(return_value=SearchOutcome(results=(top, other, *more))))
    _patch_extract(monkeypatch, extract)
    if page is not None:
        monkeypatch.setattr(llm._search, "extract_page", AsyncMock(return_value=page))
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


def test_extract_top_failure_falls_through_to_second_result(monkeypatch):
    from unittest.mock import AsyncMock

    extract = AsyncMock(side_effect=["", "SECOND-FULLTEXT"])
    prompt = _run_news_question(monkeypatch, extract)
    assert [c.args[0] for c in extract.await_args_list] == [
        "https://www.gdut.edu.cn/news/1", "https://www.gdut.edu.cn/news/2"]
    assert "SECOND-FULLTEXT" in prompt and "snippet-one" in prompt and "snippet-two" in prompt


def test_extract_all_failures_fall_back_to_snippets(monkeypatch):
    from unittest.mock import AsyncMock

    extract = AsyncMock(return_value="")
    prompt = _run_news_question(monkeypatch, extract)
    assert extract.await_count == 2  # only two results exist
    assert "snippet-one" in prompt and "snippet-two" in prompt and '"text"' not in prompt


def test_extract_attempts_bounded_at_three(monkeypatch):
    from unittest.mock import AsyncMock

    extract = AsyncMock(return_value="")
    prompt = _run_news_question(monkeypatch, extract, extra=4)  # six results with snippets
    assert extract.await_count == 3 == llm._EXTRACT_MAX_ATTEMPTS
    assert '"text"' not in prompt and "snippet-3" in prompt
    extract = AsyncMock(side_effect=["", "", "THIRD-FULLTEXT", "never"])
    prompt = _run_news_question(monkeypatch, extract, extra=4)
    assert extract.await_count == 3 and "THIRD-FULLTEXT" in prompt


def test_news_evidence_attaches_each_url_and_forbids_false_fetch_disclaimer(monkeypatch):
    from unittest.mock import AsyncMock

    prompt = _run_news_question(monkeypatch, AsyncMock(return_value="FULLTEXT 2026-12-01"))
    for url in ("https://www.gdut.edu.cn/news/1", "https://www.gdut.edu.cn/news/2"):
        assert url in prompt
    # Each url sits in the same JSON object as the excerpt it supports.
    assert '"url": "https://www.gdut.edu.cn/news/1", "excerpt": "snippet-one"' in prompt
    assert '"url": "https://www.gdut.edu.cn/news/2", "excerpt": "snippet-two"' in prompt
    assert "cite the url of the excerpt that supports it right next to that item" in prompt
    assert "never substitute the university homepage or invent a link" in prompt
    assert "do not say you cannot fetch or access information in real time" in prompt
    assert "only limitations that are actually true" in prompt
    # The model must emit clean URLs: the renderer once linked prose glued onto a URL.
    assert "[short title](https://full-url)" in prompt
    assert "Never put a space, Chinese text, full-width punctuation, a closing parenthesis" in prompt
    assert "never put a sentence in the link target" in prompt


def test_snippet_only_evidence_still_carries_urls_and_instructions(monkeypatch):
    from unittest.mock import AsyncMock

    prompt = _run_news_question(monkeypatch, AsyncMock(return_value=""))
    assert "https://www.gdut.edu.cn/news/1" in prompt and "https://www.gdut.edu.cn/news/2" in prompt
    assert "cite the url of the excerpt" in prompt and '"text"' not in prompt


@pytest.mark.parametrize(("day", "hours"), [(18, "08:30–22:30"), (19, "09:30–21:00")])
def test_gdut_regular_hours_in_beijing(monkeypatch, day, hours):
    from datetime import datetime, timezone

    class Clock(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 12, day - 1, 16, tzinfo=timezone.utc).astimezone(tz)

    monkeypatch.setattr(llm, "datetime", Clock)
    reply = llm.demo_reply("广工图书馆今天几点开门")
    assert "大学城、龙洞、东风路、揭阳校区每天 07:30–22:30" in reply
    assert f"北京时间 2026-12-{day}" in reply
    assert f"番禺为 {hours}" in reply
    assert "临时调整以馆方公告为准" in reply
    assert "https://library.gdut.edu.cn/bggk/kfsj.htm" in reply
    assert "番禺" not in llm.demo_reply("清华图书馆今天几点开门")


def test_article_urls_attached_to_extracted_evidence_and_prompt_says_to_cite_them(monkeypatch):
    from unittest.mock import AsyncMock
    from app.search import ArticleLink, ExtractedPage

    article = "https://www.gdut.edu.cn/info/1001/20001.htm"
    page = ExtractedPage("学校要闻 2026-12-01 冬季运动会", (ArticleLink("冬季运动会", article, "2026-12-01"),))
    prompt = _run_news_question(monkeypatch, AsyncMock(return_value=""), page=page)
    assert '"articles": [{"date": "2026-12-01", "title": "冬季运动会", "url": "%s"}]' % article in prompt
    assert "cite the article url whose date and title match" in prompt


def test_no_articles_key_when_page_has_no_dated_links(monkeypatch):
    from unittest.mock import AsyncMock

    prompt = _run_news_question(monkeypatch, AsyncMock(return_value="FULLTEXT 2026-12-01"))
    assert "FULLTEXT" in prompt and '\"articles\": [' not in prompt and '"articles": [' not in prompt


def test_articles_step_logs_its_outcome(monkeypatch, caplog):
    import logging
    from unittest.mock import AsyncMock
    from app.search import ArticleLink, ExtractedPage

    page = ExtractedPage("学校要闻", (ArticleLink("冬季运动会", "https://www.gdut.edu.cn/info/1/1.htm", "2026-12-18"),))
    with caplog.at_level(logging.INFO, logger="app.llm"):
        _run_news_question(monkeypatch, AsyncMock(return_value=""), page=page)
        _run_news_question(monkeypatch, AsyncMock(return_value="FULLTEXT"))
    lines = [r.getMessage() for r in caplog.records if "articles step" in r.getMessage()]
    assert len(lines) == 2
    assert "article_links=1" in lines[0] and "https://www.gdut.edu.cn/news/1" in lines[0]
    assert "article_links=0 (none parsed" in lines[1]


def test_failed_extract_then_markdown_extract_supplies_article_links(monkeypatch):
    """Top result cannot be read (e.g. the homepage 404s): the next result's markdown extract is used."""
    from unittest.mock import AsyncMock
    from app.search import ArticleLink, ExtractedPage

    article = "https://www.gdut.edu.cn/info/1001/20001.htm"
    pages = [ExtractedPage(""), ExtractedPage("学校要闻 12-18", (ArticleLink("冬季运动会", article, "2026-12-18"),))]
    prompt = _run_news_question(monkeypatch, AsyncMock(return_value=""), page=None)
    monkeypatch.setattr(llm._search, "extract_page", AsyncMock(side_effect=pages))
    seen = []

    async def handler(request):
        seen.append(str(json.loads(request.content)["messages"]))
        return stream({"content": "答复"}, "stop")

    async def collect():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return [e async for e in llm.chat_with_model("广东工业大学最近有什么新闻", client)]

    asyncio.run(collect())
    assert article in seen[0] and "snippet-one" in seen[0]


def test_list_page_url_is_the_citation_when_no_article_url_exists(monkeypatch):
    """The extracted page has no parsable article links: evidence must carry the list page as the url to cite,
    only that url (nothing invented), and the instruction must forbid falling back to the homepage."""
    from unittest.mock import AsyncMock
    from app.search import ExtractedPage

    prompt = _run_news_question(monkeypatch, AsyncMock(return_value=""), page=ExtractedPage("学校要闻 12-18 冬季运动会"))
    assert '"cite_url": "https://www.gdut.edu.cn/news/1"' in prompt
    assert '"articles": [' not in prompt
    assert "cite_url" in llm._SEARCH_INSTRUCTIONS and "not the homepage" in llm._SEARCH_INSTRUCTIONS
    assert "never substitute the university homepage or invent a link" in llm._SEARCH_INSTRUCTIONS


def test_cite_url_absent_when_article_urls_exist(monkeypatch):
    from unittest.mock import AsyncMock
    from app.search import ArticleLink, ExtractedPage

    page = ExtractedPage("学校要闻", (ArticleLink("冬季运动会", "https://www.gdut.edu.cn/info/1/1.htm", "2026-12-18"),))
    prompt = _run_news_question(monkeypatch, AsyncMock(return_value=""), page=page)
    assert '"articles": [' in prompt and '"cite_url": "' not in prompt


# ---- archive page vs. current list page, and structural article citations ------------------------------------

_FIXTURES = __import__("pathlib").Path(__file__).parent / "fixtures"
_ARCHIVE = "https://www.gdut.edu.cn/index/ggxw/23.htm"
_CURRENT = "https://www.gdut.edu.cn/index/ggxw.htm"
_QUESTION = "广东工业大学最近有什么新闻"


def _live_service(monkeypatch, *, current_status=200, seen=None, plain_text=None):
    """A real SearchService over a mocked Tavily extract (date-less markdown of the ARCHIVE page, as live)
    and mocked page HTML: archive fixture at /23.htm, current fixture at /ggxw.htm."""
    import app.search as search_module
    from unittest.mock import AsyncMock
    from app.search import SearchOutcome, SearchResult, SearchService, TavilySearchProvider

    seen = [] if seen is None else seen

    async def public(host):
        return True

    async def handler(request):
        seen.append((request.method, request.url.path))
        if request.method == "POST":  # Tavily extract: links but no dates
            body = "\n".join(f"[第{i}条旧新闻标题](../../info/1709/{100 + i}.htm)" for i in range(8))
            url = json.loads(request.content)["urls"][0]
            return httpx.Response(200, json={"results": [
                {"url": url, "raw_content": body if plain_text is None else plain_text},
            ]})
        if request.url.path == "/index/mtgg.htm":
            return httpx.Response(200, headers={"content-type": "text/html; charset=utf-8"},
                                  content=(_FIXTURES / "gdut_mtgg.html").read_bytes())
        name = "gdut_ggxw_23.html" if request.url.path.endswith("/23.htm") else "gdut_ggxw.html"
        if request.url.path == "/index/ggxw.htm" and current_status != 200:
            return httpx.Response(current_status)
        return httpx.Response(200, headers={"content-type": "text/html; charset=utf-8"},
                              content=(_FIXTURES / name).read_bytes())

    from datetime import date
    monkeypatch.setattr(search_module, "_host_is_public", public)
    monkeypatch.setattr(search_module, "_today_cst", lambda: date(2026, 12, 19))
    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    service = SearchService([TavilySearchProvider("tvly-test-key", client)])
    hits = (
        SearchResult("广工要闻", _ARCHIVE, "学校要闻 往期新闻列表", 0.9),
        SearchResult("研修班", "https://www.gdut.edu.cn/xw/7.htm", "学校举办“擎旗班”第一期党员骨干先锋赋能研修班，近日在大学城举行", 0.5),
    )
    monkeypatch.setattr(service, "search", AsyncMock(return_value=SearchOutcome(results=hits, provider="tavily")))
    monkeypatch.setattr(llm, "_search", service)
    return service, seen


def _ask(prompt_sink, question=_QUESTION, language=None):
    async def handler(request):
        prompt_sink.append(str(json.loads(request.content)["messages"]))
        return stream({"content": "答复"}, "stop")

    async def collect():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return [e async for e in llm.chat_with_model(question, client, language=language)]

    asyncio.run(collect())
    return prompt_sink[0]


@pytest.mark.parametrize("question", ["Any recent news at GDUT?", "GDUT news", "Latest GDUT news with a link"])
def test_english_news_uses_official_list_and_preserves_article_links(monkeypatch, question):
    service, seen = _live_service(monkeypatch)
    prompt = _ask([], question, "en")
    service.search.assert_awaited_once()
    assert "广工要闻 site:www.gdut.edu.cn" in service.search.await_args.args[0]
    assert question in prompt and "interface language is English" in prompt
    assert "translate every Chinese headline into English" in prompt
    assert "(original Chinese title)" in prompt
    assert "广东工业大学与香港都会大学签署创新创业人才培养框架合作协议" in prompt
    assert ("GET", "/index/ggxw.htm") in seen
    assert '"date": "2026-12-18"' in prompt
    assert '"url": "https://www.gdut.edu.cn/info/1709/24122.htm"' in prompt
    assert _ARCHIVE not in prompt


def test_archive_hit_is_replaced_by_the_current_list_page_with_recent_article_urls(monkeypatch):
    _, seen = _live_service(monkeypatch)
    prompt = _ask([])
    # recent items, each with its own real article url and date; nothing from the 2016 archive
    assert ('{"date": "2026-12-18", "title": "广东工业大学与香港都会大学签署创新创业人才培养框架合作协议v", '
            '"url": "https://www.gdut.edu.cn/info/1709/24122.htm"}') in prompt
    assert "https://www.gdut.edu.cn/info/1709/24114.htm" in prompt and "2016-" not in prompt
    # the evidence entry now names the current list page, never the archive page or the homepage
    assert f"'url': '{_CURRENT}'" not in prompt  # JSON, not a Python repr
    assert f'"url": "{_CURRENT}"' in prompt and _ARCHIVE not in prompt
    assert ("GET", "/index/ggxw.htm") in seen


def test_snippet_naming_an_article_carries_that_articles_url(monkeypatch):
    _live_service(monkeypatch)
    prompt = _ask([])
    snippet_entry = prompt[prompt.index('"url": "https://www.gdut.edu.cn/xw/7.htm"'):]
    assert ('"articles": [{"date": "2026-12-16", "title": "学校举办“擎旗班”第一期党员骨干先锋赋能研修班", '
            '"url": "https://www.gdut.edu.cn/info/1709/24116.htm"}]') in snippet_entry
    assert '"cite_url": "' not in prompt  # every cited page has real article urls


def test_current_page_unreachable_keeps_archive_urls_and_never_invents_any(monkeypatch):
    _live_service(monkeypatch, current_status=500)
    prompt = _ask([])
    assert _CURRENT not in prompt
    assert "info/1709/24122.htm" not in prompt  # nothing recent was ever parsed, so nothing recent is cited
    assert '"url": "%s"' % _ARCHIVE in prompt


def test_fresh_pages_cause_no_extra_fetch_and_list_url_is_cited_only_without_articles(monkeypatch):
    from unittest.mock import AsyncMock
    from app.search import ArticleLink, ExtractedPage
    from app.search import current_list_url

    fresh = ExtractedPage("学校要闻", (ArticleLink("冬季运动会", "https://www.gdut.edu.cn/info/1/1.htm", "2026-12-18"),))
    prompt = _run_news_question(monkeypatch, AsyncMock(return_value=""), page=fresh)
    assert '"articles": [' in prompt and '"cite_url": "' not in prompt
    bare = _run_news_question(monkeypatch, AsyncMock(return_value=""), page=ExtractedPage("学校要闻 12-18"))
    assert '"cite_url": "https://www.gdut.edu.cn/news/1"' in bare and '"articles": [' not in bare
    assert current_list_url("https://www.gdut.edu.cn/index/ggxw/23.htm") == "https://www.gdut.edu.cn/index/ggxw.htm"
    assert current_list_url("https://www.gdut.edu.cn/index/ggxw.htm") is None


def test_secondary_list_matches_its_own_headlines_and_keeps_unlinked_text(monkeypatch):
    from app.search import SearchResult, SearchOutcome

    service, seen = _live_service(monkeypatch)
    media = "https://www.gdut.edu.cn/index/mtgg.htm"
    snippet = ("2026-12-17 【仪器信息网】探索不止，步履不停--对话赛默飞高校分析测试青年人才支撑计划入选人与平台导师 "
               "2026-12-16 【广州日报】建军百年，等你入列！广州启动2027年国防教育暨征兵宣传进百校活动 "
               "2026-12-14 【南方+】科技助农结“甜果”！广东工业大学科技特派员持续助力澄海林檎产业发展 "
               "2026-12-14 【广州日报】广工：把论文写在大湾区先进制造业产线里｜广东高校分类改革实录① "
               "2026-12-14 只有文字没有链接的新闻 学校举办“擎旗班”第一期党员骨干先锋赋能研修班")
    service.search.return_value = SearchOutcome(results=(
        SearchResult("广工要闻", _ARCHIVE, "往期新闻"),
        SearchResult("媒体广工", media, snippet),
    ))
    prompt = _ask([])
    entry = prompt[prompt.index(f'"url": "{media}"'):]
    for article in ("24119", "24115", "24112", "24111"):
        assert entry.count(f"https://www.gdut.edu.cn/info/2045/{article}.htm") == 1
    assert "info/1709/24116.htm" in entry
    assert "只有文字没有链接的新闻" in entry and '"title": "只有文字没有链接的新闻"' not in entry
    assert seen.count(("GET", "/index/mtgg.htm")) == 1
    assert sum(method == "POST" for method, _ in seen) == 1


def test_plain_extract_does_not_disable_dated_html_sources(monkeypatch):
    from app.search import SearchOutcome, SearchResult

    media = "https://www.gdut.edu.cn/index/mtgg.htm"
    news = "2026-12-16 学校举办“擎旗班”第一期党员骨干先锋赋能研修班"
    other = "2026-12-17 【仪器信息网】探索不止，步履不停--对话赛默飞高校分析测试青年人才支撑计划入选人与平台导师"
    for body in (news, ""):  # text without hrefs, then all extracts empty
        service, seen = _live_service(monkeypatch, plain_text=body)
        service.search.return_value = SearchOutcome(results=(
            SearchResult("广工要闻", _CURRENT, news),
            SearchResult("媒体广工", media, other),
        ))
        prompt = _ask([])
        assert "https://www.gdut.edu.cn/info/1709/24116.htm" in prompt
        assert "https://www.gdut.edu.cn/info/2045/24119.htm" in prompt
        assert '"cite_url": "' not in prompt
        assert seen.count(("GET", "/index/mtgg.htm")) == 1
        assert seen.count(("GET", "/index/ggxw.htm")) == 1
