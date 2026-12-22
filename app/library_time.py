"""GDUT regular library hours transcribed on 2026-12-19."""
from datetime import datetime

DAILY = "07:30–22:30"
WEEKDAY = "08:30–22:30"
WEEKEND = "09:30–21:00"


def interval(question: str) -> dict[str, str] | None:
    campuses = [c for c in ("大学城", "龙洞", "东风路", "揭阳", "番禺") if c in question]
    if len(campuses) != 1:
        return None
    hours = DAILY
    if campuses[0] == "番禺":
        if "周末比工作日晚开" in question:
            return {"start": WEEKDAY.split("–")[0], "end": WEEKEND.split("–")[0]}
        if ("周末" in question) == ("工作日" in question):
            return None
        hours = WEEKEND if "周末" in question else WEEKDAY
    if "多少小时" not in question and "开多久" not in question:
        return None
    start, end = hours.split("–")
    return {"start": start, "end": end}


def time_difference(start: str, end: str) -> str:
    """Calculate elapsed hours between two same-day HH:MM times."""
    delta = datetime.strptime(end, "%H:%M") - datetime.strptime(start, "%H:%M")
    if delta.days < 0:
        raise ValueError("end precedes start")
    return f"按常规时间表，{start} 到 {end} 相差 {delta.total_seconds() / 3600:g} 小时。"


def countdown(now: datetime, target: datetime) -> dict:
    """Whole days and hours remaining until the start of a calendar date."""
    hours = max(0, int((target - now).total_seconds() // 3600))
    return {"days": hours // 24, "hours": hours % 24}
