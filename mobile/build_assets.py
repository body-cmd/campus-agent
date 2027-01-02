"""Run from the repository root with python -m mobile.build_assets."""
import json
import re
import shutil
from pathlib import Path

from app.rag.competitions import listing

HERE = Path(__file__).resolve().parent
WEB = HERE.parent / "static"


def build(out):
    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(HERE / "pages", out)
    assets = out / "static"
    assets.mkdir()
    for name in ("map", "competitions"):
        html = (WEB / f"{name}.html").read_text()
        html = re.sub(r'<script src="/static/oneko-toggle.js"[^>]*></script>', '', html)
        html = html.replace('<script defer src="/static/pwa/register.js"></script>', '')
        (out / f"{name}.html").write_text(html)
    for folder in ("vendor/maplibre", "data/gdut-map"):
        shutil.copytree(WEB / folder, assets / folder)
    for name in ("planner.css", "glass.css", "campus.svg", "fonts/ma-shan-zheng-display.woff2",
                 "competitions.css", "map.css", "data/bell-schedules.json",
                 "data/gdut-calendar-2026-2027.json", "data/gdut-class-times.json"):
        (assets / name).parent.mkdir(exist_ok=True)
        shutil.copyfile(WEB / name, assets / name)

    # Follow only relative ES module imports. No account, sync or web bootstrap.
    pending = ["timetable.js", "planner-store.js", "map.js", "competitions.js"]
    while pending:
        name = pending.pop()
        if (assets / name).exists():
            continue
        js = (WEB / name).read_text()
        if name == "competitions.js":
            js = js.replace("/api/competitions", "/static/data/competitions.json")
        pending.extend(re.findall(r'''from\s+['"]\./([\w.-]+\.js)['"]''', js))
        (assets / name).write_text(js)
    (assets / "data/competitions.json").write_text(json.dumps(listing(), ensure_ascii=False))


if __name__ == "__main__":
    build(HERE / "frontend-dist")
