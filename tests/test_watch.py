from fastapi.testclient import TestClient

from app.main import app
from app.watch import IFRAME_SANDBOX, is_allowed_embed_url, list_videos

client = TestClient(app)


def test_watch_page_and_scoped_csp():
    # Non-watch pages keep frame-src 'none' (Day 26 hardening preserved)
    home = client.get("/")
    assert home.status_code == 200
    assert "frame-src 'none'" in home.headers["content-security-policy"]
    assert "watch-grid" not in home.text

    # Only /watch allows the two official embed player origins
    watch = client.get("/watch")
    assert watch.status_code == 200
    csp = watch.headers["content-security-policy"]
    assert "frame-ancestors 'self'" in csp
    assert "frame-src https://player.bilibili.com https://www.youtube-nocookie.com" in csp
    assert "www.bilibili.com" not in csp
    assert watch.headers["x-frame-options"] == "SAMEORIGIN"
    assert "watch-grid" in watch.text
    # Masthead keeps strictly 8 nav links (no 9th nav link added)
    nav_section = watch.text.split("<nav", 1)[1].split("</nav>", 1)[0]
    assert nav_section.count("<a ") == 8


def test_watch_catalog_covers_10_schools_with_safe_official_embeds():
    resp = client.get("/campus/videos")
    assert resp.status_code == 200
    data = resp.json()
    assert len(data["schools"]) == 10
    assert data["iframe_sandbox"] == IFRAME_SANDBOX
    assert "allow-top-navigation" not in data["iframe_sandbox"]

    for s in data["schools"]:
        assert 3 <= s["count"] <= 5, f"{s['id']} has {s['count']} videos"

    for v in data["videos"]:
        assert is_allowed_embed_url(v["embed_url"]), f"bad embed: {v['embed_url']}"
        assert "autoplay=1" not in v["embed_url"]
        assert "www.bilibili.com/player" not in v["embed_url"]
        assert v["watch_url"].startswith(("https://www.bilibili.com/video/BV", "https://www.youtube.com/watch?v="))
        assert v["checked"]

    # Unknown school returns 404
    assert client.get("/campus/videos?school=not-a-school").status_code == 404


def test_embed_whitelist_rejects_full_sites_and_autoplay():
    assert is_allowed_embed_url("https://player.bilibili.com/player.html?bvid=BV1BK4y1X7yh&page=1&danmaku=0&autoplay=0")
    assert is_allowed_embed_url("https://www.youtube-nocookie.com/embed/lUUte2o2Sn8?rel=0&autoplay=0")
    assert not is_allowed_embed_url("https://www.bilibili.com/video/BV1BK4y1X7yh/")
    assert not is_allowed_embed_url("https://www.youtube.com/embed/lUUte2o2Sn8")
    assert not is_allowed_embed_url("https://player.bilibili.com/player.html?bvid=BV1BK4y1X7yh&autoplay=1")
    assert not is_allowed_embed_url("https://player.bilibili.com.evil.example/player.html?bvid=BV1BK4y1X7yh")
    assert not is_allowed_embed_url("https://player.bilibili.com/player.html?bvid=BV1BK4y1X7yh&bvid=BV1BK4y1X7y2")
    assert not is_allowed_embed_url("https://evil.example/player.html?bvid=BV1BK4y1X7yh")
    assert len(list_videos("gdut")["videos"]) >= 3
