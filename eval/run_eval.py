"""Offline retrieval baseline. Hours verified 2026-12-19.

A question list contains user turns in chronological order. Empty URL means
abstention is required. Keywords measure evidence in metadata, not page text.
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
if __name__ == "__main__" and not __package__:
    sys.path.insert(0, str(HERE.parent))

from app.campus import find_resources


def load_cases(path=HERE / "cases.jsonl"):
    with Path(path).open(encoding="utf-8") as source:
        return [json.loads(line) for line in source if line.strip()]


def score_case(case, resources):
    urls = [r.url for r in resources]
    evidence = "\n".join(f"{r.title} {r.description} {r.url}" for r in resources)
    expected = case["expected_url_contains"]
    hit = any(expected in url for url in urls) if expected else None
    missing = [k for k in case["expected_keywords"] if k not in evidence]
    forbidden = [k for k in case["must_not_contain"] if k in evidence]
    correct = hit if expected else not urls
    return dict(id=case["id"], category=case["category"], urls=urls, url_hit=hit,
                retrieval_correct=correct, missing_keywords=missing,
                forbidden=forbidden, passed=correct and not missing and not forbidden)


def summarize(rows):
    return {
        "total": len(rows),
        "url_targets": sum(r["url_hit"] is not None for r in rows),
        "url_hits": sum(r["url_hit"] is True for r in rows),
        "retrieval_correct": sum(r["retrieval_correct"] for r in rows),
        "passed": sum(r["passed"] for r in rows),
    }


def main():
    rows = []
    for case in load_cases():
        question = case["question"]
        turns = question if isinstance(question, list) else [question]
        resources = find_resources(turns[-1], case["school"], recent_questions=turns[:-1][::-1])
        rows.append(score_case(case, resources))

    categories = sorted({r["category"] for r in rows})
    report = {
        "summary": summarize(rows),
        "by_category": {c: summarize([r for r in rows if r["category"] == c]) for c in categories},
        "cases": rows,
    }
    output = HERE / "results" / "baseline_retrieval.json"
    output.parent.mkdir(exist_ok=True)
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(report["summary"])
    print(report["by_category"])


if __name__ == "__main__":
    main()
