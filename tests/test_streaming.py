"""Live SSE behavior exercised through the chat response with a local HTTP transport."""
from __future__ import annotations

import asyncio
import json
from contextlib import aclosing

import httpx
import pytest
from anyio.lowlevel import checkpoint
from starlette.requests import Request

from app import llm, main

_DONE = b"data: [DONE]\n\n"
_PRIVATE = "private-provider-detail"


def _frame(payload: dict) -> bytes:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\r\n\r\n".encode()


def _chunk(delta: dict, finish: str | None = None) -> bytes:
    return _frame({"choices": [{"index": 0, "delta": delta, "finish_reason": finish}]})


def _answer(text: str) -> bytes:
    return _chunk({"content": text}) + _chunk({}, "stop") + _DONE


def _decode(frame: str):
    assert frame.startswith("data: ") and frame.endswith("\n\n")
    data = frame[6:-2]
    return data if data == "[DONE]" else json.loads(data)


class _Upstream(httpx.AsyncByteStream):
    def __init__(self, *chunks: bytes, tail=None):
        self.chunks = chunks
        self.tail = tail
        self.closed = False

    async def __aiter__(self):
        for chunk in self.chunks:
            yield chunk
        if self.tail is not None:
            chunk = await self.tail()
            if chunk is not None:
                yield chunk

    async def aclose(self):
        # Exercise cleanup even when the downstream task was cancelled.
        await checkpoint()
        self.closed = True


@pytest.fixture
def live_response(monkeypatch):
    monkeypatch.setattr(main.app.state, "chat_cache", main.ResponseCache(), raising=False)
    monkeypatch.setattr(main, "API_KEY", "test-key")
    monkeypatch.setattr(llm, "API_KEY", "test-key")
    monkeypatch.setattr(llm, "BASE_URL", "https://provider.example/v1/")

    async def make_response(provider: httpx.AsyncClient, **request):
        monkeypatch.setattr(main.app.state, "http", provider, raising=False)
        main.reset_chat_rate_limit()
        scope = {"type": "http", "method": "POST", "headers": [], "client": ("testclient", 50000)}
        return await main.chat(main.ChatRequest(**request), Request(scope))

    return make_response


async def _collect(live_response, handler, **request):
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as provider:
        response = await live_response(provider, **request)
        return [_decode(frame) async for frame in response.body_iterator]


def test_chat_delivers_first_delta_while_provider_is_still_open(live_response):
    async def run():
        release = asyncio.Event()
        first = _chunk({"content": "第一段\u2028继续"})
        split = first.index("第".encode()) + 1

        async def finish():
            await release.wait()
            return _answer("第二段")

        async def handler(request):
            assert request.url.path == "/v1/chat/completions"
            assert json.loads(request.content)["stream"] is True
            return httpx.Response(200, stream=_Upstream(first[:split], first[split:-3], first[-3:], tail=finish))

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as provider:
            response = await live_response(provider, message="你好")
            async with aclosing(response.body_iterator) as frames, asyncio.timeout(2):
                assert _decode(await anext(frames)) == {"content": "第一段\u2028继续"}
                release.set()
                assert [_decode(frame) async for frame in frames] == [{"content": "第二段"}, "[DONE]"]

    asyncio.run(run())


