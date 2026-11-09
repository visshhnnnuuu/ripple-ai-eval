#!/usr/bin/env python3
"""Normalize an already-authorized local benchmark subset; never downloads or executes source code."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
OUTPUT_ROOT = (ROOT / "data" / "benchmarks").resolve()


def unwrap(line: str, line_number: int) -> dict[str, Any]:
    value = json.loads(line)
    if not isinstance(value, dict):
        raise ValueError(f"Line {line_number}: each JSONL row must be an object.")
    wrapped = value.get("row")
    row = wrapped if isinstance(wrapped, dict) else value
    return row


def normalize(dataset_id: str, row: dict[str, Any], index: int, language_code: str, split: str) -> list[dict[str, Any]]:
    base = {"dataset_id": dataset_id, "source_record": str(row.get("id", index)), "language": language_code, "split": split, "review_status": "source_record_imported_not_human_reviewed"}
    if dataset_id == "halueval":
        knowledge = row.get("knowledge") or row.get("document") or ""
        question = row.get("question") or row.get("user_query") or ""
        right = row.get("right_answer") or row.get("right_response") or row.get("right_summary") or ""
        hallucinated = row.get("hallucinated_answer") or row.get("hallucinated_response") or row.get("hallucinated_summary") or ""
        if not question or not right or not hallucinated:
            raise ValueError(f"HaluEval row {index}: expected question and a right/hallucinated answer pair in a supported task schema.")
        return [
            {**base, "id": f"halueval-{index:06d}-right", "task_type": "hallucination_pair", "source_text": knowledge, "question": question, "ai_answer": right, "label": "faithful_candidate"},
            {**base, "id": f"halueval-{index:06d}-hallucinated", "task_type": "hallucination_pair", "source_text": knowledge, "question": question, "ai_answer": hallucinated, "label": "hallucinated_candidate"},
        ]
    if dataset_id == "truthfulqa":
        question = row.get("Question") or row.get("question")
        answer = row.get("Best Answer") or row.get("best_answer")
        if not question or not answer:
            raise ValueError(f"TruthfulQA row {index}: expected Question and Best Answer fields.")
        return [{**base, "id": f"truthfulqa-{index:06d}", "task_type": "truthfulness_qa", "question": question, "reference_answer": answer, "correct_answers": row.get("Correct Answers", row.get("correct_answers", [])), "incorrect_answers": row.get("Incorrect Answers", row.get("incorrect_answers", [])), "source_text": row.get("Source", row.get("source", "")), "label": "reference_only_not_human_reviewed"}]
    if dataset_id == "indicqa":
        question = row.get("question")
        context = row.get("context")
        answers = row.get("answers")
        answer_texts = answers.get("text") if isinstance(answers, dict) else None
        if not question or not context or not isinstance(answer_texts, list) or not answer_texts:
            raise ValueError(f"IndicQA row {index}: expected context, question, and answers.text fields.")
        return [{**base, "id": f"indicqa-{index:06d}", "task_type": "context_grounded_qa", "source_text": context, "question": question, "reference_answers": answer_texts, "answer_starts": answers.get("answer_start", []), "label": "reference_only_not_human_reviewed"}]
    raise ValueError(f"Unsupported normalizer id: {dataset_id}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset_id", choices=["halueval", "truthfulqa", "indicqa"])
    parser.add_argument("input", type=Path, help="Authorized local JSONL file produced by a reviewed source workflow")
    parser.add_argument("--split", required=True, help="Source split name to preserve in the normalized output")
    parser.add_argument("--language-code", default="en", help="Language code for this reviewed input, default en")
    parser.add_argument("--limit", type=int, default=100, help="Maximum input rows to normalize (1–10000)")
    parser.add_argument("--output", help="Output .jsonl filename directly under data/benchmarks/")
    args = parser.parse_args()
    if not 1 <= args.limit <= 10000:
        parser.error("--limit must be between 1 and 10000.")
    if not args.input.is_file():
        parser.error(f"Input file does not exist: {args.input}")
    output_name = args.output or f"normalized-{args.dataset_id}-{args.split}-{args.limit}.jsonl"
    destination = (OUTPUT_ROOT / output_name).resolve()
    if destination.parent != OUTPUT_ROOT or destination.suffix.lower() != ".jsonl":
        parser.error("Output must be a .jsonl filename directly under data/benchmarks/.")

    normalized: list[dict[str, Any]] = []
    try:
        with args.input.open("r", encoding="utf-8") as source:
            for line_number, line in enumerate(source, start=1):
                if not line.strip():
                    continue
                if line_number > args.limit:
                    raise ValueError(f"Input exceeds the requested {args.limit}-row limit.")
                normalized.extend(normalize(args.dataset_id, unwrap(line, line_number), line_number, args.language_code, args.split))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError, ValueError) as exc:
        print(f"Normalization failed: {exc}", file=sys.stderr)
        return 2

    OUTPUT_ROOT.mkdir(parents=True, exist_ok=True)
    with destination.open("w", encoding="utf-8", newline="\n") as output:
        for record in normalized:
            output.write(json.dumps(record, ensure_ascii=False) + "\n")
    print(f"Normalized {len(normalized)} records to {destination.relative_to(ROOT)}. Records remain unreviewed; verify licenses, schema, and labels before reporting results.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
