# HaluEval (halueval)

**Verified 2026-11-08.** The dataset owner identifies [RUCAIBox/HaluEval](https://github.com/RUCAIBox/HaluEval) as the repository for the benchmark and describes its purpose as evaluating whether language models recognize hallucinations. It reports 35,000 examples: 30,000 task-specific examples across question answering, knowledge-grounded dialogue, and summarization, plus 5,000 human-labeled general-query responses. [1] [5]

## License and access

The owner’s README says “HaluEval uses MIT License,” and the repository contains a standard MIT `LICENSE` file. However, the license text is framed around software and associated documentation; the repository does not separately specify whether it covers every dataset payload or clarify rights inherited from its named source datasets (HotpotQA, OpenDialKG, CNN/Daily Mail, and Alpaca). Dataset-specific permission therefore remains unresolved: manually review the owner’s terms and upstream dataset terms before use or redistribution; do not infer permission from the repository-level MIT label alone. [1] [2]

The repository and its file inventory are publicly viewable, and the owner documents the data files in the repository. No application, account, or approval gate is described there. This records public repository availability, not a determination of reuse rights. No dataset payload was downloaded or redistributed for this check. [1] [4]

## Layout, schema, and languages

At the pinned repository revision, the owner’s `data/` directory contains four JSON payload paths: `qa_data.json`, `dialogue_data.json`, `summarization_data.json`, and `general_data.json`. The README describes them as 10,000 records each for the first three and 5,000 for general queries. It documents these fields:

- QA: `knowledge`, `question`, `right_answer`, `hallucinated_answer`.
- Dialogue: `knowledge`, `dialogue_history`, `right_response`, `hallucinated_response`.
- Summarization: `document`, `right_summary`, `hallucinated_summary`.
- General queries: `user_query`, `chatgpt_response`, `hallucination_label` (Yes/No).

The files are task/category components, not documented formal configurations. The repository does not expose named train/validation/test splits or formal configuration metadata. Its README does mention source training sets in the generation process; that is not a declaration that these released files are split into training data. No formal language coverage is declared. English-language README descriptions and field names do not establish the language(s) of every record; treat language coverage as unresolved and seek owner confirmation or manual review rather than infer it. [1] [4]

## Revision

The current `main` commit endpoint exposed immutable revision `b7253db3cdaa0ab2c382f92b26b390109174f77e` (commit dated 2024-02-12). The pinned tree metadata confirms the four `data/` paths without reading their contents. [3] [4]

## References

[1]: https://raw.githubusercontent.com/RUCAIBox/HaluEval/b7253db3cdaa0ab2c382f92b26b390109174f77e/README.md "HaluEval owner README"
[2]: https://raw.githubusercontent.com/RUCAIBox/HaluEval/b7253db3cdaa0ab2c382f92b26b390109174f77e/LICENSE "HaluEval repository license file"
[3]: https://api.github.com/repos/RUCAIBox/HaluEval/commits/main "GitHub API current main commit"
[4]: https://api.github.com/repos/RUCAIBox/HaluEval/git/trees/cada0b95a187ef22c9c6096ad91e7b40595f182e?recursive=1 "Commit-pinned HaluEval tree metadata"
[5]: https://arxiv.org/abs/2305.11747 "HaluEval paper abstract, for benchmark purpose only"
