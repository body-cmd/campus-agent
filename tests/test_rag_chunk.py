from app.rag.chunk import build_chunks, gdut_chunks, split_text


def test_chunk_overlap():
    sentences = [str(i) * 99 + "。" for i in range(8)]
    chunks = split_text("".join(sentences))
    assert chunks == ["".join(sentences[:6]), "".join(sentences[5:])]


def test_chunk_has_source_url():
    url = "https://jxfw.gdut.edu.cn/"
    chunks = build_chunks("gdut", "teaching", "选课。", url)
    assert chunks[0]["url"] == url
    assert chunks[0]["date"] and chunks[0]["title"]


def test_rows_and_list_numbers_are_atomic():
    line = "| 名称 | 说明。详情。 |"
    assert split_text(line, 6, 1) == [line]
    assert split_text("Hello. 8. Next.", 9, 0) == ["Hello.", "8. Next."]


def test_gdut_corpus():
    chunks = gdut_chunks()
    assert 30 <= len(chunks) <= 50
    assert all(c["school"] == "gdut" and c["url"].startswith("https://") for c in chunks)
    hours = [c for c in chunks if c["verified_on"] == "2026-12-19"]
    assert len(hours) == 6
    assert any("番禺校区图书馆周末" in c["text"] and "09:30–21:00" in c["text"] for c in hours)


def test_daily_ui_reports_never_enter_gdut_corpus():
    from pathlib import Path
    reports = [p.name for p in (Path(__file__).resolve().parents[1] / "docs").glob("ui-day*.md")]
    assert reports
    reports.extend(["application-summary.md", "design-systems.md"])
    assert not [c for c in gdut_chunks() if any(name in c["url"] for name in reports)]
