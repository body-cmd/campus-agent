import asyncio
from datetime import datetime
import json
from urllib.parse import urlsplit

from fastapi.testclient import TestClient

from app import llm, tools
from app.campus import local_resources, resolve_school_mentions
from app.chat_cache import cache_key
from app.main import app
from app.rag import competitions as c


def test_schema():
    events = c.records()
    ids = {e["id"] for e in events}
    assert len(events) == len(ids) == 185
    families = {e["family"] for e in events}
    assert len(families) == 146 and families <= {r["id"] for r in c.read("catalog")}
    assert c.META["checked"] == "2026-10-25"
    for e in events:
        assert e["sources"] and e["title"] and e["level"] and e["category"] and e["fee"]
        assert e["scope"] in {"全国", "广东", "广工", "特定学院", "待核"}
        assert e["precision"] in {"分钟", "日", "月", "未知"}
        assert e["author_comment"] and e["star"] is None
        for source in e["sources"]:
            assert urlsplit(source["url"]).scheme in {"http", "https"}
    windows = c.read("windows")
    assert len(windows) == 27 and len({w["event_id"] for w in windows}) == 23
    for w in windows:
        assert w["event_id"] in ids and w["nature"] == "正式报名"
        start = datetime.fromisoformat(w["start"] or w["confirmed_open"])
        if w["precision"] == "月":
            assert start < datetime.strptime(w["end"], "%Y-%m")
        else:
            assert start <= datetime.fromisoformat(w["end"])


def test_page_and_calendar(monkeypatch):
    monkeypatch.setattr(c, "now", lambda: datetime(2026, 12, 18, 14, 1, tzinfo=c.ZONE))
    client = TestClient(app)
    assert "竞赛索引" in client.get("/competitions").text
    assert 'href="/competitions"' in client.get("/").text
    rows = client.get("/api/competitions").json()["events"]
    assert len(rows) == 185
    blue = next(e for e in rows if e["id"] == "28")
    assert blue["windows"][0]["state"] == "已过期"
    assert any(e["preparing"] for e in rows)
    assert any(w["month"] for e in rows for w in e["windows"])


def test_local_and_tool():
    q = "蓝桥杯报名时间"
    hits = local_resources(q, "gdut")
    reply = llm.local_reply(q, hits, resolve_school_mentions(q), demo=True)
    assert "2026-12-18T14:00" in reply and "2026-10-25" in reply
    assert "蓝桥杯" in json.loads(tools.campus_lookup(q, "gdut"))[0]["title"]
    assert "库中没有" in local_resources("虚构星际杯比赛报名", "gdut")[0].description
    assert "美国" in local_resources("美赛报名", "gdut")[0].title


def test_cloud(monkeypatch):
    async def provider(client, payload):
        context = payload["messages"][0]["content"]
        assert "蓝桥杯" in context and "2026-10-25" in context and "300元" in context
        assert "tools" not in payload
        yield json.dumps({"choices": [{"delta": {"content": "已过期"}, "finish_reason": "stop"}]})
    monkeypatch.setattr(llm, "_provider_chunks", provider)

    async def run(q):
        return [item async for item in llm.chat_with_model(q, None, school="gdut")]
    events = asyncio.run(run("蓝桥杯报名费用"))
    assert "2026-10-25" in events[0]["content"]
    assert "蓝桥杯" in events[-1]["sources"][0]["title"]
    assert "库中没有" in asyncio.run(run("虚构星际杯比赛报名"))[0]["content"]


def test_date_version_cache(monkeypatch):
    def key():
        return cache_key("今天有哪些竞赛", "gdut", "zh-CN", [], "demo")
    monkeypatch.setattr(c, "now", lambda: datetime(2026, 10, 26))
    first = key()
    monkeypatch.setattr(c, "now", lambda: datetime(2026, 10, 27))
    second = key()
    monkeypatch.setitem(c.META, "version", "next")
    assert first != second != key()


def test_all_titles_resolve_despite_embedded_school_aliases():
    for event in c.records():
        assert event["title"] in local_resources(event["title"], "gdut")[0].title
    assert "蓝桥杯" in local_resources("广工有没有蓝桥杯", "gdut")[0].title


def test_month_precision_and_unconfirmed_start():
    april = datetime(2027, 4, 15, tzinfo=c.ZONE)
    milan = next(w for w in c.read("windows") if w["event_id"] == "29")
    assert milan["end"] == "2027-04"
    assert c.window_view(milan, april)["state"] == "截止日待核"
    assert sum(not w["start"] for w in c.read("windows")) == 10
