"""Local CPU embeddings. Sentence Transformers manages the default model cache."""
from functools import lru_cache

MODEL = "BAAI/bge-small-zh-v1.5"


@lru_cache(maxsize=1)
def _model(local_files_only):
    from sentence_transformers import SentenceTransformer

    return SentenceTransformer(MODEL, device="cpu", local_files_only=local_files_only)


def embed_texts(texts, *, school=None, local_files_only=False):
    """Return normalized embeddings in input order."""
    if school is not None:
        from app.campus import SCHOOLS
        if school not in SCHOOLS:
            raise ValueError("unknown school")
    return _model(local_files_only).encode(list(texts), normalize_embeddings=True, show_progress_bar=False)
