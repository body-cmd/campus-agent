"""Build a standalone read-only campus demo and local study room."""
import json
import sys
from tempfile import TemporaryDirectory
from pathlib import Path
from shutil import copyfile

from app.campus import school_directory

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"
ASSETS = tuple((ROOT / "demo-assets.txt").read_text(encoding="utf-8").split())
FEEDBACK = "https://github.com/body-cmd/campus-agent/issues/1"


def build(output: Path):
    output.mkdir(parents=True, exist_ok=True)
    assets = output / "static"
    assets.mkdir(exist_ok=True)
    for name in ASSETS:
        copyfile(STATIC / name, assets / name)
    for source, target in (("campus.html", "index.html"), ("learn.html", "learn.html"), ("life.html", "life.html"), ("studio.html", "studio.html")):
        html = (STATIC / source).read_text(encoding="utf-8")
        html = html.replace('<body>', '<body data-demo>').replace('"/static/', '"./static/')
        html = html.replace('<script src="./static/oneko-toggle.js" data-oneko-src="./static/vendor/oneko/oneko.js" data-cat="./static/vendor/oneko/oneko.gif" defer></script>\n', '')
        html = html.replace('href="/"', 'href="./index.html"')
        html = html.replace('href="/campus"', 'href="./index.html"').replace('href="/learn"', 'href="./learn.html"')
        html = html.replace('href="/life"', 'href="./life.html"')
        html = html.replace('href="/studio"', 'href="./studio.html"')
        html = html.replace('<a href="./index.html" data-en="Campus chat">校园问答</a>', '')
        html = html.replace('<a href="/planner" data-en="Student planner">学生工作台</a>',
                            f'<a href="{FEEDBACK}" target="_blank" rel="noopener" data-en="Feedback ↗">意见反馈 ↗</a>')
        html = html.replace('<a href="/degree" data-en="Credits">学分追踪</a>', '')
        html = html.replace('<a href="/books" data-en="Books">找书</a>', '')
        html = html.replace('<main class="workspace">', '''<main class="workspace">
          <p class="demo-info" data-en="Preview · Sample events and discussions only. Notes stay in your browser.">公开体验版 · 活动与讨论为虚构示例。学习笔记仅保存在本机，请勿录入敏感信息。</p>''')
        (output / target).write_text(html, encoding="utf-8")
    directory = json.dumps(school_directory(), ensure_ascii=False)
    (output / "schools.json").write_text(directory, encoding="utf-8")


def check(output: Path):
    """Check every Rust artifact against the Python preview before publishing."""
    with TemporaryDirectory() as tmp:
        reference = Path(tmp)
        build(reference)
        def files(root):
            return {path.relative_to(root) for path in root.rglob("*") if path.is_file()}
        if files(output) != files(reference):
            raise ValueError("Unexpected or missing preview files")
        for path in files(reference):
            def load(root):
                text = (root / path).read_text(encoding="utf-8")
                return json.loads(text) if path.suffix == ".json" else text
            if load(output) != load(reference):
                raise ValueError(f"Preview mismatch: {path}")


if __name__ == "__main__" and sys.argv[1:] == ["--check"]:
    check(ROOT / "_site")
elif __name__ == "__main__":
    build(ROOT / "_site")
