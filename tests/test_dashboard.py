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


def test_guangzhou_school_sources_and_breaks():
    from app.campus import SCHOOLS
    from app.llm import demo_reply

    for school, span, day in [('sysu', '07:30–22:30', 18), ('scnu', '07:10–22:30', 25),
                              ('jnu', '07:00–22:30', 24)]:
        data = dashboard(school, datetime(2027, 1, 10, tzinfo=CHINA))
        assert data['remaining']['date'] == f'2027-01-{day}'
        assert data['libraries'][0]['span'] == span
        assert school + '.edu.cn/' in data['hours_url']
        assert span in demo_reply(SCHOOLS[school].name + '图书馆几点开门？')
        assert 'teaching' in SCHOOLS[school].resources


def test_verified_schools_have_sourced_data():
    import json
    from datetime import date
    from zoneinfo import ZoneInfo
    from app.campus import SCHOOLS, _AREAS
    from app.dashboard import VERIFIED, day_hours

    assert len(VERIFIED) >= 20
    for school, data in VERIFIED.items():
        assert school in SCHOOLS and date.fromisoformat(data["checked"]) >= date(2026, 12, 22)
        ZoneInfo(_AREAS[school]["zone"])
        assert data["libraries"] or data["calendar"]
        if data["calendar"]:
            assert data["calendar"]["url"].startswith("https://")
            days = [day for day, _ in data["calendar"]["events"]]
            assert days == sorted(days) and all(date.fromisoformat(day) for day in days)
        for lib in data["libraries"]:
            assert lib["url"].startswith("https://") and lib["label"] and lib["label_en"]
            for weekday in range(7):
                span = day_hours(lib["hours"], weekday)
                assert span in ("", "closed") or span.count("–") == 1
        for closure in data["closures"]:
            assert closure["start"] <= closure["end"] and closure["kind"] in ("closed", "notice")
            assert closure["url"].startswith("https://")


def test_overseas_schools_use_local_time_zone():
    from datetime import datetime, timezone
    from app.dashboard import dashboard

    moment = datetime(2027, 1, 12, 15, 0, tzinfo=timezone.utc)  # Tuesday
    mit = dashboard("mit", moment)
    assert (mit["tz"], mit["utc"], mit["clock"]) == ("America/New_York", "UTC-5", "10:00")
    assert mit["libraries"][0]["span"] == "09:00–21:00" and mit["libraries"][0]["state"] == "open"
    assert mit["remaining"]["name"] == "春季学期开课" and mit["remaining"]["date"] == "2027-02-01"
    tokyo = dashboard("tokyo", moment)
    assert (tokyo["clock"], tokyo["utc"]) == ("00:00", "UTC+9")
    assert tokyo["libraries"][0]["state"] == "closed"
    sat = datetime(2027, 1, 9, 12, 0, tzinfo=timezone.utc)
    assert dashboard("tokyo", sat)["libraries"][0]["span"] == "09:00–19:00"
    assert dashboard("cambridge", datetime(2027, 1, 10, 12, tzinfo=timezone.utc))["libraries"][0]["state"] == "closed"


def test_closures_unlisted_days_and_unverified_schools():
    from datetime import datetime, timezone
    from app.dashboard import dashboard

    christmas = datetime(2026, 12, 25, 12, tzinfo=timezone.utc)
    assert dashboard("yale", christmas)["libraries"][0]["state"] == "closed"
    assert dashboard("yale", christmas)["libraries"][0]["closure_url"].startswith("https://")
    assert dashboard("stanford", christmas)["libraries"][0]["state"] == "notice"
    whu_sat = dashboard("whu", datetime(2027, 1, 9, 4, tzinfo=timezone.utc))
    assert whu_sat["libraries"][0]["state"] == "unlisted" and whu_sat["libraries"][0]["span"] is None
    cam_sun = dashboard("cambridge", datetime(2027, 2, 7, 12, tzinfo=timezone.utc))
    assert cam_sun["libraries"][0]["state"] == "closed"
    # Schools with newly verified official calendars still leave unverified library hours empty.
    jan = datetime(2027, 1, 10, tzinfo=timezone.utc)
    cqu = dashboard("cqu", jan)
    assert cqu["libraries"] == [] and cqu["remaining"]["date"] == "2027-01-25"
    lzu = dashboard("lzu", jan)
    assert lzu["libraries"] == [] and lzu["remaining"]["date"] == "2027-01-18"
    # Schools without verified data must not receive invented hours or dates.
    cau = dashboard("cau", jan)
    assert cau["libraries"] == [] and cau["remaining"] is None and cau["events"] == {}


def test_profile_translations_cover_verified_schools():
    import json
    from app.dashboard import VERIFIED, CALENDARS
    from pathlib import Path

    root = Path(__file__).resolve().parents[1] / "static"
    text = json.loads((root / "data" / "school-profiles-i18n.json").read_text(encoding="utf-8"))
    from app.campus import SCHOOLS
    assert set(VERIFIED) | set(CALENDARS) <= set(text["schools"]) == set(SCHOOLS)
    for entry in text["schools"].values():
        assert all(entry[key].strip() for key in ("original", "en", "ja", "ko"))
    for key, labels in text["labels"].items():
        if key != "kind":
            assert len(labels) == 4
    # Every calendar event name must have a four-language entry in the dashboard script.
    script = (root / "bento.js").read_text(encoding="utf-8")
    names = {name for data in VERIFIED.values() if data["calendar"] for _, name in data["calendar"]["events"]}
    for name in names:
        row = next((line for line in script.splitlines() if line.startswith(name + "|")), None)
        assert row and len(row.split("|")) == 4, name