def test_stream_rounds_reassemble_calls_and_publish_only_local_sources(live_response):
    first = _Upstream(
        b": hello\r\n\r\ndata: \r\n\r\n",
        _chunk({"role": "assistant", "reasoning_content": "internal "}),
        _chunk({
            "content": "我来查一下。",
            "reasoning_content": "reasoning",
            "tool_calls": [
                {"index": 1, "id": "math", "type": "function", "function": {"name": "calcu", "arguments": '{"expression":"'}},
                {"index": 0, "id": "campus-", "type": "function", "function": {"name": "campus_", "arguments": '{"query":"图'}},
            ],
        }),
        _chunk({"tool_calls": [
            {"index": 0, "id": "lookup", "function": {"name": "lookup", "arguments": '书馆"}'}},
            {"index": 1, "function": {"name": "lator", "arguments": '2+3"}'}},
        ]}),
        _chunk({}, "tool_calls"),
        _frame({"choices": [], "usage": {"total_tokens": 20}}),
        _DONE,
    )
    second = _Upstream(_chunk({"reasoning_content": _PRIVATE}), _answer("结果是 5。https://untrusted.example/"))
    payloads = []

    async def handler(request):
        payloads.append(json.loads(request.content))
        if len(payloads) == 1:
            return httpx.Response(200, stream=first)
        assert first.closed
        return httpx.Response(200, stream=second)

    history = [
        {"role": "user", "content": "旧问题"},
        {"role": "assistant", "content": "旧回答"},
    ]
    message = "MIT 的入口在哪里，再算 2+3"
    events = asyncio.run(_collect(live_response, handler, message=message, history=history, school="gdut"))
    assert len(payloads) == 2
    original = payloads[0]["messages"]
    assert "广东工业大学" in original[0]["content"]
    assert original[1:] == [*history, {"role": "user", "content": message}]
    continuation = payloads[1]["messages"]
    assert continuation[:len(original)] == original
    assistant, campus, math = continuation[len(original):]
    assert assistant["content"] == "我来查一下。"
    assert assistant["reasoning_content"] == "internal reasoning"
    assert [(call["id"], call["function"]["name"]) for call in assistant["tool_calls"]] == [
        ("campus-lookup", "campus_lookup"), ("math", "calculator"),
    ]
    assert campus["role"] == "tool" and campus["tool_call_id"] == "campus-lookup"
    sources = json.loads(campus["content"])
    assert [source["url"] for source in sources] == ["https://libraries.mit.edu/"]
    assert math == {"role": "tool", "tool_call_id": "math", "content": "5"}
    assert events == [
        {"content": "我来查一下。"}, {"content": "结果是 5。https://untrusted.example/"}, {"sources": sources}, "[DONE]",
    ]
    assert second.closed


@pytest.mark.parametrize("final_calls_tool", [False, True])
def test_after_tool_budget_the_last_round_has_no_tools(live_response, monkeypatch, final_calls_tool):
    monkeypatch.setattr(llm, "MAX_TOOL_ROUNDS", 2)
    executed = []
    payloads = []

    def execute():
        executed.append("get_time")
        return "2026-12-11T10:00:00+08:00"

    monkeypatch.setitem(llm.TOOLS["get_time"], "func", execute)

    async def handler(request):
        payloads.append(json.loads(request.content))
        if len(payloads) <= 2 or final_calls_tool:
            body = _chunk({"tool_calls": [{
                "index": 0, "id": f"call-{len(payloads)}", "type": "function",
                "function": {"name": "get_time", "arguments": "{}"},
            }]}, "tool_calls") + _DONE
        else:
            body = _answer("已获取当前时间。")
        return httpx.Response(200, stream=_Upstream(body))

    events = asyncio.run(_collect(live_response, handler, message="现在几点了？"))
    assert executed == ["get_time", "get_time"]
    assert len(payloads) == 3 and all("tools" in item for item in payloads[:-1])
    assert "tools" not in payloads[-1] and "tool_choice" not in payloads[-1]
    assert events[-1] == "[DONE]"
    if final_calls_tool:
        assert len(events) == 2 and "工具调用次数" in events[0]["error"]
    else:
        assert events[:-1] == [{"content": "已获取当前时间。"}]


