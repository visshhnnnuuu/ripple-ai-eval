# MSMARCO-XI source note

Verified: 2026-11-08. Registry id: `msmarco-xi`. The official owner-hosted source located is the public Hugging Face dataset `ai4bharat/MSMARCO-XI`; its card describes translated MS MARCO query, answer, and passage data in Indic languages.[1] The repository API exposes immutable revision `bf5cdc1f26e581e519018e434db14edd1b77602b` (last modified 2025-06-03), and reports `private: false`, `gated: false`, and `disabled: false`.[2]

The pinned repository listing has `train/` and `validation/` directories with Parquet artifacts for 14 language codes: `as` Assamese, `bn` Bengali, `gu` Gujarati, `hi` Hindi, `kn` Kannada, `ml` Malayalam, `mr` Marathi, `ne` Nepali, `or` Odia, `pa` Punjabi, `sa` Sanskrit, `ta` Tamil, `te` Telugu, and `ur` Urdu. The owner’s loader declares these 14 configuration names, defaults to `hi`, and defines `train` and `validation` splits.[3][4] Its declared fields are `source_lang`, `target_lang`, `meta` (`model_name`, `temperature`, `max_tokens`, `top_p`, `frequency_penalty`, `presence_penalty`), `query`, `Answer`, `query_id`, `query_type`, `passages` (`is_selected`, `English_passages`, `Translated_passages`), `Eng_Query`, and `Eng_Answer`.[4]

Important schema/availability caveat: the pinned file listing contains `.parquet` files, while both the loader’s split paths and the card’s language/file table name `.jsonl` files. Also, the card’s usage example accesses `answers`, but its structure section and loader declare `Answer` with capital A.[1][3][4] The hosted viewer reports that it is unavailable due to a job-manager error.[1] Therefore the loader-declared schema is not independently confirmed as the physical Parquet schema, and a working config-to-artifact loading path is unresolved. Do not assume either discrepancy is harmless.

License remains unresolved for permission purposes. The dataset card has no explicit license declaration and says to refer to the original MS MARCO terms.[1] Microsoft’s current MS MARCO notice limits use to non-commercial research and expressly says it does not extend a license or other intellectual-property rights; it also warns that Microsoft may not own underlying document rights.[5] This is not evidence of a permissive open-data license for the translated repository or redistribution rights. Manual license/legal review is recommended before use; do not infer permission from public, ungated access.

**Recommendation:** Do not download or redistribute payloads until the license and rights position is manually reviewed. No dataset payload was downloaded during this research.

## References

[1]: https://huggingface.co/datasets/ai4bharat/MSMARCO-XI/blob/bf5cdc1f26e581e519018e434db14edd1b77602b/README.md "AI4Bharat MSMARCO-XI dataset card at pinned revision"
[2]: https://huggingface.co/api/datasets/ai4bharat/MSMARCO-XI/revision/bf5cdc1f26e581e519018e434db14edd1b77602b "Hugging Face dataset revision metadata"
[3]: https://huggingface.co/api/datasets/ai4bharat/MSMARCO-XI/tree/bf5cdc1f26e581e519018e434db14edd1b77602b?recursive=true&expand=false "Pinned repository file listing"
[4]: https://huggingface.co/datasets/ai4bharat/MSMARCO-XI/resolve/bf5cdc1f26e581e519018e434db14edd1b77602b/ms_marco_translations.py "AI4Bharat dataset loader at pinned revision"
[5]: https://raw.githubusercontent.com/microsoft/msmarco/master/Notice.md "Microsoft MS MARCO terms and conditions"
