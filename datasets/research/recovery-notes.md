# RIPPLE dataset and telemetry recovery notes

This file preserves the user-provided scope while restoring uncheckpointed work after a Sandbox replacement.

## Source of requirements

User-uploaded source: `/home/ubuntu/upload/RIPPLE_Databases_Datasets_Requirements.md` (uploaded project companion, 17,224 bytes). Re-read before restoring the pipeline; it specifies SQLite, telemetry (language, prompt/completion tokens, latency, model, cost, Tier 1 baseline), cascade thresholds/window, source documents, drift alerts, agent runs/steps/safety rules, and public/private dataset separation.

The user selected **campus helpdesk** for RIPPLE's fictional demo source documents. The uploaded document requires 5–10 realistic sources and no real personal data.

## Required public benchmarks

HaluEval; TruthfulQA; RAGTruth; RAGAS Golden; IndicQA; MSMARCO-XI; IN22-Conv; IN22-Gen. Keep public benchmarks as separate evaluation assets, not application database records and not training data. Check each source's license and access terms; keep gated, conflicting-license, missing-schema, or unknown sources from automatic download until their terms and structure are confirmed.

## Synthetic and reviewed data boundary

Target 300–500 English and 100–200 Malayalam ground-truth examples. A Malayalam speaker must verify Malayalam items. The uploaded requirement says about 20% tuning and 80% final, with no tuning on final-reported results. Unreviewed samples must be labeled as drafts and excluded from claimed benchmark performance.

Build 20–30 scripted agent scenarios and two test-only drift batches of about 100 examples each (good prompt and deliberately broken prompt). These are simulations, not public benchmark results or production telemetry.

## Restore provenance

The core website was last saved at `c31f614` (`Refine RIPPLE sign-in panel background`). The earlier sandbox summary reported that benchmark research and a registry had been created but these outputs were absent after restore. This recovery therefore re-verifies public source facts and does not treat the previous uncommitted results as available evidence.

User-authenticated demo/source rows, model token counts, latency, costs, cascade config, drift alerts, and safety run/step records must be account-scoped where applicable. A model/cost value is unknown when the provider did not report it or no explicit rate is configured; do not invent zero-cost values for unpriced remote calls.
