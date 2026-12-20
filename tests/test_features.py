"""Tests for /degree and per-school hub (/campus/<school>) endpoints."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app import main
from app.campus import SCHOOLS, school_hub


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(main, "API_KEY", "")
    with TestClient(main.app) as client:
        yield client


def test_degree_page_and_assets(client):
    page = client.get("/degree")
    assert page.status_code == 200
    assert 'src="/static/degree.js"' in page.text
    assert 'href="/static/glass.css"' in page.text
    assert 'href="/static/degree.css"' in page.text
    assert client.get("/static/degree-store.js").status_code == 200
    assert client.get("/static/degree-copy.js").status_code == 200
    assert client.get("/static/nudges.js").status_code == 200
    assert client.get("/static/nudges.css").status_code == 200


def test_school_hub_aggregates_only_verified_data(client):
    # Tsinghua has verified library_hours, calendar, and news in the repo.
    thu = client.get("/campus/hub/tsinghua", params={"lang": "en"})
    assert thu.status_code == 200
    data = thu.json()
    assert data["id"] == "tsinghua"
    assert data["library_hours"]["url"] == "https://lib.tsinghua.edu.cn/kgsj.htm"
    assert data["calendar"]["url"] == "https://www.tsinghua.edu.cn/zjqh/syxx/qhxl.htm"
    assert data["news"]["center_url"] == "https://www.tsinghua.edu.cn/news.htm"
    assert data["news"]["highlights"][0]["url"] == "https://www.tsinghua.edu.cn/info/1177/129390.htm"
    assert data["news"]["highlights"][0]["title"] == "APEC university leaders forum"
    assert len(data["official_links"]) == len(SCHOOLS["tsinghua"].resources)

    # Princeton has no library_hours, calendar, or news in the repo: must be None (no invented data).
    princeton = client.get("/campus/hub/princeton").json()
    assert princeton["library_hours"] is None
    assert princeton["calendar"] is None
    assert princeton["news"] is None
    assert {item["topic"] for item in princeton["official_links"]} == {"homepage", "library"}

    # PKU has verified news and calendar, but no library_hours entry.
    pku = client.get("/campus/hub/pku", params={"lang": "zh-CN"}).json()
    assert pku["library_hours"] is None
    assert pku["calendar"] is not None
    assert pku["news"]["center_url"] == "https://news.pku.edu.cn/"
    assert "北大地理" in pku["news"]["highlights"][0]["title"]


def test_school_hub_page_and_404(client):
    page = client.get("/campus/mit")
    assert page.status_code == 200
    assert 'src="/static/campus-hub.js"' in page.text
    assert 'href="/static/glass.css"' in page.text
    assert client.get("/static/campus-hub-copy.js").status_code == 200
    assert client.get("/static/campus-hub.css").status_code == 200

    assert client.get("/campus/unknown-school-xyz").status_code == 404
    assert client.get("/campus/hub/unknown-school-xyz").status_code == 404

    # Literal routes must still resolve before /campus/{school_id}.
    assert client.get("/campus/schools").status_code == 200
    assert client.get("/campus/resources").status_code == 200


@pytest.mark.parametrize("school_id", list(SCHOOLS.keys()))
def test_school_hub_builds_for_every_school_without_error(school_id):
    hub = school_hub(school_id, "en")
    assert hub["id"] == school_id
    assert hub["official_links"]
    assert all(link["url"].startswith("https://") for link in hub["official_links"])
