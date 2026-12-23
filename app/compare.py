"""Dual-school fact comparison with strictly cited agent verdicts.

Reuses app.dashboard (campus_verified.json + CALENDARS) and calls
app.tools.campus_lookup twice (once per school). Never fabricates missing
hours or dates: unverified schools and fields are explicitly marked "未核实".
"""
from __future__ import annotations

import json
import re

from .campus import SCHOOLS, school_display_name
from .chat_language import ChatLanguage
from .dashboard import dashboard
from .tools import campus_lookup

_SPAN_RE = re.compile(r"^(\d{2}):(\d{2})–(\d{2}):(\d{2})$")
_DAY_WATCH = {"cau", "cqu", "lzu"}


def _span_minutes(span: str | None) -> int | None:
    if not span:
        return None
    m = _SPAN_RE.match(span.strip())
    if not m:
        return None
    start = int(m.group(1)) * 60 + int(m.group(2))
    end = int(m.group(3)) * 60 + int(m.group(4))
    if end == 24 * 60 and start == 0:
        return 1440
    if end <= start:
        return (24 * 60 - start) + end
    return end - start


def _format_minutes(mins: int, zh: bool) -> str:
    h, m = divmod(mins, 60)
    if zh:
        return f"{h} 小时" + (f" {m} 分钟" if m else "")
    return f"{h}h" + (f" {m}m" if m else "")


def _school_snapshot(school_id: str, language: ChatLanguage | None) -> dict:
    school = SCHOOLS[school_id]
    board = dashboard(school_id)
    raw_lookup = campus_lookup("图书馆 校历 官网", school=school_id, language=language)
    lookup_links = json.loads(raw_lookup) if raw_lookup.startswith("[") else []

    libs = board.get("libraries") or []
    best_lib = None
    best_mins = -1
    for item in libs:
        mins = _span_minutes(item.get("span"))
        if mins is not None and mins > best_mins:
            best_mins = mins
            best_lib = item
    if best_lib is None and libs:
        best_lib = libs[0]

    has_lib = bool(libs)
    has_cal = bool(board.get("events"))
    status = "both" if has_lib and has_cal else "library" if has_lib else "calendar" if has_cal else "none"
    display = school_display_name(school, language)

    return {
        "id": school_id,
        "name": display,
        "english_name": school.english_name,
        "status": status,
        "tz": board.get("tz"),
        "utc": board.get("utc"),
        "clock": board.get("clock"),
        "library": {
            "verified": has_lib,
            "label": (best_lib.get("label") if best_lib else None),
            "label_en": (best_lib.get("label_en") if best_lib else None),
            "span": (best_lib.get("span") if best_lib else None),
            "minutes": (best_mins if best_mins > 0 else None),
            "state": (best_lib.get("state") if best_lib else None),
            "url": (best_lib.get("url") or board.get("hours_url")) if best_lib else None,
        },
        "calendar": {
            "verified": has_cal,
            "next_event": board.get("remaining"),
            "url": board.get("source"),
        },
        "lookup": {
            "count": len(lookup_links),
            "links": [
                {"title": item["title"], "url": item["url"]}
                for item in lookup_links
                if str(item.get("url", "")).startswith("https://")
            ][:5],
        },
        "resource_count": len(school.resources),
        "homepage_url": school.resources["homepage"].url,
    }


def _cite(side: dict, label: str, url: str | None) -> list[dict]:
    if url and url.startswith("https://"):
        return [{"school_id": side["id"], "label": label, "url": url}]
    return []


