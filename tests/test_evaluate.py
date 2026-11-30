"""Unit tests for retrieval evaluation measures: hit@k, recall@k, precision@k, and MRR@k."""

from types import SimpleNamespace

import pytest

from policy_assistant.evaluate import Question, retrieval_scores, summarise


def _chunk(doc_id: str, section: str, version: str = "1"):
    return SimpleNamespace(doc_id=doc_id, version=version, sections=(section,))


def _question(qid: str, relevant: list[tuple[str, str]], kind: str = "answerable") -> Question:
    return Question(
        id=qid,
        question=f"Question {qid}",
        language="en",
        kind=kind,
        as_of="2026-10-09",
        public_ok=True,
        abstain=not relevant,
        reference_answer="",
        keys=[],
        must_not=[],
        relevant=[{"doc_id": d, "version": "1", "section": s, "access": "public"} for d, s in relevant],
        relevant_chunks=[],
        wrong_version=[],
        tags=[],
        notes="",
    )


def test_five_questions_by_hand():
    """Five worked-example questions (A-E) at k=3 showing how hit, recall, precision, and MRR separate failure modes."""
    # A: 1 relevant passage, returned at rank 1 -> hit=1, recall=1, precision=1/3, rr=1
    q_a = _question("A", [("doc", "s1")])
    r_a = retrieval_scores(q_a, [_chunk("doc", "s1"), _chunk("other", "x"), _chunk("other", "y")], k=3)

    # B: 1 relevant passage, returned at rank 3 -> hit=1, recall=1, precision=1/3, rr=1/3
    q_b = _question("B", [("doc", "s1")])
    r_b = retrieval_scores(q_b, [_chunk("other", "x"), _chunk("other", "y"), _chunk("doc", "s1")], k=3)

    # C: 2 relevant passages, both returned in top 3 (ranks 1 & 2) -> hit=1, recall=1, precision=2/3, rr=1
    q_c = _question("C", [("doc", "s1"), ("doc", "s2")])
    r_c = retrieval_scores(q_c, [_chunk("doc", "s1"), _chunk("doc", "s2"), _chunk("other", "x")], k=3)

    # D: 2 relevant passages, only 1 returned (at rank 2) -> hit=1, recall=0.5, precision=1/3, rr=0.5
    q_d = _question("D", [("doc", "s1"), ("doc", "s2")])
    r_d = retrieval_scores(q_d, [_chunk("other", "x"), _chunk("doc", "s1"), _chunk("other", "y")], k=3)

    # E: 1 relevant passage, none returned in top 3 -> hit=0, recall=0, precision=0, rr=0
    q_e = _question("E", [("doc", "s1")])
    r_e = retrieval_scores(q_e, [_chunk("other", "x"), _chunk("other", "y"), _chunk("other", "z")], k=3)

    assert r_a["hit"] == 1.0 and r_a["recall"] == 1.0 and r_a["precision"] == pytest.approx(1 / 3) and r_a["rr"] == 1.0
    assert r_b["hit"] == 1.0 and r_b["recall"] == 1.0 and r_b["precision"] == pytest.approx(1 / 3) and r_b["rr"] == pytest.approx(1 / 3)
    assert r_c["hit"] == 1.0 and r_c["recall"] == 1.0 and r_c["precision"] == pytest.approx(2 / 3) and r_c["rr"] == 1.0
    assert r_d["hit"] == 1.0 and r_d["recall"] == 0.5 and r_d["precision"] == pytest.approx(1 / 3) and r_d["rr"] == 0.5
    assert r_e["hit"] == 0.0 and r_e["recall"] == 0.0 and r_e["precision"] == 0.0 and r_e["rr"] == 0.0

    summary = summarise([r_a, r_b, r_c, r_d, r_e])
    assert summary["questions"] == 5
    assert summary["hit"] == 0.8        # 4 / 5
    assert summary["recall"] == 0.7     # (1 + 1 + 1 + 0.5 + 0) / 5
    assert summary["precision"] == 0.333  # (1/3 + 1/3 + 2/3 + 1/3 + 0) / 5 = 1/3
    assert summary["mrr"] == 0.567      # (1 + 1/3 + 1 + 0.5 + 0) / 5 = 17/30


def test_unanswerable_questions_are_excluded_from_summary():
    unanswerable = _question("U1", [], kind="unanswerable")
    answerable = _question("Q1", [("doc", "s1")])
    rows = [
        retrieval_scores(unanswerable, [_chunk("doc", "s1")], k=3),
        retrieval_scores(answerable, [_chunk("doc", "s1")], k=3),
    ]
    assert rows[0]["scored"] is False
    summary = summarise(rows)
    assert summary["questions"] == 1
    assert summary["hit"] == 1.0
    assert summary["recall"] == 1.0


def test_duplicate_chunks_from_same_passage_do_not_inflate_recall():
    q = _question("Q2", [("doc", "s1"), ("doc", "s2")])
    # Two chunks from s1, none from s2: recall is still 0.5 (1 of 2 passages), precision is 2/3
    row = retrieval_scores(q, [_chunk("doc", "s1"), _chunk("doc", "s1"), _chunk("other", "x")], k=3)
    assert row["recall"] == 0.5
    assert row["precision"] == pytest.approx(2 / 3)
    assert row["hit"] == 1.0
    assert row["rr"] == 1.0