@pytest.mark.parametrize(("fault", "prefix"), [
    ("http", None),
    ("connect", None),
    ("read", "部分回答"),
    ("provider-error", None),
    ("error-event", None),
    ("invalid-json", "部分回答"),
    ("invalid-delta", None),
    ("invalid-unicode", None),
    ("empty", None),
    ("blank", " "),
    ("usage-only", None),
    ("truncated", "部分回答"),
    ("token-limit", "部分回答"),
])
def test_upstream_faults_send_safe_error_and_done(live_response, fault, prefix):
    async def read_error():
        raise httpx.ReadError(_PRIVATE)

    malformed = {
        "provider-error": _frame({"error": {"message": _PRIVATE}}),
        "error-event": b"event: error\ndata: private-provider-detail\n\n",
        "invalid-json": b"data: private-provider-detail\n\n",
        "invalid-delta": _chunk({"content": ["invalid"]}),
        "invalid-unicode": b'data: {"choices":[{"delta":{"content":"\\ud800"}}]}\n\n',
        "empty": b"",
        "blank": _chunk({}, "stop") + _DONE,
        "usage-only": _frame({"choices": [], "usage": {}}) + _DONE,
        "truncated": _chunk({}, "stop"),
        "token-limit": _chunk({}, "length") + _DONE,
    }
    status = 500 if fault == "http" else 200
    stream = _Upstream(
        _chunk({"content": prefix}) if prefix else b"",
        malformed.get(fault, _PRIVATE.encode() if fault == "http" else b""),
        tail=read_error if fault == "read" else None,
    )

    async def handler(request):
        if fault == "connect":
            raise httpx.ConnectError(_PRIVATE, request=request)
        return httpx.Response(status, stream=stream)

    events = asyncio.run(_collect(live_response, handler, message="你好"))
    if prefix:
        assert events[:-2] == [{"content": prefix}]
        assert set(events[-2]) == {"error"}
        assert "重试" in events[-2]["error"]
    else:
        assert events[0]["content"] == llm.demo_reply("你好")
    assert _PRIVATE not in str(events)
    assert events[-1] == "[DONE]"
    if fault != "connect":
        assert stream.closed


@pytest.mark.parametrize("during_send", [False, True])
def test_disconnect_closes_upstream_even_while_idle_or_sending(live_response, during_send):
    async def run():
        blocked = asyncio.Event()
        forever = asyncio.Event()

        async def idle():
            blocked.set()
            await forever.wait()

        stream = _Upstream(_chunk({"content": "开始"}), tail=idle)

        async def handler(request):
            return httpx.Response(200, stream=stream)

        async def receive():
            await blocked.wait()
            return {"type": "http.disconnect"}

        async def send(event):
            if during_send and event["type"] == "http.response.body":
                await idle()

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as provider:
            response = await live_response(provider, message="你好")
            async with asyncio.timeout(2):
                await response({"type": "http", "asgi": {"spec_version": "2.4"}}, receive, send)
            assert stream.closed

    asyncio.run(run())


def test_live_prompt_uses_selected_language_and_translates_errors(live_response):
    async def handler(request):
        payload = json.loads(request.content)
        assert "interface language is French" in payload["messages"][0]["content"]
        return httpx.Response(503, text="provider detail")

    events = asyncio.run(_collect(live_response, handler, message="Bonjour", language="fr"))
    assert events == [{"content": llm.chat_text("fr", "no_school")}, "[DONE]"]


def test_school_switch_fallback_sources(live_response):
    async def handler(request):
        return httpx.Response(200, content=_answer("请参考图书馆网站。"))

    history = [{"role": "user", "content": "MIT 图书馆"}, {"role": "assistant", "content": "请参考链接。"}]
    events = asyncio.run(_collect(live_response, handler, message="清华呢？", history=history))
    assert [source["url"] for source in events[1]["sources"]] == ["https://lib.tsinghua.edu.cn/"]


def test_embedded_alias_clarification_stays_local_in_live_mode(live_response):
    async def handler(request):
        pytest.fail("School clarification should not call the provider")

    events = asyncio.run(_collect(live_response, handler, message="西南大学图书馆在哪？", school="gdut"))
    assert len(events) == 2 and events[-1] == "[DONE]"
    assert "从目录选择学校" in events[0]["content"]
    assert "sources" not in events[0]


def test_ambiguous_school_clarification_stays_local_in_live_mode(live_response):
    async def handler(request):
        pytest.fail("School clarification should not call the provider")

    events = asyncio.run(_collect(live_response, handler, message="南大图书馆", school="gdut"))
    assert len(events) == 2 and events[-1] == "[DONE]"
    content = events[0]["content"]
    assert "南京大学" in content and "南洋理工大学" in content
    assert set(events[0]["school_choices"]) == {"nju", "ntu-sg"}


