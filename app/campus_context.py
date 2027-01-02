"""Cached campus context: Open-Meteo weather (school fixed coords) + search news.

Privacy rule: uses only verified fixed school coordinates from app/school_coords.json,
never user GPS or IP geolocation. Fails soft when upstream services are unconfigured
or unavailable.
"""
from __future__ import annotations

import json
import logging
import time
from collections import OrderedDict
from datetime import datetime, timezone
from pathlib import Path

import httpx

from .campus import SCHOOLS
from .llm import _search

logger = logging.getLogger(__name__)
COORDS_PATH = Path(__file__).with_name("school_coords.json")
WEATHER_TTL_SECONDS = 45 * 60  # 45 min (within 30-60 min policy)
NEWS_TTL_SECONDS = 60 * 60
_MAX_CACHE = 128
ATTRIBUTION = "Weather data by Open-Meteo.com (CC BY 4.0)"
OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"

try:
    SCHOOL_COORDS: dict[str, dict] = json.loads(COORDS_PATH.read_text(encoding="utf-8"))
except (OSError, ValueError):
    SCHOOL_COORDS = {}

_WMO_CODES: list[tuple[set[int], str, str, str]] = [
    ({0}, "clear", "晴", "Clear"),
    ({1, 2}, "partly_cloudy", "多云", "Partly cloudy"),
    ({3}, "cloudy", "阴", "Overcast"),
    ({45, 48}, "fog", "雾", "Fog"),
    ({51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82}, "rain", "雨", "Rain"),
    ({71, 73, 75, 77, 85, 86}, "snow", "雪", "Snow"),
    ({95, 96, 99}, "storm", "雷暴", "Thunderstorm"),
]


def wmo_condition(code: int | None) -> tuple[str, str, str]:
    if code is None:
        return "unknown", "未知", "Unknown"
    for codes, key, zh, en in _WMO_CODES:
        if code in codes:
            return key, zh, en
    return "unknown", "未知", "Unknown"


class _TTLCache:
    def __init__(self, ttl: int, capacity: int = _MAX_CACHE) -> None:
        self.ttl = ttl
        self.capacity = capacity
        self._items: OrderedDict[str, tuple[float, dict]] = OrderedDict()

    def get(self, key: str) -> dict | None:
        entry = self._items.get(key)
        if not entry:
            return None
        expires, value = entry
        if expires <= time.monotonic():
            del self._items[key]
            return None
        self._items.move_to_end(key)
        return value

    def put(self, key: str, value: dict) -> None:
        self._items[key] = (time.monotonic() + self.ttl, value)
        self._items.move_to_end(key)
        if len(self._items) > self.capacity:
            self._items.popitem(last=False)

    def clear(self) -> None:
        self._items.clear()


_weather_cache = _TTLCache(WEATHER_TTL_SECONDS)
_news_cache = _TTLCache(NEWS_TTL_SECONDS)


def reset_context_caches() -> None:
    _weather_cache.clear()
    _news_cache.clear()


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


