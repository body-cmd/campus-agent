"""Page-preserving handbook partition of the school corpus."""
from functools import lru_cache
import re

from .chunk import ROOT, build_chunks

URL = "https://jwc.gdut.edu.cn/__local/4/73/89/B98338ED82B3B7BE9892A9EB06F_4604A186_517314.pdf"
PATH = ROOT / "data/gdut/handbook.pdf"
INTENT = re.compile(r"学生手册|校旗|校歌|校庆日|校徽|徽章|法定住所|续借|外借期限|外借册数|馆际互借")


def parse_pages(path):
    from pypdf import PdfReader

    for number, page in enumerate(PdfReader(path).pages, 1):
        text = re.sub(r"^\s*\d+\s*\n", "", page.extract_text())
        text = re.sub(r"(?<=[a-zA-Z])\s+(?=[a-zA-Z])", " ", text)
        text = re.sub(r"(?<![a-zA-Z])\s+|\s+(?![a-zA-Z])", "", text)
        if text:
            yield number, text


@lru_cache(maxsize=1)
def pdf_chunks(school):
    if school != "gdut":
        return ()
    chunks = []
    for page, text in parse_pages(PATH):
        parts = build_chunks(school, "handbook", text, f"{URL}#page={page}",
                             title=f"广工《2025 学生手册》PDF 第 {page} 页")
        for part in parts:
            # A single unpunctuated table may exceed the sentence splitter limit.
            text_part = part["text"]
            for start in range(0, len(text_part), 500):
                chunks.append(dict(part, page=page, text=text_part[start:start + 600]))
                if start + 600 >= len(text_part):
                    break
    return tuple(chunks)


def grams(text):
    return {text[i:i+n] for n in (2, 3, 4) for i in range(len(text)-n+1)}


def evidence(question, school, retrieve=None):
    """Rank sentences by overlapping phrases, optionally after LangChain retrieval."""
    from app.campus import CampusResource

    query = re.sub(r"广东工业大学|广工|学生手册|[\s，。？：《》]", "", question)
    anchors = INTENT.findall(query)
    terms = grams(query)
    if not terms:
        return None
    candidates = retrieve(query) if retrieve else pdf_chunks(school)
    best, resource = 0, None
    for chunk in candidates:
        for sentence in re.split(r"(?<=。)", chunk["text"]):
            if anchors and not any(word in sentence for word in anchors):
                continue
            matches = terms & grams(sentence)
            score = sum(len(term) - 1 for term in matches)
            if score > best:
                best = score
                resource = CampusResource(chunk["title"], chunk["url"], sentence)
    return resource if best >= (1 if anchors else 5) else None
