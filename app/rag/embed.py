"""Local CPU embeddings. Sentence Transformers manages the default model cache."""
from functools import lru_cache

MODEL = "BAAI/bge-small-zh-v1.5"


@lru_cache(maxsize=1)
def _model():
    from sentence_transformers import SentenceTransformer

    return SentenceTransformer(MODEL, device="cpu")


def embed_texts(texts):
    """Return normalized embeddings in input order."""
    return _model().encode(list(texts), normalize_embeddings=True, show_progress_bar=False)
