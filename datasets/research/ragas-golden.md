# RAGAS Golden dataset (`ragas-golden`)

**Verified 2026-11-08.** The dataset card identifies this as a synthetic question-answering set for evaluating RAG systems, built from three academic papers on AI agents and agentic AI. Its documented size is 12 examples. [1] [2]

The Hugging Face dataset API currently reports repository revision `e5fd604240bdc2bd88d9ce9e9fe4affe9366cf58`. It exposes one configuration (`default`) and one split (`train`, 12 examples). The feature schema is `user_input` (string), `reference_contexts` (sequence of strings), `reference` (string), and `synthesizer_name` (string). The only data file listed is `data/train-00000-of-00001.parquet`; no other configurations or splits are exposed by this metadata. [2] [3]

The repository is public, not gated, and not disabled according to the host API (`private: false`, `gated: false`, `disabled: false`). The card and API do not declare dataset languages. English examples are visible on the card, but that does not establish the language coverage of the full dataset. [1] [2]

**License remains unresolved.** The card prose says the dataset is released under the MIT License, but the machine-readable card metadata does not declare a license and the repository tree at the pinned revision contains no standalone `LICENSE` file. Treat the card statement as a claim, not conclusive licensing evidence; manually review rights and provenance before use. Do not infer permission from the MIT label in prose alone. [1] [2] [3]

**Recommendation:** Do not download or redistribute the dataset payload as part of this review. Because the host reports a public, ungated repository, access is not gated; however, defer any separate use or download decision until manual license review. The card also describes a small, synthetic, domain-specific dataset, so its 12 examples should not be treated as broad coverage of RAG workloads. [1] [2]

## References

[1]: https://huggingface.co/datasets/dwb2023/ragas-golden-dataset/raw/e5fd604240bdc2bd88d9ce9e9fe4affe9366cf58/README.md "Pinned Hugging Face dataset card"
[2]: https://huggingface.co/api/datasets/dwb2023/ragas-golden-dataset "Hugging Face dataset API metadata"
[3]: https://huggingface.co/api/datasets/dwb2023/ragas-golden-dataset/tree/e5fd604240bdc2bd88d9ce9e9fe4affe9366cf58?recursive=true&expand=false "Pinned Hugging Face repository file tree"
