# RIPPLE benchmark registry

`benchmark-registry.json` tracks HaluEval, TruthfulQA, RAGTruth, RAGAS Golden, IndicQA, MSMARCO-XI, IN22-Conv, and IN22-Gen. Records include the source identifier, pinned revision where exposed, observed access state, fields/configurations/splits, language metadata, license caveats, and an explicit download status. The authenticated workspace's **Benchmarks** view reads this same file.

Public availability is not reuse permission. Repository-level software licenses do not automatically cover data payloads. IndicQA has conflicting license declarations; MSMARCO-XI refers to non-commercial MS MARCO terms; IN22-Conv is gated and its CC BY 4.0 metadata lacks exposed license text; IN22-Gen has explicit CC BY 4.0 evidence but remains gated and has unresolved roster/schema differences. All downloads remain disabled. No public payload was downloaded or redistributed.

Benchmark files are separate evaluation assets, never application-database rows or training data. If rights, access, and schema are cleared later, use an explicit command, pin the recorded revision, select a bounded subset, and retain upstream license and attribution. Keep authorized local files under ignored `data/benchmarks/`.

The `data/ground_truth/` examples are tiny generated drafts, not human-validated ground truth. The target counts—300–500 reviewed English items and 100–200 Malayalam items—remain open. Malayalam items require speaker review. The 24 agent scenarios and two 100-row drift batches are synthetic test fixtures only; they are not measured model results or production telemetry.

Run `npm run verify:data` for the complete offline validation suite. Its component commands are `npm run fixtures:generate`, `npm run benchmarks:validate`, `npm run fixtures:validate`, `npm run test:cascade`, and `npm run test:migrations`; the migration check uses throwaway SQLite files and never opens the application database. `npm run benchmarks:normalize -- --help` documents normalization of local files. The downloader refuses each record until its registry flag is explicitly enabled after rights, access, and schema review.

## Source notes

- `research/halueval.md`
- `research/truthfulqa.md`
- `research/ragtruth.md`
- `research/ragas-golden.md`
- `research/indicqa.md`
- `research/msmarco-xi.md`
- `research/in22-conv.md`
- `research/in22-gen.md`
