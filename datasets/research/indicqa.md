# IndicQA (AI4Bharat)

**Verified 2026-11-08.** The official Hugging Face dataset is [ai4bharat/IndicQA](https://huggingface.co/datasets/ai4bharat/IndicQA). The owner API identifies the repository as public (`private: false`) and not gated (`gated: false`), and exposes immutable revision `d7e91454f5c8a85b82e2549453521a2b7a185c44`. [1] [2]

At that revision, the loader defines 11 language-specific configurations (`indicqa.as`, `.bn`, `.gu`, `.hi`, `.kn`, `.ml`, `.mr`, `.or`, `.pa`, `.ta`, `.te`) and exposes only a `test` split. Its actual example fields are `id` (string), `context` (string), `question` (string), and `answers` (a sequence of objects with `text` (string) and `answer_start` (int32)). The repository lists one matching JSON file per language. [3] [4]

Language coverage is Assamese (as), Bengali (bn), Gujarati (gu), Hindi (hi), Kannada (kn), Malayalam (ml), Marathi (mr), Oriya (or), Punjabi (pa), Tamil (ta), and Telugu (te). The card's prose lists only ten and omits Gujarati, while its metadata and loader include Gujarati; the loader and file listing support the 11-language interpretation, but the card discrepancy remains. [1] [2] [3] [4]

**License unresolved; manual review required before use.** The hosted card metadata says `cc-by-4.0`, while AI4Bharat's IndicBERT repository README says datasets created as part of that work are released under CC-0. The pinned IndicQA repository root listing has no `LICENSE` or `COPYING` file. These sources conflict, so do not infer permission from either declaration; obtain manual rights clarification. [1] [4] [5]

Access appears public and ungated from repository metadata, and the JSON filenames are listed in the public repository. However, the dataset viewer is disabled because the repository requires arbitrary Python code execution to load. No dataset payload was downloaded or redistributed for this review. [1] [2] [4]

## References

[1]: https://huggingface.co/datasets/ai4bharat/IndicQA/raw/d7e91454f5c8a85b82e2549453521a2b7a185c44/README.md "IndicQA dataset card at pinned revision"
[2]: https://huggingface.co/api/datasets/ai4bharat/IndicQA/revision/d7e91454f5c8a85b82e2549453521a2b7a185c44 "IndicQA owner API metadata at pinned revision"
[3]: https://huggingface.co/datasets/ai4bharat/IndicQA/raw/d7e91454f5c8a85b82e2549453521a2b7a185c44/IndicQA.py "IndicQA loader at pinned revision"
[4]: https://huggingface.co/api/datasets/ai4bharat/IndicQA/tree/d7e91454f5c8a85b82e2549453521a2b7a185c44 "IndicQA repository file listing at pinned revision"
[5]: https://github.com/AI4Bharat/IndicBERT "AI4Bharat IndicBERT repository README"
