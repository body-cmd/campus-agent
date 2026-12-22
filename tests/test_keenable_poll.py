import sqlite3
from contextlib import closing

import httpx

from app import keenable_poll as worker


def test_duplicates_and_retry(monkeypatch, tmp_path):
    url = "https://library.gdut.edu.cn/news"
    attempts = []

    def call(client, name, **args):
        if name == "search_web_pages":
            return {"results": [{"url": url}, {"url": url + "#top"}, {"url": "https://notgdut.edu.cn"}]}
        attempts.append(args["urls"])
        if len(attempts) == 1:
            raise httpx.ReadTimeout("timeout")
        return {"url": url, "status": "ok", "content": "正文"}

    monkeypatch.setattr(worker, "call", call)
    watches = [("图书馆", "gdut.edu.cn")]
    path = tmp_path / "queue.db"
    with closing(sqlite3.connect(path)) as db:
        assert worker.poll(None, db, watches)["errors"] == 1
        stats = worker.poll(None, db, watches)
        assert stats["added"] == stats["duplicates"] == stats["filtered"] == 1
        db.execute("UPDATE results SET state='done'")
        db.commit()
    with closing(sqlite3.connect(path)) as db:
        assert worker.poll(None, db, watches)["duplicates"] == 2
        assert db.execute("SELECT body,state FROM results").fetchall() == [("正文", "done")]
    assert attempts == [[url], [url]]


def test_public_and_keyed_endpoint(monkeypatch, tmp_path):
    import sys

    monkeypatch.setattr(sys, "argv", ["poll", "--once", "--db", str(tmp_path / "queue.db")])
    endpoints = []

    def inspect(client, db):
        endpoints.append((client.base_url.path.rstrip("/"), "X-API-Key" in client.headers))
        return {"errors": 0}

    monkeypatch.setattr(worker, "poll", inspect)
    monkeypatch.delenv("KEENABLE_API_KEY", raising=False)
    worker.main()
    monkeypatch.setenv("KEENABLE_API_KEY", "test-only")
    worker.main()
    assert endpoints == [("/mcp-public", False), ("/mcp", True)]
