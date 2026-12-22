from app.campus import local_resources
from app.rag import retrieve


def test_semantic_source_and_school_boundary(monkeypatch):
    def rank(query, preferred, school):
        assert query == "哪里能看职位信息"
        assert not preferred
        return [("careers", 0.64)]

    monkeypatch.setattr(retrieve, "ranked_topics", rank)
    assert local_resources("哪里能看职位信息", "gdut")[0].url == "https://career.gdut.edu.cn/"
    assert not local_resources("嘉应学院官网", "gdut")
    assert not local_resources("哪里能看职位信息")


def test_rerank_official_chunks(monkeypatch):
    class Index:
        def search(self, vector, k):
            assert k == 5
            return [(0, .99), (1, .75), (2, .72)]

    chunks = [dict(topic=topic, title="", text=text) for topic, text in
              [("project_docs", "职位信息"), ("homepage", "概况"), ("careers", "职位信息")]]
    monkeypatch.setattr(retrieve, "_corpus", lambda school: (chunks, Index()))
    monkeypatch.setattr(retrieve, "embed_texts", lambda *args, **kwargs: [[1]])
    assert [key for key, _ in retrieve.ranked_topics("职位信息", set())] == ["careers", "homepage"]


def test_school_switch_needs_history(monkeypatch):
    monkeypatch.setattr(retrieve, "ranked_topics", lambda *_: [("careers", .85)])
    assert local_resources("那广工呢？")[0].url == "https://www.gdut.edu.cn/"
    assert local_resources("那广工呢？", recent_questions=["北京大学就业网在哪？"])[0].url == "https://career.gdut.edu.cn/"
