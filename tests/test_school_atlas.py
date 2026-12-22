import json
from pathlib import Path
from zoneinfo import ZoneInfo

from app.campus import school_directory

ROOT = Path(__file__).resolve().parents[1]


def records(name):
    return json.loads((ROOT / "static" / "data" / f"{name}.json").read_text(encoding="utf-8"))


def test_atlas_coverage_and_sources():
    schools = school_directory()
    profiles = records("school-profiles")
    countries = records("countries")
    assert profiles.keys() == {s["id"] for s in schools}
    for school in schools:
        profile = profiles[school["id"]]
        assert profile["fact"] and profile["source"].startswith("https://")
        area = school["area"]
        ZoneInfo(area["zone"])
        country = countries["中国" if school["region"].startswith("中国") else area["name"]]
        assert country["language"] and country["feature"]
        assert all(country[key].startswith("https://") for key in ("reference", "source"))


def test_campus_photo_credits_and_local_files():
    photos = records("school-photos")
    for key in ("gdut", "scut", "sysu", "scnu", "jnu"):
        assert photos[key]["local"]
    for photo in photos.values():
        assert photo["page"].startswith("https://commons.wikimedia.org/wiki/File:")
        assert photo["author"] and photo["license"] and photo["caption"]
        if photo.get("local"):
            assert (ROOT / photo["local"].lstrip("/")).read_bytes().startswith(b"\xff\xd8")
