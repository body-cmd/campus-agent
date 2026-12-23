from fastapi.testclient import TestClient

from app.main import app
from app.nearby_food import CATEGORIES, pilot_school_ids

client = TestClient(app)

FORBIDDEN_KEYS = {"rating", "ratings", "stars", "score", "scores", "price", "avg_price", "rank", "ranking"}


def test_pilot_schools_have_verified_distance_sorted_osm_venues():
    pilots = pilot_school_ids()
    assert 3 <= len(pilots) <= 5
    for sid in pilots:
        resp = client.get(f"/campus/food/{sid}")
        assert resp.status_code == 200
        data = resp.json()
        assert data["verified"] is True
        assert data["ratings_included"] is False
        assert data["ranking_algorithm"] is None
        assert data["uses_user_location"] is False
        assert data["source"] == "OpenStreetMap Overpass"
        assert data["license"] == "ODbL"
        assert data["checked"]
        for cat in CATEGORIES:
            items = data["categories"][cat]
            assert len(items) >= 1, f"{sid} missing category {cat}"
            dists = [item["distance_m"] for item in items]
            assert dists == sorted(dists), f"{sid}.{cat} not sorted by distance"
            for item in items:
                assert not (FORBIDDEN_KEYS & set(item.keys()))
                assert item["name"] not in {"食堂", "饭堂", "餐厅"}
                assert item["walk_minutes"] >= 1
                assert item["osm_url"].startswith("https://www.openstreetmap.org/")
                assert item["checked"]
                link_ids = {lk["id"] for lk in item["links"]}
                assert link_ids == {"dianping", "meituan", "xiaohongshu", "amap", "google_maps"}
                assert all(lk["url"].startswith("https://") for lk in item["links"])


def test_non_pilot_and_unknown_school_behavior():
    resp = client.get("/campus/food/cau")
    assert resp.status_code == 200
    data = resp.json()
    assert data["verified"] is False
    assert all(data["categories"][cat] == [] for cat in CATEGORIES)
    assert client.get("/campus/food/nonexistent-school").status_code == 404


def test_food_shelf_not_loaded_on_homepage():
    home = client.get("/")
    assert home.status_code == 200
    assert "food-shelf" not in home.text
    assert "food-lot" not in home.text
    hub = client.get("/campus/gdut")
    assert hub.status_code == 200
    assert "hub-food-card" in hub.text
    assert "food-shelf.css" in hub.text
    assert "hub-lot-card" in hub.text
    assert "food-lot.css" in hub.text
