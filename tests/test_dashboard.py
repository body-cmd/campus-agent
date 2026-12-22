from datetime import datetime
from app.dashboard import dashboard, CHINA


def test_library_boundaries():
    for hour, minute, expected in [(7, 29, False), (7, 30, True), (22, 59, True), (23, 0, False)]:
        at = datetime(2026, 12, 26, hour, minute, tzinfo=CHINA)
        assert dashboard("scut", at)["libraries"][0]["active"] is expected
    assert dashboard("gdut", at)["libraries"][1]["span"] == "09:30–21:00"


def test_calendar_isolation():
    at = datetime(2027, 1, 15, 12, tzinfo=CHINA)
    assert dashboard("gdut", at)["remaining"]["hours"] == 12
    assert dashboard("scut", at)["remaining"]["days"] == 2
    assert dashboard("gdut", at)["libraries"][1]["span"] == "08:30–22:30"
