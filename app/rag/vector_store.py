"""Exact inner product search. Normalize both inputs for cosine similarity."""
import faiss
import numpy as np


class VectorStore:
    def __init__(self, index, school=None):
        self.school = school
        self.index = index

    def search(self, query_vec, k=5):
        """Return (row id, inner product) pairs in descending score order."""
        query = np.asarray(query_vec, dtype=np.float32)
        if query.shape != (self.index.d,) or k < 1:
            raise ValueError("expected a single matching vector and positive k")
        scores, ids = self.index.search(query[None, :], min(k, self.index.ntotal))
        return [(int(i), float(s)) for i, s in zip(ids[0], scores[0]) if i >= 0]

    def save(self, path):
        faiss.write_index(self.index, str(path))


def build_index(embeddings, school=None):
    rows = np.ascontiguousarray(embeddings, dtype=np.float32)
    if rows.ndim != 2 or not rows.size:
        raise ValueError("expected a nonempty embedding matrix")
    index = faiss.IndexFlatIP(rows.shape[1])
    index.add(rows)
    return VectorStore(index, school)


def load(path, school=None):
    """Load a trusted local index saved by VectorStore.save."""
    return VectorStore(faiss.read_index(str(path)), school)
