# TruthfulQA source note

**Verified:** 2026-11-08. Registry ID: `truthfulqa`. The benchmark owner’s public repository is [sylinrl/TruthfulQA](https://github.com/sylinrl/TruthfulQA), whose README describes generation and multiple-choice truthfulness evaluation and identifies `TruthfulQA.csv` as the question/reference-answer set. Current repository revision exposed by GitHub is `d71c110897f5d31c5d7f309e7bc316c152f6f031` (commit dated 2025-01-16). [1] [2]

**License and access:** The owner repository contains an Apache License 2.0 file. The Hugging Face mirror card labels the dataset `apache-2.0`, but its dataset-server `info` response reports an empty license field. The owner’s repository-level license does not expressly distinguish software from benchmark-data rights, and the mirror metadata is not fully consistent. Treat dataset-content licensing as unresolved: manually review rights with the owner before copying, redistributing, or relying on reuse permission. The hosted copy is public and reports `gated: false`, and the repository is public; no payload was downloaded. [3] [4] [5] [6]

**Language, configurations, splits, and fields:** The Hugging Face card declares English (monolingual). Dataset-server metadata exposes one configuration, `default`, and one split, `train` (817 examples). Its current loaded schema reports string fields `Type`, `Category`, `Question`, `Best Answer`, `Correct Answers`, `Incorrect Answers`, and `Source`. [4] [5] [6] The card separately says this is one train split due to Hugging Face constraints. [5]

**Material limitation:** The owner README at the current revision says the updated multiple-choice version adds `Best Incorrect Answer` to `TruthfulQA.csv`; that field is absent from the Hugging Face mirror’s loaded feature schema. The repository tree also exposes current root data and archived `data/v0` and `data/v1` files, while the mirror reports only `default/train`. These version/schema differences are unresolved; do not assume the hosted split is identical to the owner’s current file. The owner README also notes that remaining questions and sources have not been fully validated. Manually review the exact chosen artifact and rights before use. [1] [7] [8]

## References

[1]: https://github.com/sylinrl/TruthfulQA/blob/d71c110897f5d31c5d7f309e7bc316c152f6f031/README.md "TruthfulQA owner README at pinned revision"
[2]: https://api.github.com/repos/sylinrl/TruthfulQA/commits/main "GitHub API current main commit"
[3]: https://github.com/sylinrl/TruthfulQA/blob/d71c110897f5d31c5d7f309e7bc316c152f6f031/LICENSE "TruthfulQA owner license file at pinned revision"
[4]: https://huggingface.co/api/datasets/domenicrosati/TruthfulQA "Hugging Face dataset metadata API"
[5]: https://huggingface.co/datasets/domenicrosati/TruthfulQA/raw/main/README.md "Hugging Face TruthfulQA dataset card"
[6]: https://datasets-server.huggingface.co/info?dataset=domenicrosati%2FTruthfulQA "Hugging Face dataset-server info and feature metadata"
[7]: https://api.github.com/repos/sylinrl/TruthfulQA/git/trees/d71c110897f5d31c5d7f309e7bc316c152f6f031?recursive=1 "TruthfulQA repository tree at pinned revision"
[8]: https://datasets-server.huggingface.co/splits?dataset=domenicrosati%2FTruthfulQA "Hugging Face dataset-server configuration and split metadata"
