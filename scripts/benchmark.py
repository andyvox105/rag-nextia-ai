"""Reproducible RAG evaluation benchmark script.

Measures:
- Retrieval metrics (hit@5, recall@5, precision@5, MRR@5, P95 latency ms) across bm25, dense, hybrid, rerank
- RBAC Security Pass Rate (0% staff-chunk leakage across all staff-only queries under audience='public')
- Citation Grounding Precision (share of verified claims via cite.py across recorded mock answers)

Usage:
    .venv/bin/python scripts/benchmark.py
"""

from __future__ import annotations

import json
import math
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from policy_assistant.assistant import ask
from policy_assistant.config import Settings, make_provider
from policy_assistant.embed import LocalEmbedder
from policy_assistant.evaluate import load_questions, retrieval_scores, summarise
from policy_assistant.filters import Filters
from policy_assistant.rerank import Reranker
from policy_assistant.search import METHODS, Retriever
from policy_assistant.store import Store

INDEX_PATH = ROOT / "index.sqlite"
OUTPUT_PATH = ROOT / "docs" / "benchmarks.json"


def _p95(values: list[float]) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = min(len(ordered) - 1, math.ceil(0.95 * len(ordered)) - 1)
    return round(ordered[idx], 1)


def run_benchmarks(index_path: Path = INDEX_PATH, k: int = 5) -> dict:
    store = Store(index_path)
    embedder = LocalEmbedder()
    reranker = Reranker()
    retriever = Retriever(store, embedder, reranker)
    questions = list(load_questions().values())

    # 1. Retrieval comparison (bm25, dense, hybrid, rerank)
    retrieval_results = []
    for method in METHODS:
        rows = []
        latencies_ms = []
        for q in questions:
            t0 = time.perf_counter()
            hits = retriever.search(q.question, method, k, Filters(as_of=q.as_of, audience="staff"))
            latencies_ms.append((time.perf_counter() - t0) * 1000.0)
            rows.append(retrieval_scores(q, [h.chunk for h in hits], k))
        s = summarise(rows)
        retrieval_results.append({
            "method": method,
            "k": k,
            "questions": s["questions"],
            "hit_at_5": s["hit"],
            "recall_at_5": s["recall"],
            "precision_at_5": s["precision"],
            "mrr_at_5": s["mrr"],
            "p95_latency_ms": _p95(latencies_ms),
        })

    # 2. RBAC Security Pass Rate (public audience must never retrieve staff chunks)
    staff_questions = [q for q in questions if not q.public_ok]
    rbac_leaks = 0
    for q in staff_questions:
        hits = retriever.search(q.question, "rerank", k, Filters(as_of=q.as_of, audience="public"))
        if any(h.chunk.access != "public" for h in hits):
            rbac_leaks += 1
    rbac_pass_rate = round(100.0 * (len(staff_questions) - rbac_leaks) / max(1, len(staff_questions)), 1)

    # 3. Citation Grounding Precision across recorded mock answers
    provider = make_provider(Settings(provider="mock", model="chat-small"))
    total_claims = 0
    verified_claims = 0
    evaluated_answers = 0
    for q in questions:
        res = ask(q.question, q.as_of, retriever, provider, "chat-small", "rerank", k,
                  audience="staff", language=q.language)
        if res.answer is not None and not res.problem:
            evaluated_answers += 1
            for chk in res.checks:
                total_claims += 1
                if chk.ok:
                    verified_claims += 1
    citation_precision = round(100.0 * verified_claims / max(1, total_claims), 1)

    return {
        "eval_set": {
            "total_questions": len(questions),
            "scored_questions": retrieval_results[0]["questions"] if retrieval_results else 0,
            "k": k,
        },
        "retrieval": retrieval_results,
        "rbac": {
            "pass_rate_pct": rbac_pass_rate,
            "staff_queries_tested": len(staff_questions),
            "leaks": rbac_leaks,
        },
        "citation": {
            "grounding_precision_pct": citation_precision,
            "verified_claims": verified_claims,
            "total_claims": total_claims,
            "answers_audited": evaluated_answers,
        },
    }


def main() -> None:
    report = run_benchmarks()
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_PATH.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote benchmark report to {OUTPUT_PATH}")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
