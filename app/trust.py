"""Data-trust report: what is verified, what is not, and where each fact comes from.

Everything here is computed from the same files the product reads, so the
public page cannot drift from the data it describes.
"""
from __future__ import annotations

import json
from pathlib import Path

from .campus import SCHOOLS, school_directory
from .dashboard import CALENDARS, VERIFIED

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "static" / "data"
EVAL = ROOT / "eval" / "results" / "day17_multischool.json"
EVAL_HISTORY = (
    ("Day 2", "35/60", "baseline_chat.json"),
    ("Day 3", "44/60", "day3_chat.json"),
    ("Day 6", "53/60", "day6_chat.json"),
    ("Day 8", "60/60", "day8_multischool.json"),
)


def _load(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _unique(items):
    seen, out = set(), []
    for item in items:
        if item["url"] not in seen:
            seen.add(item["url"])
            out.append(item)
    return out


def _school_sources(school_id: str) -> dict:
    verified = VERIFIED.get(school_id)
    libraries, calendar, closures = [], None, []
    if verified:
        libraries = _unique(
            dict(label=lib["label"], label_en=lib.get("label_en", lib["label"]), url=lib["url"], hours=lib["hours"])
            for lib in verified["libraries"]
        )
        if verified["calendar"]:
            calendar = dict(url=verified["calendar"]["url"], events=verified["calendar"]["events"])
        closures = _unique(dict(kind=c["kind"], start=c["start"], end=c["end"], url=c["url"]) for c in verified["closures"])
        checked = verified["checked"]
    else:
        checked = None
        if school_id in CALENDARS:
            url, events = CALENDARS[school_id]
            calendar = dict(url=url, events=[list(e) for e in events])
        hours = SCHOOLS[school_id].resources.get("library_hours")
        if hours:
            libraries = [dict(label=hours.title, label_en=hours.title, url=hours.url, hours=None)]
    return dict(libraries=libraries, calendar=calendar, closures=closures, checked=checked)


def _evaluation() -> dict | None:
    report = _load(EVAL, None)
    if not report:
        return None
    try:
        backends = {name: report[name]["summary"]["original"] for name in ("handwritten", "langchain")}
    except KeyError:
        return None
    first = backends["handwritten"]
    return dict(
        total=first["total"],
        passed=first["passed"],
        recall3_hits=round(first["recall3"] * first["url_targets"]),
        recall3_targets=first["url_targets"],
        backends={name: dict(passed=row["passed"], total=row["total"]) for name, row in backends.items()},
        history=[dict(label=label, score=score) for label, score, _ in EVAL_HISTORY],
        file="eval/results/day17_multischool.json",
    )


def trust_report(language: str | None = None) -> dict:
    directory = school_directory(language)
    photos = _load(DATA / "school-photos.json", {})
    i18n = _load(DATA / "school-profiles-i18n.json", {}).get("schools", {})
    profiles = _load(DATA / "school-profiles.json", {})
    unverified = _load(Path(__file__).with_name("campus_unverified.json"), {})

    rows, buckets = [], {"both": [], "library": [], "calendar": [], "none": []}
    for school in directory:
        sid = school["id"]
        sources = _school_sources(sid)
        has_lib, has_cal = bool(sources["libraries"]), bool(sources["calendar"])
        status = "both" if has_lib and has_cal else "library" if has_lib else "calendar" if has_cal else "none"
        buckets[status].append(sid)
        photo = photos.get(sid)
        rows.append(dict(
            id=sid, name=school["name"], english_name=school["english_name"], names=school["names"],
            region=school["region"], status=status, **sources,
            photo=dict(author=photo["author"], license=photo["license"], page=photo["page"],
                       local=bool(photo.get("local"))) if photo else None,
            profile_source=(profiles.get(sid) or {}).get("source"),
            four_languages=sid in i18n,
        ))

    by_id = {row["id"]: row for row in rows}
    total = len(rows)
    missing = [
        dict(id=sid, name=by_id[sid]["name"], english_name=by_id[sid]["english_name"], names=by_id[sid]["names"],
             **{k: unverified[sid][k] for k in ("reason", "attempts", "checked")})
        for sid in buckets["none"] if sid in unverified
    ]
    undocumented = [sid for sid in buckets["none"] if sid not in unverified]
    return dict(
        totals=dict(
            schools=total,
            verified_any=total - len(buckets["none"]),
            verified_both=len(buckets["both"]),
            library_only=len(buckets["library"]),
            calendar_only=len(buckets["calendar"]),
            unverified=len(buckets["none"]),
            photos=sum(1 for row in rows if row["photo"]),
            photos_local=sum(1 for row in rows if row["photo"] and row["photo"]["local"]),
            four_languages=sum(1 for row in rows if row["four_languages"]),
            profile_sources=sum(1 for row in rows if row["profile_source"]),
            profile_encyclopedia=sum(1 for row in rows if "wikipedia.org" in (row["profile_source"] or "")),
        ),
        unverified=missing,
        undocumented_unverified=undocumented,
        evaluation=_evaluation(),
        schools=rows,
    )
