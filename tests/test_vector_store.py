import pytest

pytest.importorskip("faiss")  # Optional requirements-rag.txt

from app.rag.vector_store import build_index, load
from eval.run_eval import load_cases, run_vector_eval


def test_flat_ip_returns_topk(tmp_path):
    store = build_index([[0, 1], [1, 0], [-1, 0]])
    assert store.search([1, 0], 2) == [(1, 1.0), (0, 0.0)]
    path = tmp_path / "index.faiss"
    store.save(path)
    assert load(path).search([1, 0]) == [(1, 1.0), (0, 0.0), (2, -1.0)]


def test_recall_on_gdut_subset(monkeypatch):
    pytest.importorskip("sentence_transformers")
    cases = load_cases()[:4]
    monkeypatch.setattr("eval.run_eval.load_cases", lambda: cases)
    report = run_vector_eval()
    assert report["summary"]["url_targets"] == 4
    assert report["summary"]["vector"]["recall@3"] == 1
    assert report["summary"]["vector"]["recall@5"] == 1