def test_backoff_and_rate_limit(live_response, monkeypatch, caplog):
    delays = []
    statuses = iter([503, 429, 200])

    async def sleep(seconds):
        delays.append(seconds)

    async def handler(request):
        status = next(statuses)
        return httpx.Response(status, headers={"Retry-After": "2"} if status == 429 else {},
                              content=_answer("ok"))

    monkeypatch.setattr(llm.asyncio, "sleep", sleep)
    monkeypatch.setattr(llm.random, "uniform", lambda lo, hi: 1.0)
    assert asyncio.run(_collect(live_response, handler, message="你好")) == [{"content": "ok"}, "[DONE]"]
    assert delays == [0.5, 2.0]
    assert "reason=429" in caplog.text and "test-key" not in caplog.text


@pytest.mark.parametrize("status", [401, 429])
def test_no_retry_on_auth_or_long_cooldown(live_response, status):
    calls = []

    async def handler(request):
        calls.append(status)
        return httpx.Response(status, headers={"Retry-After": "120"})

    events = asyncio.run(_collect(live_response, handler, message="广工官网", school="gdut"))
    assert calls == [status]
    assert events[0]["content"] and events[1]["sources"][0]["url"].startswith("https://")
    assert events[-1] == "[DONE]"


def test_timeout_backoff_fallback_then_cache(live_response, monkeypatch):
    calls, delays = [], []

    async def sleep(seconds):
        delays.append(seconds)

    async def handler(request):
        calls.append(request)
        if len(calls) <= 4:
            raise httpx.ConnectTimeout(_PRIVATE)
        return httpx.Response(200, content=_answer("online"))

    monkeypatch.setattr(llm.asyncio, "sleep", sleep)
    monkeypatch.setattr(llm.random, "uniform", lambda lo, hi: 1.0)

    async def run():
        return [await _collect(live_response, handler, message="你好") for _ in range(3)]

    first, second, third = asyncio.run(run())
    assert first[0]["content"] == llm.demo_reply("你好")
    assert second == third == [{"content": "online"}, "[DONE]"]
    assert delays == [0.5, 2.0, 8.0] and len(calls) == 5


def test_total_deadline_falls_back(live_response, monkeypatch):
    async def handler(request):
        await asyncio.Event().wait()

    monkeypatch.setattr(main, "MODEL_TIMEOUT", 0.02)
    events = asyncio.run(_collect(live_response, handler, message="你好"))
    assert events == [{"content": llm.demo_reply("你好")}, "[DONE]"]


def test_cache_expiry_and_scope(monkeypatch):
    from app import chat_cache

    now = 0
    monkeypatch.setattr(chat_cache, "monotonic", lambda: now)
    cache = main.ResponseCache(capacity=2, ttl=5)
    key = main.cache_key("官网", "gdut", "zh", [], "model")
    cache.put(key, ["one"])
    assert cache.get(key) == ("one",)
    assert not cache.get(main.cache_key("官网", "scut", "zh", [], "model"))
    assert not cache.get(main.cache_key("官网", "gdut", "en", [], "model"))
    assert main.cache_key("官网", "gdut", "zh", ["context"], "model") is None
    assert main.cache_key("现在几点", "gdut", "zh", [], "model") is None
    now = 5
    assert cache.get(key) is None
    for i in range(3):
        cache.put(i, ["frame"])
    assert cache.get(0) is None


def test_partial_answer_is_never_replayed_or_cached(live_response):
    calls = []

    async def handler(request):
        calls.append(request)
        body = _chunk({"content": "partial"}) if len(calls) == 1 else _answer("complete")
        return httpx.Response(200, content=body)

    async def run():
        return [await _collect(live_response, handler, message="你好") for _ in range(2)]

    first, second = asyncio.run(run())
    assert first[0] == {"content": "partial"} and "error" in first[1]
    assert second == [{"content": "complete"}, "[DONE]"]
    assert len(calls) == 2


def test_retry_after_date_and_malformed_header():
    assert llm._retry_after("Fri, 31 Dec 2099 23:59:59 GMT") > 8
    assert llm._retry_after("not a date") == 0
