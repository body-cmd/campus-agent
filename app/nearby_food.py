"""Pilot "附近吃什么" nearby dining lookup backed by verified OSM Overpass data.

Reads app/nearby_food.json (fixed school coordinates, haversine-distance sorted,
ODbL-attributed OpenStreetMap venues). Never uses user GPS/IP, never scrapes
third-party review sites, and never includes ratings, stars, scores, or prices.
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote

from .campus import SCHOOLS

DATA_PATH = Path(__file__).with_name("nearby_food.json")
CATEGORIES = ("canteen", "off_campus", "cafe")
_DIANPING_CITY_ID = {"北京": 2, "上海": 1, "广州": 4}


@lru_cache(maxsize=1)
def _load_data() -> dict:
    if not DATA_PATH.exists():
        return {"schools": {}, "checked": None, "source": "OpenStreetMap Overpass", "license": "ODbL"}
    return json.loads(DATA_PATH.read_text(encoding="utf-8"))


def pilot_school_ids() -> list[str]:
    return sorted(_load_data().get("schools", {}).keys())


def build_external_links(place: dict, school_name: str, city_name: str) -> list[dict[str, str]]:
    name = place["name"]
    q_name = quote(name, safe="")
    q_city = quote(city_name or "", safe="")
    q_xhs = quote(f"{school_name} {name}".strip(), safe="")
    city_id = _DIANPING_CITY_ID.get(city_name or "")
    dianping_url = (
        f"https://www.dianping.com/search/keyword/{city_id}/0_{q_name}"
        if city_id is not None
        else f"https://m.dianping.com/shoplist/0/search?keyword={q_name}"
    )
    return [
        {"id": "dianping", "label": "大众点评", "url": dianping_url},
        {"id": "meituan", "label": "美团", "url": f"https://www.meituan.com/s/{q_name}/"},
        {"id": "xiaohongshu", "label": "小红书", "url": f"https://www.xiaohongshu.com/search_result?keyword={q_xhs}"},
        {"id": "amap", "label": "高德", "url": f"https://uri.amap.com/search?keyword={q_name}&city={q_city}&src=campus-agent"},
        {"id": "google_maps", "label": "Google Maps", "url": f"https://www.google.com/maps/search/?api=1&query={place['lat']},{place['lon']}"},
    ]


def nearby_food(school_id: str) -> dict:
    data = _load_data()
    school = SCHOOLS[school_id]
    record = data.get("schools", {}).get(school_id)
    if not record:
        return {
            "school_id": school_id,
            "verified": False,
            "ratings_included": False,
            "ranking_algorithm": None,
            "uses_user_location": False,
            "source": data.get("source", "OpenStreetMap Overpass"),
            "license": data.get("license", "ODbL"),
            "checked": data.get("checked"),
            "pilot_schools": pilot_school_ids(),
            "categories": {cat: [] for cat in CATEGORIES},
        }

    city_name = (school.area.name if getattr(school, "area", None) else "") or ""
    categories: dict[str, list[dict]] = {}
    for cat in CATEGORIES:
        raw_items = (record.get("categories") or {}).get(cat) or []
        items: list[dict] = []
        for item in sorted(raw_items, key=lambda x: (x["distance_m"], x["name"])):
            items.append({
                "name": item["name"],
                "category": cat,
                "distance_m": int(item["distance_m"]),
                "walk_minutes": int(item["walk_minutes"]),
                "opening_hours": item.get("opening_hours"),
                "osm_url": item["osm_url"],
                "checked": item["checked"],
                "links": build_external_links(item, school.name, city_name),
            })
        categories[cat] = items

    return {
        "school_id": school_id,
        "verified": True,
        "ratings_included": False,
        "ranking_algorithm": None,
        "uses_user_location": False,
        "source": record.get("source", "OpenStreetMap Overpass"),
        "license": record.get("license", "ODbL"),
        "radius_m": record.get("radius_m", 1800),
        "walk_speed_m_per_min": data.get("walk_speed_m_per_min", 80),
        "checked": record.get("checked"),
        "pilot_schools": pilot_school_ids(),
        "categories": categories,
    }
