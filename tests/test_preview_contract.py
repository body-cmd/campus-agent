import json
import re
from pathlib import Path

from app.campus import school_directory
from build_demo import build

ROOT = Path(__file__).resolve().parent.parent


def _rust_school_fields() -> set[str]:
    source = (ROOT / "src" / "directory.rs").read_text(encoding="utf-8")
    body = re.search(r"pub struct School \{(.*?)\n\}", source, re.S).group(1)
    return set(re.findall(r"^\s*(?:pub\s+)?(\w+):", body, re.M))


def test_rust_preview_school_serializes_every_python_directory_field():
    assert set(school_directory()[0]) <= _rust_school_fields()


def test_rust_preview_loads_localized_school_names():
    source = (ROOT / "src" / "directory.rs").read_text(encoding="utf-8")
    assert 'include_str!("../app/school_names.json")' in source
    names = json.loads((ROOT / "app" / "school_names.json").read_text(encoding="utf-8"))
    rows = {row["id"]: row for row in school_directory()}
    assert names and set(names) <= set(rows)
    for school_id, localized in names.items():
        assert rows[school_id]["names"] == {k: v for k, v in localized.items() if v.strip()}


def test_public_preview_schools_json_keeps_localized_names(tmp_path):
    build(tmp_path)
    schools = json.loads((tmp_path / "schools.json").read_text(encoding="utf-8"))
    assert schools[0]["names"]["ja"] == "清華大学"
    assert all(isinstance(row["names"], dict) for row in schools)
