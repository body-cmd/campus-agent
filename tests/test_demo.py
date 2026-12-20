import json
import re

from build_demo import ASSETS, build


def test_public_preview_contains_only_static_files(tmp_path):
    build(tmp_path)
    assert {item.name for item in tmp_path.iterdir()} == {"static", "schools.json", "index.html", "learn.html", "life.html", "studio.html"}
    assert {item.name for item in (tmp_path / "static").iterdir()} == set(ASSETS)
    for name in ("index.html", "learn.html", "life.html", "studio.html"):
        page = (tmp_path / name).read_text(encoding="utf-8")
        assert "<body data-demo>" in page
        assert 'href="/planner"' not in page
        assert 'href="/degree"' not in page
        assert 'href="/books"' not in page
        for path in re.findall(r'(?:href|src)="(\./[^"]+)"', page):
            assert (tmp_path / path).is_file()
    schools = json.loads((tmp_path / "schools.json").read_text(encoding="utf-8"))
    assert schools[0]["id"] == "tsinghua"
    assert all(s["services"]["library"].startswith("https://") for s in schools)
