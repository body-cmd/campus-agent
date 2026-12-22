"""Curated student calendar dates and regular hours. All times are Beijing time."""
from datetime import datetime, timedelta, timezone

from .campus import SCHOOLS
from .library_time import DAILY, WEEKDAY, WEEKEND, countdown

CHINA = timezone(timedelta(hours=8))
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


def dashboard(school, now=None):
    now = (now or datetime.now(CHINA)).astimezone(CHINA)
    today = now.date().isoformat()
    source, events = CALENDARS.get(school, (None, []))
    upcoming = next(((day, name) for day, name in events if day > today), None)
    remaining = None
    if upcoming:
        day, name = upcoming
        target = datetime.fromisoformat(day).replace(tzinfo=CHINA)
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
        libraries.append(dict(label=label, span=span, active=start <= clock < end))
    hours = SCHOOLS[school].resources.get("library_hours")
    return dict(today=today, clock=clock, events=dict(events), source=source, remaining=remaining,
                libraries=libraries, hours_url=hours.url if hours else None)
