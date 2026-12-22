"""Build school corpora locally. Dates denote ingestion unless verified_on is set."""
from app.campus import SCHOOLS
import re
from fnmatch import fnmatch
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def split_text(text, chunk_size=600, overlap=100):
    """Prefer whole sentences and Markdown rows over a hard character limit."""
    if not 0 <= overlap < chunk_size:
        raise ValueError("require 0 <= overlap < chunk_size")
    units = []
    for line in text.splitlines(keepends=True):
        if line.lstrip().startswith("|"):
            units.append(line)
        else:
            units.extend(re.split(r"(?<=[。！？])|(?<![0-9].)(?<=[.!?])(?=\s)", line))
    chunks, window = [], []
    size = 0
    for unit in filter(None, units):
        if window and size + len(unit) > chunk_size:
            if content := "".join(window).strip():
                chunks.append(content)
            # Retain the longest whole suffix that leaves room for new text.
            keep = 0
            for previous in reversed(window):
                if keep + len(previous) > min(overlap, chunk_size - len(unit)):
                    break
                keep += len(previous)
            window = ["".join(window)[-keep:]] if keep else []
            size = keep
        window.append(unit)
        size += len(unit)
    if content := "".join(window).strip():
        chunks.append(content)
    return chunks


def build_chunks(school, topic, text, url, *, title=None, verified_on=None):
    return [
        dict(school=school, topic=topic, title=title or topic, url=url,
             date=date.today().isoformat(), verified_on=verified_on, text=part)
        for part in split_text(text)
    ]


def school_chunks(school):
    chunks = []
    for topic, item in SCHOOLS[school].resources.items():
        url = item.url
        verified = "2026-12-22" if (school, topic) == ("scut", "library_hours") else None
        if school in ("sysu", "scnu", "jnu") and topic in ("homepage", "teaching", "library_hours"):
            verified = "2026-12-22"
        chunks.extend(build_chunks(school, topic, item.description, url, title=item.title, verified_on=verified))
        if school == "gdut" and topic == "library_hours":
            schedule = [(campus, "每天", "07:30–22:30") for campus in ("大学城", "龙洞", "东风路", "揭阳")]
            schedule.extend([("番禺", "工作日", "08:30–22:30"), ("番禺", "周末", "09:30–21:00")])
            for campus, days, hours in schedule:
                text = f"{campus}校区图书馆{days}常规开放时间为 {hours}。节假日开放安排以馆方公告为准。"
                chunks.extend(build_chunks(school, topic, text, url,
                                           title=f"广工图书馆 · {campus}校区{days}", verified_on="2026-12-19"))

    if school != "gdut":
        return chunks

    # Project documentation is context, never a university notice.
    for path in sorted((ROOT / "docs").glob("*.md")):
        if path.name in {"application-summary.md", "design-systems.md", "langchain-vs-local.md", "multi-school-notes.md", "bento-palette.md"} or fnmatch(path.name, "ui-day*.md"):
            continue  # Training notes and daily UI reports may contain other schools and evaluation answers.
        url = f"https://github.com/body-cmd/campus-agent/blob/dd9a0855f46ad6caf8b0c30ca43b6fdb0c439347/docs/{path.name}"
        sections = re.split(r"(?m)^##? ", path.read_text(encoding="utf-8"))
        for section in filter(None, sections):
            heading, _, body = section.partition("\n")
            chunks.extend(build_chunks(school, "project_docs", body, url,
                                       title=f"项目文档 · {heading}"))
    return chunks


def gdut_chunks():
    return school_chunks("gdut")
