"""Fetch verified nearby dining venues from OpenStreetMap Overpass API.

Pilot script for Day 30 ("附近吃什么"). Uses ONLY fixed school coordinates from
app/school_coords.json (never user GPS/IP), queries OSM Overpass (free, no key,
ODbL), sorts strictly by haversine distance, and stores NO ratings, NO stars,
NO prices, and NO invented ranking score.

Run from repository root:
    .venv/bin/python scripts/fetch_nearby_food.py
"""
from __future__ import annotations

import json
import math
import re
import time
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
COORDS_PATH = ROOT / "app" / "school_coords.json"
OUT_PATH = ROOT / "app" / "nearby_food.json"

PILOT_SCHOOLS = ("gdut", "scut", "tsinghua", "pku", "fudan")
ENDPOINTS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
)
RADIUS_M = 1800
WALK_M_PER_MIN = 80
MAX_PER_CATEGORY = 8
CANTEEN_RE = re.compile(r"(食堂|饭堂|餐饮中心|学生餐厅|教工餐厅|膳堂|紫荆园|桃李园|清芬园|丁香园|芝兰园|学一|学五|农园餐厅|农园食堂|家园食堂|家园餐厅|艺园餐厅|艺园食堂|勺园食堂|旦苑)")
GENERIC_NAMES = {"食堂", "饭堂", "餐厅", "餐饮", "小吃", "咖啡", "奶茶"}


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> int:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.asin(math.sqrt(a)))


def classify(tags: dict) -> str | None:
    name = (tags.get("name") or "").strip()
    if not name:
        return None
    am = tags.get("amenity", "")
    sh = tags.get("shop", "")
    if am in ("canteen", "food_court") or (CANTEEN_RE.search(name) and am in ("restaurant", "fast_food", "canteen", "food_court", "")):
        return "canteen"
    if am in ("cafe", "ice_cream", "bakery") or sh in ("bakery", "coffee", "tea", "pastry", "confectionery"):
        return "cafe"
    if am in ("restaurant", "fast_food"):
        return "off_campus"
    return None


def fetch_overpass(lat: float, lon: float) -> tuple[list[dict], str]:
    query = f"""
[out:json][timeout:30];
(
  nwr["amenity"~"^(canteen|food_court|restaurant|fast_food|cafe|ice_cream|bakery)$"](around:{RADIUS_M},{lat},{lon});
  nwr["shop"~"^(bakery|coffee|tea|pastry|confectionery)$"](around:{RADIUS_M},{lat},{lon});
  nwr["name"~"食堂|饭堂|餐饮中心|紫荆园|桃李园|清芬园|丁香园|芝兰园|农园|家园|艺园|旦苑"](around:{RADIUS_M},{lat},{lon});
);
out center tags;
""".strip()
    body = urllib.parse.urlencode({"data": query}).encode("utf-8")
    last_err: Exception | None = None
    for attempt in range(3):
        for ep in ENDPOINTS:
            try:
                req = urllib.request.Request(
                    ep,
                    data=body,
                    headers={"User-Agent": "campus-agent-nearby-pilot/1.0 (+https://github.com/body-cmd/campus-agent)"},
                )
                with urllib.request.urlopen(req, timeout=35) as resp:
                    raw = resp.read().decode("utf-8")
                data = json.loads(raw)
                return data.get("elements", []), ep
            except Exception as exc:
                last_err = exc
                time.sleep(2)
        time.sleep(4 * (attempt + 1))
    raise RuntimeError(f"All Overpass endpoints failed: {last_err}")


def main() -> None:
    coords = json.loads(COORDS_PATH.read_text(encoding="utf-8"))
    today = date.today().isoformat()
    schools_out: dict[str, dict] = {}

    for sid in PILOT_SCHOOLS:
        c = coords[sid]
        lat, lon = float(c["lat"]), float(c["lon"])
        elements, used_ep = fetch_overpass(lat, lon)
        seen: dict[tuple[str, str], dict] = {}
        for el in elements:
            tags = el.get("tags") or {}
            name = (tags.get("name") or "").strip()
            if not name or name in GENERIC_NAMES:
                continue
            # Skip non-dining features caught by name regex (roads, stops, parks, housing)
            if (
                tags.get("highway")
                or tags.get("public_transport")
                or tags.get("railway")
                or tags.get("landuse")
                or tags.get("leisure")
                or tags.get("building") in ("residential", "apartments")
            ):
                continue
            cat = classify(tags)
            if cat is None:
                continue
            elat = el.get("lat") if el.get("lat") is not None else (el.get("center") or {}).get("lat")
            elon = el.get("lon") if el.get("lon") is not None else (el.get("center") or {}).get("lon")
            if elat is None or elon is None:
                continue
            dist = haversine_m(lat, lon, float(elat), float(elon))
            if dist > RADIUS_M:
                continue
            osm_type = el.get("type", "node")
            osm_id = el.get("id")
            if not osm_id:
                continue
            rec = {
                "name": name,
                "category": cat,
                "distance_m": dist,
                "walk_minutes": max(1, round(dist / WALK_M_PER_MIN)),
                "opening_hours": (tags.get("opening_hours") or "").strip() or None,
                "lat": round(float(elat), 6),
                "lon": round(float(elon), 6),
                "osm_url": f"https://www.openstreetmap.org/{osm_type}/{osm_id}",
                "checked": today,
            }
            key = (cat, re.sub(r"\s+", "", name).lower())
            if key not in seen or rec["distance_m"] < seen[key]["distance_m"]:
                seen[key] = rec

        grouped: dict[str, list[dict]] = {"canteen": [], "off_campus": [], "cafe": []}
        for rec in seen.values():
            grouped[rec["category"]].append(rec)
        for cat in grouped:
            grouped[cat].sort(key=lambda item: (item["distance_m"], item["name"]))
            grouped[cat] = grouped[cat][:MAX_PER_CATEGORY]

        schools_out[sid] = {
            "school_id": sid,
            "lat": lat,
            "lon": lon,
            "radius_m": RADIUS_M,
            "checked": today,
            "source": "OpenStreetMap Overpass",
            "license": "ODbL",
            "endpoint": used_ep,
            "categories": grouped,
        }
        counts = {k: len(v) for k, v in grouped.items()}
        print(f"{sid}: {counts} (via {used_ep})")
        time.sleep(2)

    payload = {
        "schema_version": 1,
        "source": "OpenStreetMap Overpass",
        "license": "ODbL",
        "walk_speed_m_per_min": WALK_M_PER_MIN,
        "checked": today,
        "schools": schools_out,
    }
    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {OUT_PATH}")


if __name__ == "__main__":
    main()
