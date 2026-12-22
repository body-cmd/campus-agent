"""Offline retrieval baseline. Hours verified 2026-12-19.

A question list contains user turns in chronological order. Empty URL means
abstention is required. Keywords measure evidence in metadata, not page text.
"""
import argparse
import json
import re
import sys
from time import perf_counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
if __name__ == "__main__" and not __package__:
    sys.path.insert(0, str(HERE.parent))

from app.campus import chat_school, find_resources, local_resources, resolve_school_mentions


def load_cases(path=HERE / "cases.jsonl"):
    with Path(path).open(encoding="utf-8") as source:
        return [json.loads(line) for line in source if line.strip()]


def score_case(case, resources, *, reply=None):
    urls = [r.url for r in resources]
    evidence = "\n".join(f"{r.title} {r.description} {r.url}" for r in resources)
    if reply is not None:
        evidence = reply
    expected = case["expected_url_contains"]
    hit = expected in urls if expected else None
    missing = []
    for keyword in case["expected_keywords"]:
        if case["category"] == "time_calc" and ":" not in keyword:
            # Require hours, so "1" cannot match a clock time or a URL.
            pattern = rf"(?<![\d.:]){re.escape(keyword)}\s*小时"
            texts = [reply] if reply is not None else [r.title + " " + r.description for r in resources]
            if not any(re.search(pattern, text) for text in texts):
                missing.append(keyword)
        elif keyword not in evidence:
            missing.append(keyword)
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


def _local_turn(message, selected, history):
    """Mirror the no-key /chat branch, including source cards and user history."""
    from app.llm import local_reply

    mentions = resolve_school_mentions(message)
    school = chat_school(message, selected, mentions, history)
    sources = local_resources(message, school, mentions=mentions, recent_questions=history)
    return sources, local_reply(message, sources, mentions, demo=True, school=school)


def run_chat_eval(turn=_local_turn, cases=None):
    """Time all turns of each conversation. Score only its final answer."""
    rows = []
    for case in load_cases() if cases is None else cases:
        question = case["question"]
        turns = question if isinstance(question, list) else [question]
        history = []
        start = perf_counter()
        for message in turns:
            sources, reply = turn(message, case["school"], history)
            history.insert(0, message)
        elapsed = (perf_counter() - start) * 1000
        row = score_case(case, sources, reply=reply)
        row.update(reply=reply, elapsed_ms=round(elapsed, 4),
                   matched_keywords=[k for k in case["expected_keywords"]
                                     if k not in row["missing_keywords"]])
        if len(turns) > 1 and case["school"] is None:
            control, _ = turn(turns[-1], None, [])
            row["url_hit_without_history"] = case["expected_url_contains"] in [r.url for r in control]
            if row["url_hit_without_history"]:
                row["retrieval_correct"] = row["passed"] = False
        rows.append(row)
    return rows


def run_retrieval_eval():
    rows = []
    for case in load_cases():
        question = case["question"]
        turns = question if isinstance(question, list) else [question]
        resources = find_resources(turns[-1], case["school"], recent_questions=turns[:-1][::-1])
        row = score_case(case, resources)
        # Without a selected school, require history to supply the missing context.
        if len(turns) > 1 and case["school"] is None:
            control = score_case(case, find_resources(turns[-1], None))
            row["url_hit_without_history"] = control["url_hit"]
            if control["url_hit"]:
                row["retrieval_correct"] = row["passed"] = False
        rows.append(row)

    return rows


def run_vector_eval():
    """Recall@k counts exact target URL hits among the first k ranked items.

    Each case has at most one relevant URL. Keep repeated chunks in rank
    order and exclude abstention cases from both recall denominators.
    """
    from app.rag.chunk import gdut_chunks
    from app.rag.embed import embed_texts
    from app.rag.vector_store import build_index

    cases = [c for c in load_cases() if c["id"].startswith("D1-")]
    baseline = json.loads((HERE / "results/baseline_retrieval.json").read_text(encoding="utf-8"))
    keyword = {row["id"]: row["urls"] for row in baseline["cases"]}
    chunks = gdut_chunks()
    store = build_index(embed_texts(c["text"] for c in chunks))
    questions = [c["question"] for c in cases]
    queries = embed_texts("\n".join(q) if isinstance(q, list) else q for q in questions)
    rows = []
    for case, query in zip(cases, queries, strict=True):
        urls = [chunks[i]["url"] for i, _ in store.search(query)]
        rows.append(dict(id=case["id"], target=case["expected_url_contains"],
                         vector=urls, keyword=keyword[case["id"]]))
    targets = [row for row in rows if row["target"]]
    summary = dict(total=len(rows), chunks=len(chunks), url_targets=len(targets))
    for method in ("vector", "keyword"):
        summary[method] = {
            f"recall@{k}": sum(r["target"] in r[method][:k] for r in targets) / len(targets)
            for k in (3, 5)
        }
    return {"summary": summary, "cases": rows}


