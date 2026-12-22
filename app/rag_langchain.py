"""Per-school LangChain adapter over the same local BGE model and directory."""
from functools import lru_cache

from langchain_community.vectorstores import FAISS
from langchain_core.embeddings import Embeddings
from langchain_text_splitters import RecursiveCharacterTextSplitter

from .campus import chat_school, local_resources, resolve_school_mentions
from .llm import local_reply
from .rag.chunk import school_chunks
from .rag.embed import embed_texts
from .rag.retrieve import rerank


class SchoolEmbeddings(Embeddings):
    def __init__(self, school):
        self.school = school

    def embed_documents(self, texts):
        return embed_texts(texts, school=self.school, local_files_only=True).tolist()

    def embed_query(self, text):
        return self.embed_documents([text])[0]


@lru_cache(maxsize=5)
def build_langchain_retriever(school):
    splitter = RecursiveCharacterTextSplitter(chunk_size=600, chunk_overlap=100)
    texts, metadata = [], []
    for chunk in school_chunks(school):
        for part in splitter.split_text(chunk["text"]):
            texts.append(f"{chunk['title']} {part}")
            metadata.append({**chunk, "text": part})
    store = FAISS.from_texts(texts, SchoolEmbeddings(school), metadatas=metadata)
    return store.as_retriever(search_kwargs={"k": 3})


def ranked_topics(query, preferred, school):
    store = build_langchain_retriever(school).vectorstore
    # FAISS returns squared L2. Convert to cosine for the shared reranker.
    hits = store.similarity_search_with_score(query, k=5)
    return rerank(query, preferred, [(doc.metadata, 1 - float(d) / 2) for doc, d in hits])


@lru_cache(maxsize=1)
def handbook_retriever():
    from langchain_community.retrievers.tfidf import TFIDFRetriever
    from .rag.handbook import pdf_chunks

    chunks = pdf_chunks("gdut")
    return TFIDFRetriever.from_texts(
        [c["text"] for c in chunks], metadatas=chunks,
        tfidf_params={"analyzer": "char", "ngram_range": (2, 4)}, k=8,
    )


def handbook_hits(query):
    return [doc.metadata for doc in handbook_retriever().invoke(query)]


def answer_with_langchain(question, school, history=()):
    mentions = resolve_school_mentions(question)
    selected = chat_school(question, school, mentions, history)
    sources = local_resources(question, selected, mentions=mentions, recent_questions=history,
                              ranker=ranked_topics, pdf_retriever=handbook_hits)
    return sources, local_reply(question, sources, mentions, demo=True, school=selected)
