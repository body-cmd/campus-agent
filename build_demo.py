"""Build a standalone read-only campus demo and local study room."""
import json
from pathlib import Path
from shutil import copyfile

from app.campus import school_directory

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"
ASSETS = (
    "campus.js", "campus.css", "campus.svg", "planner.css", "glass.css",
    "i18n.js", "school-choice.js", "calendar.js", "learn.js", "learn.css",
    "learning.js", "notebook.js", "life.js", "life.css", "life-tools.js",
)
FEEDBACK = "https://github.com/body-cmd/campus-agent/issues/1"


def build(output: Path):
    output.mkdir(parents=True, exist_ok=True)
    assets = output / "static"
    assets.mkdir(exist_ok=True)
    for name in ASSETS:
        copyfile(STATIC / name, assets / name)
    for source, target in (("campus.html", "index.html"), ("learn.html", "learn.html"), ("life.html", "life.html")):
        html = (STATIC / source).read_text(encoding="utf-8")
        html = html.replace('<body>', '<body data-demo>').replace('"/static/', '"./static/')
        html = html.replace('href="/"', 'href="./index.html"')
        html = html.replace('href="/campus"', 'href="./index.html"').replace('href="/learn"', 'href="./learn.html"')
        html = html.replace('href="/life"', 'href="./life.html"')
        html = html.replace('<a href="./index.html" data-en="Chat">校园问答</a>', '')
        html = html.replace('<a href="/planner" data-en="Planner">学生工作台</a>',
                            f'<a href="{FEEDBACK}" target="_blank" rel="noopener" data-en="Feedback ↗">意见反馈 ↗</a>')
        html = html.replace('<main class="workspace">', '''<main class="workspace">
          <p class="demo-info" data-en="Preview · Sample events and discussions only. Notes stay in your browser.">公开体验版 · 活动与讨论为虚构示例。学习笔记仅保存在本机，请勿录入敏感信息。</p>''')
        (output / target).write_text(html, encoding="utf-8")
    directory = json.dumps(school_directory(), ensure_ascii=False)
    (output / "schools.json").write_text(directory, encoding="utf-8")


if __name__ == "__main__":
    build(ROOT / "_site")
