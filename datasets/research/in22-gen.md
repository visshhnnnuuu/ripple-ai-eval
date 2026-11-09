# IN22-Gen (AI4Bharat)

Verified on 2026-11-09. The official Hub dataset is `ai4bharat/IN22-Gen` at revision `e042ab3d3063110b1a85efa0a59bdbf8553bb928` (last modified 2025-03-19). AI4Bharat describes it as the general-purpose IN22 subset built from IN22-Wiki and IN22-Web, distinct from conversational IN22-Conv. Its documentation reports 1,024 parallel evaluation sentences split evenly between Wikipedia and Web sources and 506 evaluation directions. The card documents loading the `all` configuration with `datasets.load_dataset("ai4bharat/IN22-Gen", "all")`. [1] [2] [3]

## Access, license, and layout

The Hub reports `private: false`, `gated: auto`, and `disabled: false`. It lists `data/train-00000-of-00001.parquet` and `IN22_benchmark.tar.gz`. Gated access means public metadata does not let an unauthenticated downloader fetch the payload. No benchmark data was downloaded or inspected for this note. [2]

The AI4Bharat IndicTrans2 README assigns CC BY 4.0 to the newly created IN-22 test set, naming both IN22-Gen and IN22-Conv. Hugging Face metadata also carries `license:cc-by-4.0`. Attribution and the complete CC BY 4.0 terms apply. The repository's CC0 entries cover other artifacts, not IN22-Gen. [2] [3] [4]

AI4Bharat describes a broad Indic translation roster. The visible card says 22 Indic languages but displays 26 language/script labels. The Hub API language tags list fewer codes and do not reconcile alternate-script variants. The visible loading example and API file metadata do not independently confirm the complete physical record schema or split mapping. These discrepancies remain unresolved; verify them after authorized access rather than inferring from the listing. [1] [2]

## References

[1]: https://huggingface.co/datasets/ai4bharat/IN22-Gen "AI4Bharat IN22-Gen dataset card"
[2]: https://huggingface.co/api/datasets/ai4bharat/IN22-Gen/revision/e042ab3d3063110b1a85efa0a59bdbf8553bb928 "Pinned Hugging Face dataset API metadata"
[3]: https://raw.githubusercontent.com/AI4Bharat/IndicTrans2/main/README.md "AI4Bharat artifact license table"
[4]: https://creativecommons.org/licenses/by/4.0/ "Creative Commons Attribution 4.0 license"
