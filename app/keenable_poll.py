"""Independent GDUT search worker. Run with python -m app.keenable_poll."""
import argparse
import json
import logging
import os
import sqlite3
import time
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urldefrag, urlsplit

import httpx

WATCHES = (
    ("广东工业大学 学校新闻", "gdut.edu.cn"),
    ("广东工业大学 图书馆 通知", "library.gdut.edu.cn"),
    ("广东工业大学 奖学金 公示", "gdut.edu.cn"),
)
DEFAULT_DB = Path(__file__).resolve().parents[1] / ".data/keenable.sqlite3"


def call(client, name, **arguments):
    response = client.post("", json={
        "jsonrpc": "2.0", "id": 1, "method": "tools/call",
        "params": {"name": name, "arguments": {"output_format": "json", **arguments}},
    })
    response.raise_for_status()
    result = response.json()["result"]
    if result.get("isError"):
        raise ValueError("MCP tool failed")
    return json.loads(result["content"][0]["text"])


def official(url, site):
    parts = urlsplit(url)
    host = parts.hostname or ""
    return parts.scheme in ("http", "https") and (host == site or host.endswith("." + site))


def poll(client, db, watches=WATCHES):
    db.execute("""CREATE TABLE IF NOT EXISTS results (
        url TEXT PRIMARY KEY, title TEXT, query TEXT, site TEXT,
        fetched_at TEXT, body TEXT, state TEXT DEFAULT 'pending')""")
    stats = dict(returned=0, duplicates=0, filtered=0, fetched=0, added=0, errors=0)
    attempted = set()
    for query, site in watches:
        try:
            items = call(client, "search_web_pages", query=query, site=site, max_results=3)["results"]
        except (httpx.HTTPError, KeyError, ValueError, TypeError, IndexError) as exc:
            logging.warning("Search failed for %s (%s)", site, type(exc).__name__)
            stats["errors"] += 1
            continue
        stats["returned"] += len(items)
        for item in items:
            try:
                url = urldefrag(item["url"]).url
                if not official(url, site):
                    stats["filtered"] += 1
                    continue
                if url in attempted or db.execute("SELECT 1 FROM results WHERE url=?", (url,)).fetchone():
                    stats["duplicates"] += 1
                    continue
                attempted.add(url)
                page = call(client, "fetch_page_content", urls=[url])
                body = (page["content"] or "").strip()
                if page["status"] != "ok" or not body or not official(page["url"], site):
                    raise ValueError("No usable official content")
                stats["fetched"] += 1
                with db:
                    cursor = db.execute(
                        "INSERT OR IGNORE INTO results(url,title,query,site,fetched_at,body) VALUES(?,?,?,?,?,?)",
                        (url, page.get("title") or item.get("title"), query, site,
                         datetime.now(timezone.utc).isoformat(), body),
                    )
                stats["added"] += cursor.rowcount
            except (httpx.HTTPError, KeyError, ValueError, TypeError, IndexError) as exc:
                logging.warning("Fetch failed for %s (%s)", site, type(exc).__name__)
                stats["errors"] += 1
    return stats


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--once", action="store_true")
    parser.add_argument("--interval", type=int, default=3600, help="seconds between rounds")
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    args = parser.parse_args()
    if args.interval < 60:
        parser.error("interval must be at least 60 seconds")
    key = os.environ.get("KEENABLE_API_KEY")
    endpoint = "https://api.keenable.ai/mcp" if key else "https://api.keenable.ai/mcp-public"
    headers = {"Accept": "application/json, text/event-stream"}
    if key:
        headers["X-API-Key"] = key
    args.db.parent.mkdir(parents=True, exist_ok=True)
    with httpx.Client(base_url=endpoint, headers=headers, timeout=60) as client, closing(
        sqlite3.connect(args.db)
    ) as db:
        while True:
            stats = poll(client, db)
            print(json.dumps(stats), flush=True)
            if args.once:
                return int(bool(stats["errors"]))
            time.sleep(args.interval)


if __name__ == "__main__":
    raise SystemExit(main())