def test_overnight_hours_and_day14_schools():
    from datetime import datetime, timezone
    from app.dashboard import VERIFIED, dashboard

    assert len(VERIFIED) >= 50
    # Princeton Firestone: Sunday-Thursday 08:00-02:00, Friday-Saturday 08:00-23:00 (New York time).
    thursday_night = dashboard("princeton", datetime(2027, 2, 5, 6, 0, tzinfo=timezone.utc))  # Fri 01:00
    assert thursday_night["libraries"][0]["state"] == "open"
    friday_morning = dashboard("princeton", datetime(2027, 2, 5, 8, 0, tzinfo=timezone.utc))  # Fri 03:00
    assert friday_morning["libraries"][0]["state"] == "closed"
    friday_noon = dashboard("princeton", datetime(2027, 2, 5, 17, 0, tzinfo=timezone.utc))
    assert friday_noon["libraries"][0]["span"] == "08:00–23:00" and friday_noon["libraries"][0]["state"] == "open"
    nus = dashboard("nus", datetime(2027, 1, 12, 2, 0, tzinfo=timezone.utc))  # Tue 10:00 in Singapore
    assert (nus["utc"], nus["libraries"][0]["span"], nus["libraries"][0]["state"]) == ("UTC+8", "09:00–21:00", "open")
    assert dashboard("nus", datetime(2027, 1, 17, 2, tzinfo=timezone.utc))["libraries"][0]["state"] == "closed"  # Sunday
    assert dashboard("tum", datetime(2027, 1, 12, 12, tzinfo=timezone.utc))["libraries"][0]["span"] == "08:00–24:00"


def test_day14_photo_credits():
    import json
    from pathlib import Path
    root = Path(__file__).resolve().parents[1]
    photos = json.loads((root / "static/data/school-photos.json").read_text(encoding="utf-8"))
    assert len(photos) >= 63
    for key, photo in photos.items():
        assert photo["license"].startswith(("CC", "Public")), key
        assert photo["author"].strip() and photo["page"].startswith("https://commons.wikimedia.org/wiki/File:")


def test_day15_schools_and_partial_verification():
    from datetime import datetime, timezone
    from app.dashboard import VERIFIED, CALENDARS, dashboard

    assert len(set(VERIFIED) | set(CALENDARS)) >= 77
    # Calendar-only and library-only schools show only what was verified.
    jlu = dashboard("jlu", datetime(2027, 1, 5, tzinfo=timezone.utc))
    assert jlu["libraries"] == [] and jlu["remaining"]["date"] == "2027-01-18"
    dartmouth = dashboard("dartmouth", datetime(2026, 12, 24, 17, tzinfo=timezone.utc))
    assert dartmouth["remaining"] is None and dartmouth["libraries"][0]["state"] == "closed"
    # NYU Bobst runs 07:00 to 01:00; at 00:30 New York time it is still open.
    nyu = dashboard("nyu", datetime(2027, 1, 12, 5, 30, tzinfo=timezone.utc))
    assert nyu["clock"] == "00:30" and nyu["libraries"][0]["state"] == "open"
    nyu_late = dashboard("nyu", datetime(2027, 1, 12, 7, 0, tzinfo=timezone.utc))
    assert nyu_late["libraries"][0]["state"] == "closed"
    # Southern-hemisphere schools use their own year-end dates, not a Northern winter break.
    usyd = dashboard("usyd", datetime(2026, 12, 30, 1, tzinfo=timezone.utc))
    assert usyd["libraries"][0]["state"] == "closed" and usyd["remaining"]["name"] == "第一学期开课"
    xmu = dashboard("xmu", datetime(2026, 12, 30, tzinfo=timezone.utc))
    assert xmu["remaining"]["date"] == "2027-01-10"
    chicago = dashboard("uchicago", datetime(2027, 1, 12, 17, tzinfo=timezone.utc))  # Tue 11:00 Chicago
    assert chicago["libraries"][0]["span"] == "08:00–24:00" and chicago["libraries"][0]["state"] == "open"


def test_day16_profiles_and_partial_hours():
    import json
    from datetime import datetime, timezone
    from pathlib import Path
    from app.campus import SCHOOLS
    from app.dashboard import dashboard

    root = Path(__file__).resolve().parents[1] / "static/data"
    assert set(json.loads((root / "school-photos.json").read_text())) == set(SCHOOLS)
    translations = json.loads((root / "school-profiles-i18n.json").read_text())
    assert set(translations["countries"]) == set(json.loads((root / "countries.json").read_text()))
    sat = datetime(2027, 1, 9, 4, tzinfo=timezone.utc)
    assert dashboard("ecnu", sat)["remaining"]["date"] == "2027-01-18"
    assert dashboard("nankai", sat)["libraries"][0]["span"] == "08:00–17:00"
    assert dashboard("uchile", sat)["libraries"][0]["state"] == "unlisted"
