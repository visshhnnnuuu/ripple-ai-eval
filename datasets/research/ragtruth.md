# RAGTruth (registry id: `ragtruth`)

Verified 2026-11-08 against the dataset owner’s public [ParticleMedia/RAGTruth repository](https://github.com/ParticleMedia/RAGTruth/tree/c103204b9ce28d6bbad859304bf30de72b8ed8fe) at immutable commit `c103204b9ce28d6bbad859304bf30de72b8ed8fe` (2024-12-02). The repository describes RAGTruth as a manually annotated, word-level hallucination corpus for training and evaluating RAG systems, with nearly 18,000 generated responses. [1] [2] The paper likewise frames it as a corpus for hallucination analysis and detection in RAG; this note uses the paper only for dataset purpose and language context, not to determine licensing or access. [5]

## Verified findings

The owner repository exposes two data files: `dataset/response.jsonl` and `dataset/source_info.jsonl`. Its README describes no named dataset configurations. The response records include `id`, `source_id`, `model`, `temperature`, `labels`, `split`, `quality`, and `response`. Span annotations may include `text`, `start`, `end`, `label_type`, `due_to_null`, `implicit_true`, and annotator `meta`; quality flags include `incorrect_refusal` and `truncated`. The documented response `split` values are `train` and `test`. Source records include `source_id`, `task_type`, `source`, `source_info`, and `prompt`; `task_type` values are QA, Data2txt, and Summary. `source_info` can be a string or dictionary, depending on task. [2] [4]

The repository itself is public, and the API lists direct file URLs without indicating an access request or sign-in gate. The data files are therefore publicly accessible via GitHub as observed on the verification date. No dataset payload was downloaded. [1] [4]

The repository’s GitHub metadata labels it MIT, and its root `LICENSE` contains the MIT License. However, the license text grants rights for the “Software” and “associated documentation files”; it does not clearly state whether the dataset payloads are included. No separate dataset license statement was located in the repository README or root license. Dataset-content licensing is therefore unresolved. Do not infer that public accessibility or repository-level MIT metadata grants permission to use or redistribute the dataset; request owner clarification and manually review applicable rights before use. [1] [3]

No explicit language list or language metadata field is documented in the owner repository. Its examples are in English, and the paper describes English-proficient annotators and English-language source datasets/examples, but that does not establish a formal supported-language configuration or exhaustive language coverage. Record language coverage as **not explicitly specified; English content is evidenced, full coverage unresolved**. [2] [5]

## Material limitations

The schema and split names above are README documentation, not a payload-level audit; this verification intentionally did not download or inspect dataset records. The repository documents a response-level train/test split, but does not document a split field for `source_info.jsonl` or name additional configurations. Licensing of the data itself remains ambiguous despite the repository’s MIT label; manual review and explicit permission clarification are recommended before downloading for use or redistribution. Language coverage is not formally declared. [1] [2] [3] [4]

## References

[1]: https://api.github.com/repos/ParticleMedia/RAGTruth/commits/c103204b9ce28d6bbad859304bf30de72b8ed8fe "Official repository commit metadata and immutable revision"
[2]: https://raw.githubusercontent.com/ParticleMedia/RAGTruth/c103204b9ce28d6bbad859304bf30de72b8ed8fe/README.md "Owner README at pinned revision"
[3]: https://raw.githubusercontent.com/ParticleMedia/RAGTruth/c103204b9ce28d6bbad859304bf30de72b8ed8fe/LICENSE "Owner repository MIT license file"
[4]: https://api.github.com/repos/ParticleMedia/RAGTruth/contents/dataset?ref=c103204b9ce28d6bbad859304bf30de72b8ed8fe "Dataset directory listing at pinned revision"
[5]: https://arxiv.org/html/2401.00396v2 "RAGTruth paper, purpose and dataset context"
