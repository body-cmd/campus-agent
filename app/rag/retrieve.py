"""Local GDUT retrieval. Keep the optional ML stack out of lightweight installs."""
from functools import lru_cache
from threading import Lock

from .chunk import gdut_chunks
from .embed import embed_texts

_lock = Lock()


@lru_cache(maxsize=1)
def _corpus():
    try:
        from .vector_store import build_index

        chunks = gdut_chunks()
        vectors = embed_texts((f"{c['title']} {c['text']}" for c in chunks), local_files_only=True)
        return chunks, build_index(vectors)
    except (ImportError, OSError):
        # Deployment without RAG extras or a cached model uses the directory.
        return None


def ranked_topics(query, preferred):
    """Boost explicit directory intent and matching Chinese character pairs."""
    with _lock:
        corpus = _corpus()
    if not corpus:
        return []
    chunks, store = corpus
    pairs = {query[i:i+2] for i in range(len(query) - 1)}
    scores = {}
    for i, similarity in store.search(embed_texts([query], local_files_only=True)[0], k=5):
        chunk = chunks[i]
        topic = chunk["topic"]
        if topic == "project_docs":
            continue
        text = chunk["title"] + chunk["text"]
        hits = sum(pair in text for pair in pairs)
        score = similarity + 0.03 * min(hits, 5) + 1.0 * (topic in preferred)
        scores[topic] = max(score, scores.get(topic, -1))
    return sorted(scores.items(), key=lambda item: item[1], reverse=True)