async def _fetch_weather(school_id: str, http_client: httpx.AsyncClient | None) -> dict:
    coords = SCHOOL_COORDS.get(school_id) or {}
    if not coords.get("verified") or coords.get("lat") is None or coords.get("lon") is None:
        return {
            "status": "unverified_coords",
            "temperature_c": None,
            "weather_code": None,
            "wind_speed_kmh": None,
            "condition": "unknown",
            "label_zh": "未核实",
            "label_en": "Unverified",
            "fetched_at": None,
            "cached": False,
            "ttl_seconds": WEATHER_TTL_SECONDS,
            "attribution": ATTRIBUTION,
            "source_url": "https://open-meteo.com/",
        }

    cached = _weather_cache.get(school_id)
    if cached is not None:
        return {**cached, "cached": True}

    params = {
        "latitude": coords["lat"],
        "longitude": coords["lon"],
        "current": "temperature_2m,weather_code,wind_speed_10m",
        "timezone": "auto",
    }
    now_iso = _utc_now_iso()
    try:
        if http_client is not None:
            resp = await http_client.get(OPEN_METEO_URL, params=params, timeout=httpx.Timeout(6, connect=3))
        else:
            async with httpx.AsyncClient(timeout=httpx.Timeout(6, connect=3)) as client:
                resp = await client.get(OPEN_METEO_URL, params=params)
        resp.raise_for_status()
        payload = resp.json()
        if not isinstance(payload, dict) or not isinstance(payload.get("current"), dict):
            raise ValueError("invalid weather response")
        current = payload["current"]
        if not all(type(current.get(k)) in (float, int) for k in ("temperature_2m", "weather_code")):
            raise ValueError("missing current weather")
        code = current.get("weather_code")
        code_int = int(code) if isinstance(code, (int, float)) else None
        condition, label_zh, label_en = wmo_condition(code_int)
        result = {
            "status": "ok",
            "temperature_c": current.get("temperature_2m"),
            "weather_code": code_int,
            "wind_speed_kmh": current.get("wind_speed_10m"),
            "condition": condition,
            "label_zh": label_zh,
            "label_en": label_en,
            "timezone": payload.get("timezone"),
            "observed_at": current.get("time"),
            "fetched_at": now_iso,
            "cached": False,
            "ttl_seconds": WEATHER_TTL_SECONDS,
            "attribution": ATTRIBUTION,
            "source_url": "https://open-meteo.com/",
        }
        _weather_cache.put(school_id, result)
        return result
    except (httpx.HTTPError, ValueError, TypeError, KeyError, OverflowError) as exc:
        logger.warning("weather fetch failed school=%s error=%s", school_id, type(exc).__name__)
        return {
            "status": "unavailable",
            "temperature_c": None,
            "weather_code": None,
            "wind_speed_kmh": None,
            "condition": "unknown",
            "label_zh": "暂不可用",
            "label_en": "Unavailable",
            "fetched_at": now_iso,
            "cached": False,
            "ttl_seconds": WEATHER_TTL_SECONDS,
            "attribution": ATTRIBUTION,
            "source_url": "https://open-meteo.com/",
        }


async def _fetch_news(school_id: str) -> dict:
    cached = _news_cache.get(school_id)
    if cached is not None:
        return {**cached, "cached": True}

    now_iso = _utc_now_iso()
    if not _search.providers:
        return {
            "status": "unconfigured",
            "items": [],
            "last_checked": now_iso,
            "cached": False,
            "source": None,
        }

    school = SCHOOLS[school_id]
    try:
        outcome = await _search.search(f"{school.name} {school.english_name} 最新通知 新闻")
        if not outcome.ok:
            return {
                "status": "unavailable",
                "items": [],
                "last_checked": now_iso,
                "cached": False,
                "source": outcome.provider or None,
            }
        items = [
            {
                "title": r.title,
                "url": r.url,
                "date": r.published_date,
                "source": r.provider or outcome.provider,
            }
            for r in outcome.results
            if r.url.startswith("https://")
        ][:3]
        result = {
            "status": "ok" if items else "empty",
            "items": items,
            "last_checked": now_iso,
            "cached": False,
            "source": outcome.provider or None,
            "verified": False,
            "notice_zh": "未核实快照，请核对来源",
            "notice_en": "Unverified snapshot — please check source",
        }
        _news_cache.put(school_id, result)
        return result
    except Exception as exc:
        logger.warning("campus news fetch failed school=%s error=%s", school_id, type(exc).__name__)
        return {
            "status": "unavailable",
            "items": [],
            "last_checked": now_iso,
            "cached": False,
            "source": None,
        }


async def campus_context(
    school_id: str,
    http_client: httpx.AsyncClient | None = None,
    *,
    include_weather: bool = True,
) -> dict:
    coords = SCHOOL_COORDS.get(school_id) or {"verified": False, "lat": None, "lon": None, "source": None, "checked": None}
    weather = await _fetch_weather(school_id, http_client) if include_weather else None
    news = await _fetch_news(school_id)
    return {
        "school_id": school_id,
        "coords": coords,
        "weather": weather,
        "news": news,
    }
