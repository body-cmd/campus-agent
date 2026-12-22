import pytest

pytest.importorskip("langchain_community")
pytest.importorskip("faiss")

from app.rag_langchain import answer_with_langchain, build_langchain_retriever


def test_retriever_returns_3():
    for school in ("gdut", "scut", "sysu", "scnu", "jnu"):
        docs = build_langchain_retriever(school).invoke("图书馆")
        assert len(docs) == 3
        assert all(doc.metadata["school"] == school for doc in docs)


def test_school_switch():
    for school, expected, excluded in (("gdut", "22:30", "23:00"), ("scut", "23:00", "22:30")):
        sources, reply = answer_with_langchain("图书馆几点闭馆？", school)
        assert expected in reply and excluded not in reply
        assert sources and all(school + ".edu.cn/" in s.url for s in sources)
