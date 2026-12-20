"""Regression tests for polish round 13 (/campus prepaint school name & hero preload)."""
from __future__ import annotations

import json
import re

from fastapi.testclient import TestClient

from app import main


def _extract_initial(html: str) -> dict:
    match = re.search(r"window\.__campusInitial=(\{.*?\});</script>", html)
    assert match, "expected window.__campusInitial script injection"
    return json.loads(match.group(1))


def test_campus_page_injects_initial_school_names_for_known_school():
    with TestClient(main.app) as client:
        resp = client.get("/campus", params={"school": "gdut"})
        assert resp.status_code == 200
        init = _extract_initial(resp.text)
        assert init["id"] == "gdut"
        assert init["names"]["ko"] == "광둥공업대학교"
        assert init["names"]["fr"] == "Université de technologie du Guangdong"
        assert init["names"]["en"] == "Guangdong University of Technology"
        assert init["names"]["zh-CN"] == "广东工业大学"
        assert init["subtitles"]["ko"] == "중국 본토 · 광둥"
        assert init["subtitles"]["zh-CN"] == "中国内地 · 广东"
        assert init["subtitles"]["en"] == "Mainland China · Guangdong"
        assert init["timeZone"] == "Asia/Shanghai"
        assert 'rel="preconnect" href="https://upload.wikimedia.org"' in resp.text


def test_campus_page_preloads_tsinghua_500px_hero_thumbnail():
    with TestClient(main.app) as client:
        resp = client.get("/campus", params={"school": "tsinghua"})
        assert resp.status_code == 200
        init = _extract_initial(resp.text)
        assert init["id"] == "tsinghua"
        assert init["photo"] and "Streetview_of_Tsinghua_University.jpg" in init["photo"]["url"]
        expected = (
            "https://upload.wikimedia.org/wikipedia/commons/thumb/e/e7/"
            "Streetview_of_Tsinghua_University.jpg/500px-Streetview_of_Tsinghua_University.jpg"
        )
        assert f'<link rel="preload" as="image" href="{expected}" fetchpriority="high">' in resp.text


def test_campus_page_preloads_harvard_500px_hero_thumbnail():
    with TestClient(main.app) as client:
        resp = client.get("/campus", params={"school": "harvard"})
        assert resp.status_code == 200
        init = _extract_initial(resp.text)
        assert init["id"] == "harvard"
        assert init["photo"] and "Harvard_University_aerial_20250415.jpg" in init["photo"]["url"]
        expected = (
            "https://upload.wikimedia.org/wikipedia/commons/thumb/a/af/"
            "Harvard_University_aerial_20250415.jpg/500px-Harvard_University_aerial_20250415.jpg"
        )
        assert f'<link rel="preload" as="image" href="{expected}" fetchpriority="high">' in resp.text
        assert "imagesrcset" not in resp.text.lower()


def test_campus_page_omits_injection_without_valid_school():
    with TestClient(main.app) as client:
        for params in ({}, {"school": "does-not-exist"}):
            resp = client.get("/campus", params=params)
            assert resp.status_code == 200
            assert "window.__campusInitial=" not in resp.text
            assert 'rel="preload" as="image"' not in resp.text


def test_gzip_compresses_large_text_assets_and_api_json():
    with TestClient(main.app) as client:
        asset = client.get("/static/campus.js", headers={"Accept-Encoding": "gzip"})
        assert asset.status_code == 200
        assert asset.headers.get("content-encoding") == "gzip"

        directory = client.get("/campus/schools", params={"lang": "en"}, headers={"Accept-Encoding": "gzip"})
        assert directory.status_code == 200
        assert directory.headers.get("content-encoding") == "gzip"
        assert directory.json()
