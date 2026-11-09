#!/usr/bin/env python3
"""Fetch a small source-pinned subset only after the registry's manual rights/access gate is cleared."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
REGISTRY = ROOT / "datasets" / "benchmark-registry.json"
OUTPUT_ROOT = (ROOT / "data" / "benchmarks").resolve()
MAX_LIMIT = 100
MAX_ROW_BYTES = 1024 * 1024
MAX_OUTPUT_BYTES = 20 * 1024 * 1024


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset_id", help="Registry dataset id, e.g. halueval")
    parser.add_argument("--config", required=True, help="Exact reviewed Hugging Face dataset configuration")
    parser.add_argument("--split", required=True, help="Exact reviewed split name")
    parser.add_argument("--limit", type=int, default=100, help=f"Maximum streamed rows (1–{MAX_LIMIT}, default 100)")
    parser.add_argument("--output", help="Output JSONL filename directly under data/benchmarks/")
    parser.add_argument("--confirm-rights", action="store_true", help="Confirm that you reviewed the payload terms and may retrieve/use this subset")
    parser.add_argument("--allow-gated", action="store_true", help="Confirm that your Hugging Face account has authorized gated-dataset access")
    args = parser.parse_args()

    if not 1 <= args.limit <= MAX_LIMIT:
        parser.error(f"--limit must be between 1 and {MAX_LIMIT}.")
    try:
        registry = json.loads(REGISTRY.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        print(f"Could not read registry: {exc}", file=sys.stderr)
        return 2
    dataset = next((item for item in registry.get("datasets", []) if item.get("id") == args.dataset_id), None)
    if dataset is None:
        print(f"Unknown registry dataset id: {args.dataset_id}", file=sys.stderr)
        return 2
    if not dataset.get("download", {}).get("supported"):
        print(f"Download refused: {dataset.get('download', {}).get('reason', 'registry download gate is closed')}", file=sys.stderr)
        return 2
    if dataset.get("license", {}).get("status") not in {"verified", "reviewed"}:
        print("Download refused: the registry does not record a reviewed license status.", file=sys.stderr)
        return 2
    revision = dataset.get("revision")
    if not isinstance(revision, str) or len(revision) != 40 or any(char not in "0123456789abcdefABCDEF" for char in revision):
        print("Download refused: a full pinned 40-character source revision is required.", file=sys.stderr)
        return 2
    if not args.confirm_rights:
        print("Download refused: pass --confirm-rights only after reviewing access and payload terms.", file=sys.stderr)
        return 2
    if dataset.get("access") == "gated" and not args.allow_gated:
        print("Download refused: gated data requires --allow-gated and account authorization.", file=sys.stderr)
        return 2
    if dataset.get("access") == "restricted":
        print("Download refused: restricted/non-commercial payloads are not supported by this generic pipeline.", file=sys.stderr)
        return 2

    output_name = args.output or f"{args.dataset_id}-{revision[:12]}-{args.config}-{args.split}-{args.limit}.jsonl"
    destination = (OUTPUT_ROOT / output_name).resolve()
    if destination.parent != OUTPUT_ROOT or destination.suffix.lower() != ".jsonl":
        print("Output must be a .jsonl filename directly under data/benchmarks/.", file=sys.stderr)
        return 2

    try:
        from datasets import load_dataset
    except ImportError:
        print("Install the optional Python 'datasets' package locally before using an approved download; no source code is executed by this script.", file=sys.stderr)
        return 2

    if dataset.get("access") == "gated" and not os.environ.get("HF_TOKEN"):
        print("Gated download refused: set HF_TOKEN in the local environment after access has been authorized.", file=sys.stderr)
        return 2

    try:
        stream = load_dataset(
            dataset["dataset_id"],
            args.config,
            split=args.split,
            revision=revision,
            streaming=True,
            trust_remote_code=False,
        )
        rows = []
        output_bytes = 0
        for index, row in enumerate(stream):
            if index >= args.limit:
                break
            line = json.dumps({
                "dataset_id": dataset["dataset_id"],
                "revision": revision,
                "config": args.config,
                "split": args.split,
                "row": row,
            }, ensure_ascii=False, default=str)
            size = len(line.encode("utf-8"))
            if size > MAX_ROW_BYTES:
                raise ValueError(f"Row {index + 1} exceeds the {MAX_ROW_BYTES}-byte per-row limit.")
            output_bytes += size + 1
            if output_bytes > MAX_OUTPUT_BYTES:
                raise ValueError(f"Subset exceeds the {MAX_OUTPUT_BYTES}-byte output limit.")
            rows.append(line)
    except Exception as exc:  # Hugging Face/network errors vary by dataset and installed package.
        print(f"Pinned subset stream failed: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 2
    if not rows:
        print("No rows returned; output was not created.", file=sys.stderr)
        return 2

    OUTPUT_ROOT.mkdir(parents=True, exist_ok=True)
    destination.write_text("\n".join(rows) + "\n", encoding="utf-8")
    print(f"Saved {len(rows)} rows to {destination.relative_to(ROOT)} at revision {revision}; no remote code was enabled.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
