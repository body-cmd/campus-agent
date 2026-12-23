"""Verified campus video shelf ("校园画卷视频架", Day 31).

Pure additive, read-only catalog backed by app/campus_videos.json.
Only official embed players are ever emitted:
- Mainland China schools: https://player.bilibili.com/player.html?bvid=...&page=1&danmaku=0&autoplay=0
- Overseas schools: https://www.youtube-nocookie.com/embed/...?rel=0&autoplay=0

Never frames full websites (e.g. www.bilibili.com), never enables autoplay,
never adds allow-top-navigation to sandbox, and never proxies video streams
through Render.
"""
from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path
from urllib.parse import parse_qs, quote, urlparse

from .campus import SCHOOLS

DATA_PATH = Path(__file__).with_name("campus_videos.json")
BVID_RE = re.compile(r"^BV[0-9A-Za-z]{10}$")
YT_ID_RE = re.compile(r"^[0-9A-Za-z_-]{11}$")
ALLOWED_EMBED_ORIGINS = (
    "https://player.bilibili.com",
    "https://www.youtube-nocookie.com",
)
IFRAME_SANDBOX = "allow-scripts allow-same-origin allow-presentation"


def build_embed_url(provider: str, video_id: str) -> str:
    if provider == "bilibili":
        if not BVID_RE.match(video_id):
            raise ValueError(f"Invalid Bilibili bvid: {video_id}")
        return f"https://player.bilibili.com/player.html?bvid={quote(video_id, safe='')}&page=1&danmaku=0&autoplay=0"
    if provider == "youtube":
        if not YT_ID_RE.match(video_id):
            raise ValueError(f"Invalid YouTube video id: {video_id}")
        return f"https://www.youtube-nocookie.com/embed/{quote(video_id, safe='')}?rel=0&autoplay=0"
    raise ValueError(f"Unsupported video provider: {provider}")


def build_watch_url(provider: str, video_id: str) -> str:
    if provider == "bilibili":
        if not BVID_RE.match(video_id):
            raise ValueError(f"Invalid Bilibili bvid: {video_id}")
        return f"https://www.bilibili.com/video/{quote(video_id, safe='')}/"
    if provider == "youtube":
        if not YT_ID_RE.match(video_id):
            raise ValueError(f"Invalid YouTube video id: {video_id}")
        return f"https://www.youtube.com/watch?v={quote(video_id, safe='')}"
    raise ValueError(f"Unsupported video provider: {provider}")


def is_allowed_embed_url(url: str) -> bool:
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.username or parsed.password:
        return False
    params = parse_qs(parsed.query, keep_blank_values=True)
    if params.get("autoplay") == ["1"]:
        return False
    if parsed.hostname == "player.bilibili.com" and parsed.path == "/player.html":
        bvid = params.get("bvid", [])
        return len(bvid) == 1 and bool(BVID_RE.match(bvid[0]))
    if parsed.hostname == "www.youtube-nocookie.com" and parsed.path.startswith("/embed/"):
        vid = parsed.path[len("/embed/"):]
        return bool(YT_ID_RE.match(vid))
    return False


@lru_cache(maxsize=1)
def _load_data() -> dict:
    return json.loads(DATA_PATH.read_text(encoding="utf-8"))


def list_videos(school_id: str | None = None) -> dict:
    data = _load_data()
    raw_schools = data.get("schools") or {}
    if school_id is not None and school_id not in SCHOOLS:
        raise KeyError(school_id)

    school_summaries = []
    videos_out = []
    for sid, entry in raw_schools.items():
        if sid not in SCHOOLS:
            continue
        school = SCHOOLS[sid]
        school_items = []
        for item in entry.get("videos") or []:
            provider = item["provider"]
            vid = item["id"]
            embed_url = build_embed_url(provider, vid)
            watch_url = build_watch_url(provider, vid)
            school_items.append({
                "school_id": sid,
                "school_name": school.name,
                "school_english_name": school.english_name,
                "provider": provider,
                "id": vid,
                "title": item["title"],
                "author": item["author"],
                "tag": item["tag"],
                "duration": item.get("duration"),
                "official_account": bool(item.get("official_account", False)),
                "verify_method": item.get("verify_method", "bilibili_view_api"),
                "checked": item["checked"],
                "embed_url": embed_url,
                "watch_url": watch_url,
            })
        school_summaries.append({
            "id": sid,
            "name": school.name,
            "english_name": school.english_name,
            "provider": entry["provider"],
            "count": len(school_items),
        })
        if school_id is None or school_id == sid:
            videos_out.extend(school_items)

    return {
        "schema_version": data.get("schema_version", 1),
        "checked": data.get("checked"),
        "selected_school": school_id,
        "iframe_sandbox": IFRAME_SANDBOX,
        "allowed_embed_origins": list(ALLOWED_EMBED_ORIGINS),
        "schools": school_summaries,
        "videos": videos_out,
    }
