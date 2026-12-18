"""Exercise model tool rounds without a running server or API key."""
import asyncio
import json

import httpx
import pytest

from app import llm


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