def compare_schools(school_a: str, school_b: str, language: ChatLanguage | None = None) -> dict:
    zh = language is None or language.startswith("zh")
    a = _school_snapshot(school_a, language)
    b = _school_snapshot(school_b, language)
    verdict: list[dict] = []

    # 1. Library regular hours comparison
    la, lb = a["library"], b["library"]
    lib_cites = _cite(a, f"{a['name']} · {la['label'] or '图书馆'}", la["url"]) + _cite(
        b, f"{b['name']} · {lb['label'] or '图书馆'}", lb["url"]
    )
    if la["minutes"] is not None and lb["minutes"] is not None:
        if la["minutes"] > lb["minutes"]:
            winner = a["id"]
            text = (
                f"{a['name']} 单日最长常规时段更长（{_format_minutes(la['minutes'], zh)} vs {_format_minutes(lb['minutes'], zh)}）。"
                if zh else
                f"{a['name']} lists a longer regular daily window ({_format_minutes(la['minutes'], zh)} vs {_format_minutes(lb['minutes'], zh)})."
            )
        elif lb["minutes"] > la["minutes"]:
            winner = b["id"]
            text = (
                f"{b['name']} 单日最长常规时段更长（{_format_minutes(lb['minutes'], zh)} vs {_format_minutes(la['minutes'], zh)}）。"
                if zh else
                f"{b['name']} lists a longer regular daily window ({_format_minutes(lb['minutes'], zh)} vs {_format_minutes(la['minutes'], zh)})."
            )
        else:
            winner = "tie"
            text = (
                f"两校已核实馆区单日最长常规时段相同（{_format_minutes(la['minutes'], zh)}）。"
                if zh else
                f"Both schools list the same longest regular daily window ({_format_minutes(la['minutes'], zh)})."
            )
    else:
        winner = "unverified"
        missing = [s["name"] for s, lib in ((a, la), (b, lb)) if lib["minutes"] is None]
        joined = "、".join(missing) if zh else ", ".join(missing)
        text = (
            f"{joined} 图书馆常规时段未核实，不做时长比较。"
            if zh else
            f"Library regular hours are unverified for {joined}; no duration comparison made."
        )
    verdict.append({"topic": "library_hours", "winner": winner, "summary": text, "citations": lib_cites})

    # 2. Next verified calendar node comparison
    ca, cb = a["calendar"], b["calendar"]
    cal_cites = _cite(a, f"{a['name']} · 校历", ca["url"]) + _cite(b, f"{b['name']} · 校历", cb["url"])
    na, nb = ca["next_event"], cb["next_event"]
    if na and nb:
        if na["date"] < nb["date"]:
            winner = a["id"]
            text = (
                f"{a['name']} 下一个已核实节点更早（{na['date']} {na['name']}；{b['name']} 为 {nb['date']} {nb['name']}）。"
                if zh else
                f"{a['name']} reaches its next verified date sooner ({na['date']} vs {nb['date']})."
            )
        elif nb["date"] < na["date"]:
            winner = b["id"]
            text = (
                f"{b['name']} 下一个已核实节点更早（{nb['date']} {nb['name']}；{a['name']} 为 {na['date']} {na['name']}）。"
                if zh else
                f"{b['name']} reaches its next verified date sooner ({nb['date']} vs {na['date']})."
            )
        else:
            winner = "tie"
            text = (
                f"两校下一个已核实节点同为 {na['date']}。"
                if zh else
                f"Both schools share the same next verified date ({na['date']})."
            )
    else:
        winner = "unverified"
        missing = [s["name"] for s, n in ((a, na), (b, nb)) if not n]
        joined = "、".join(missing) if zh else ", ".join(missing)
        text = (
            f"{joined} 暂无未来已核实校历节点（未核实），不做日期比较。"
            if zh else
            f"No upcoming verified calendar node for {joined} (unverified); no date comparison made."
        )
    verdict.append({"topic": "calendar", "winner": winner, "summary": text, "citations": cal_cites})

    # 3. Official link coverage via campus_lookup × 2
    link_cites = _cite(a, f"{a['name']} · 官网", a["homepage_url"]) + _cite(b, f"{b['name']} · 官网", b["homepage_url"])
    ra, rb = a["resource_count"], b["resource_count"]
    if ra > rb:
        winner = a["id"]
        text = (
            f"{a['name']} 收录的已核实官方入口更多（{ra} vs {rb}）。"
            if zh else
            f"{a['name']} has more curated official links ({ra} vs {rb})."
        )
    elif rb > ra:
        winner = b["id"]
        text = (
            f"{b['name']} 收录的已核实官方入口更多（{rb} vs {ra}）。"
            if zh else
            f"{b['name']} has more curated official links ({rb} vs {ra})."
        )
    else:
        winner = "tie"
        text = (
            f"两校收录的已核实官方入口数量相同（各 {ra} 个）。"
            if zh else
            f"Both schools have the same number of curated official links ({ra} each)."
        )
    verdict.append({"topic": "official_links", "winner": winner, "summary": text, "citations": link_cites})

    unverified_involved = [s["id"] for s in (a, b) if s["status"] == "none" or s["id"] in _DAY_WATCH]
    note_parts_zh: list[str] = []
    note_parts_en: list[str] = []
    for s in (a, b):
        if s["id"] not in unverified_involved:
            continue
        gaps_zh: list[str] = []
        gaps_en: list[str] = []
        if not s["library"]["verified"]:
            gaps_zh.append("图书馆")
            gaps_en.append("library hours")
        if not s["calendar"]["verified"]:
            gaps_zh.append("校历")
            gaps_en.append("calendar")
        if gaps_zh:
            note_parts_zh.append(f"{s['name']}：{'、'.join(gaps_zh)}未核实")
            note_parts_en.append(f"{s['name']}: {', '.join(gaps_en)} unverified")
    return {
        "a": a,
        "b": b,
        "verdict": verdict,
        "unverified_notice": bool(unverified_involved),
        "unverified_ids": unverified_involved,
        "unverified_note_zh": "；".join(note_parts_zh) if note_parts_zh else None,
        "unverified_note_en": "; ".join(note_parts_en) if note_parts_en else None,
    }
