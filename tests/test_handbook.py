from app.rag.handbook import URL, pdf_chunks
from eval.run_eval import HERE, load_cases, run_chat_eval


def test_handbook_pages_and_chunks():
    chunks = pdf_chunks("gdut")
    assert {c["page"] for c in chunks} == set(range(2, 300))
    assert len(chunks) > 298
    for c in chunks:
        assert 0 < len(c["text"]) <= 600
        assert c["school"] == "gdut"
        assert c["url"] == f"{URL}#page={c['page']}"
    assert any("王喆作曲" in c["text"] for c in chunks if c["page"] == 61)
    assert pdf_chunks("scut") == ()


def test_pdf_chat_and_ablation(monkeypatch):
    from app.rag import handbook

    cases = load_cases(HERE / "pdf_cases.jsonl")
    assert len(cases) == 7
    assert all(row["passed"] for row in run_chat_eval(cases=cases))
    monkeypatch.setattr(handbook, "pdf_chunks", lambda school: ())
    assert not any(row["passed"] or row["matched_keywords"] for row in run_chat_eval(cases=cases))


def test_langchain_handbook():
    import pytest

    pytest.importorskip("langchain_community")
    pytest.importorskip("sklearn")
    pytest.importorskip("faiss")
    from app.rag_langchain import answer_with_langchain

    rows = run_chat_eval(answer_with_langchain, load_cases(HERE / "pdf_cases.jsonl"))
    assert all(row["passed"] for row in rows)