def run_multischool_eval():
    from app.rag.retrieve import _corpus, embed_texts
    from app.rag_langchain import answer_with_langchain, build_langchain_retriever

    cases = load_cases()
    report = {}
    for school in ("gdut", "scut"):
        if not _corpus(school):
            raise RuntimeError("local RAG dependencies and BGE cache required")
        build_langchain_retriever(school)
    for name, turn in (("handwritten", _local_turn), ("langchain", answer_with_langchain)):
        rows = run_chat_eval(turn)
        for case, row in zip(cases, rows, strict=True):
            q = case["question"]
            turns = q if isinstance(q, list) else [q]
            mentions = resolve_school_mentions(turns[-1])
            selected = chat_school(turns[-1], case["school"], mentions, turns[:-1][::-1])
            school = mentions.named[0].id if mentions.named else selected
            urls = row["urls"][:3]
            if school in ("gdut", "scut") and not (mentions.unlisted or mentions.ambiguous):
                query = "\n".join(turns)
                if name == "langchain":
                    urls = [d.metadata["url"] for d in build_langchain_retriever(school).invoke(query)]
                else:
                    chunks, index = _corpus(school)
                    vector = embed_texts([query], school=school, local_files_only=True)[0]
                    urls = [chunks[i]["url"] for i, _ in index.search(vector, 3)]
            target = case["expected_url_contains"]
            row.update(top3=urls, recall_hit=target in urls if target else None,
                       group="scut" if case["id"].startswith("SCUT-") else "original")
        summary = {}
        for group in ("original", "scut"):
            subset = [r for r in rows if r["group"] == group]
            targets = [r for r in subset if r["recall_hit"] is not None]
            summary[group] = dict(summarize(subset),
                recall3=sum(r["recall_hit"] for r in targets) / len(targets),
                containment=sum(not r["missing_keywords"] and not r["forbidden"] for r in subset) / len(subset),
                mean_ms=sum(r["elapsed_ms"] for r in subset) / len(subset))
        report[name] = dict(summary=summary, cases=rows)
        print(name, summary)
    return report


def main():
    parser = argparse.ArgumentParser()
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--multischool", action="store_true")
    modes.add_argument("--vector", action="store_true")
    modes.add_argument("--chat", action="store_true", help="Evaluate local no-key replies")
    parser.add_argument("--langchain", action="store_true", help="Use LangChain with --chat")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.multischool:
        output = args.output or HERE / "results/day8_multischool.json"
        output.write_text(json.dumps(run_multischool_eval(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        return
    filename = "baseline_chat.json" if args.chat else "baseline_retrieval.json"
    output = args.output or HERE / "results" / filename
    if args.vector:
        output = args.output or HERE / "results/vector.json"
        report = run_vector_eval()
    else:
        if args.chat:
            turn = _local_turn
            if args.langchain:
                from app.rag_langchain import answer_with_langchain
                turn = answer_with_langchain
            rows = run_chat_eval(turn, load_cases() + load_cases(HERE / "pdf_cases.jsonl"))
        else:
            rows = run_retrieval_eval()
        categories = sorted({r["category"] for r in rows})
        report = {
            "summary": summarize(rows),
            "by_category": {c: summarize([r for r in rows if r["category"] == c]) for c in categories},
            "cases": rows,
        }
    output.parent.mkdir(exist_ok=True)
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(report["summary"])
    if "by_category" in report:
        print(report["by_category"])


if __name__ == "__main__":
    main()
