"""Guard Shipmas v3 RAG corpus integrity: PDF SHA-256 and chunk counts."""
from __future__ import annotations

import hashlib
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

PDF_PATH = ROOT / "data" / "gdut" / "handbook.pdf"
EXPECTED_PDF_SHA256 = "f5674c4409992cbd52e154297f8c92933cfefe44408129b908af5aed65c81cfe"
EXPECTED_GDUT_CHUNKS = 45
EXPECTED_PDF_CHUNKS = 320


def main() -> int:
    from app.rag.chunk import gdut_chunks
    from app.rag.handbook import pdf_chunks

    if not PDF_PATH.is_file():
        print(f"FAIL: missing {PDF_PATH}", file=sys.stderr)
        return 1
    digest = hashlib.sha256(PDF_PATH.read_bytes()).hexdigest()
    if digest != EXPECTED_PDF_SHA256:
        print(f"FAIL: PDF sha256 mismatch: got {digest}, expected {EXPECTED_PDF_SHA256}", file=sys.stderr)
        return 1

    gdut_n = len(gdut_chunks())
    pdf_n = len(pdf_chunks("gdut"))
    if gdut_n != EXPECTED_GDUT_CHUNKS:
        print(f"FAIL: gdut_chunks={gdut_n}, expected {EXPECTED_GDUT_CHUNKS}", file=sys.stderr)
        return 1
    if pdf_n != EXPECTED_PDF_CHUNKS:
        print(f"FAIL: pdf_chunks('gdut')={pdf_n}, expected {EXPECTED_PDF_CHUNKS}", file=sys.stderr)
        return 1

    print(f"OK: pdf_sha256={digest[:12]}... gdut_chunks={gdut_n} pdf_chunks={pdf_n}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
