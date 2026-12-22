"""Curated student calendar dates and regular hours, in each school's local time zone."""
import json
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from .campus import SCHOOLS, _AREAS
from .library_time import DAILY, WEEKDAY, WEEKEND, countdown

CHINA = timezone(timedelta(hours=8))
DAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
try:
    VERIFIED = json.loads(Path(__file__).with_name("campus_verified.json").read_text(encoding="utf-8"))
except (OSError, ValueError):
    VERIFIED = {}
CALENDARS = {
    "sysu": ("https://www.sysu.edu.cn/index/xl.htm", [("2027-01-18", "寒假开始")]),
    "scnu": ("https://jw.scnu.edu.cn/a/20260407/3562.html", [("2027-01-25", "寒假开始")]),
    "jnu": ("https://www.jnu.edu.cn/2022/0829/c36421a714341/page.htm", [("2027-01-24", "寒假开始")]),
    "gdut": ("https://jwc.gdut.edu.cn/info/1199/4396.htm", [
        ("2027-01-01", "元旦"),
        ("2027-01-16", "寒假开始"),
        ("2027-02-25", "寒假最后一天"),
        ("2027-07-10", "暑假开始"),
    ]),
    "scut": ("https://www2.scut.edu.cn/_upload/article/files/e9/c6/5862eb504a73961d6b65196df6f7/622671af-b4d3-40bc-8ad2-87d465d39c46.pdf#page=3", [
        ("2026-11-17", "校庆日"),
        ("2027-01-01", "元旦"),
        ("2027-01-18", "寒假开始"),
        ("2027-02-26", "报到注册开始"),
        ("2027-02-28", "寒假最后一天"),
    ]),
}


def day_hours(hours, weekday):
    """Hours text for a weekday: a daily string, or a dict keyed by 'mon-fri', 'sat', 'sat-sun'..."""
    if isinstance(hours, str):
        return hours
    for key, value in hours.items():
        first, _, last = key.partition("-")
        if DAYS.index(first) <= weekday <= DAYS.index(last or first):
            return value
    return ""


def offset_label(now):
    minutes = int(now.utcoffset().total_seconds() // 60)
    sign, minutes = ("+" if minutes >= 0 else "-"), abs(minutes)
    return f"UTC{sign}{minutes // 60}" + (f":{minutes % 60:02d}" if minutes % 60 else "")


def verified_libraries(entries, closures, now):
    clock, today = now.strftime("%H:%M"), now.date().isoformat()
    closure = next((c for c in closures if c["start"] <= today <= c["end"]), None)
    out = []
    for lib in entries:
        span = day_hours(lib["hours"], now.weekday())
        item = dict(label=lib["label"], label_en=lib["label_en"], url=lib["url"], span=None)
        if closure:
            item.update(active=False, state=closure["kind"], closure_url=closure["url"])
        elif span == "closed":
            item.update(active=False, state="closed")
        elif not span:
            item.update(active=False, state="unlisted")
        else:
            start, end = span.split("–")
            overnight = end <= start and end != "24:00"
            active = (clock >= start or clock < end) if overnight else start <= clock < end
            if not active:
                # An overnight session from yesterday may still be running (e.g. 08:00–02:00).
                yesterday = day_hours(lib["hours"], (now.weekday() - 1) % 7)
                if yesterday not in ("", "closed"):
                    y_start, y_end = yesterday.split("–")
                    if y_end <= y_start and y_end != "24:00" and clock < y_end:
                        active, span = True, yesterday
            item.update(span=span, active=active, state="open" if active else "closed")
        if lib.get("note"):
            item.update(note=lib["note"], note_en=lib["note_en"])
        out.append(item)
    return out


def dashboard(school, now=None):
    zone = ZoneInfo(_AREAS.get(school, {}).get("zone", "Asia/Shanghai"))
    now = (now or datetime.now(zone)).astimezone(zone)
    today = now.date().isoformat()
    verified = VERIFIED.get(school)
    source, events = CALENDARS.get(school, (None, []))
    if verified and verified["calendar"]:
        source, events = verified["calendar"]["url"], [tuple(e) for e in verified["calendar"]["events"]]
    upcoming = next(((day, name) for day, name in events if day > today), None)
    remaining = None
    if upcoming:
        day, name = upcoming
        target = datetime.fromisoformat(day).replace(tzinfo=zone)
        remaining = dict(date=day, name=name, **countdown(now, target))

    clock = now.strftime("%H:%M")
    slots = {}
    if school == "gdut":
        slots = {"大学城、龙洞、东风路、揭阳": DAILY, "番禺": WEEKEND if now.weekday() >= 5 else WEEKDAY}
    elif school == "scut":
        slots = {"华工图书馆": "07:30–23:00"}
    elif school == "sysu":
        slots = {"南校园": "07:30–22:30"}
    elif school == "scnu":
        slots = {"石牌校园": "07:10–22:30"}
    elif school == "jnu":
        slots = {"石牌校区": "07:00–22:30"}
    libraries = []
    for label, span in slots.items():
        start, end = span.split("–")
        active = start <= clock < end
        libraries.append(dict(label=label, span=span, active=active, state="open" if active else "closed"))
    hours = SCHOOLS[school].resources.get("library_hours")
    hours_url = hours.url if hours else None
    if verified:
        libraries = verified_libraries(verified["libraries"], verified["closures"], now)
        hours_url = verified["libraries"][0]["url"] if verified["libraries"] else hours_url
    return dict(today=today, clock=clock, events=dict(events), source=source, remaining=remaining,
                libraries=libraries, hours_url=hours_url, tz=str(zone), utc=offset_label(now))
